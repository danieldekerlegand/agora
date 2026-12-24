/**
 * `scripts/check-no-skips.mjs` is what makes a hosted run mean "everything ran". A form of skip it
 * cannot see would turn CI green over a gate nobody ran, so each form gets a line here.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = resolve(import.meta.dirname, '../../../scripts/check-no-skips.mjs');
const dir = mkdtempSync(join(tmpdir(), 'no-skips-'));
afterAll(() => rmSync(dir, { recursive: true }));

/** Every runner's own result lines, as they print them when nothing out of the ordinary skipped. */
const GOOD = {
  pytest: '584 passed, 4 warnings in 5.22s',
  vitest: '      Tests  201 passed | 2 skipped (203)',
  cargo: 'test result: ok. 18 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out',
  eunit: '  All 155 tests passed.',
  'common test': 'Passed 107 tests. ',
};

function check(lines: readonly string[]): { status: number | null; stderr: string } {
  const log = join(dir, 'gate.log');
  writeFileSync(log, lines.join('\n'));
  const { status, stderr } = spawnSync(process.execPath, [SCRIPT, log], { encoding: 'utf8' });
  return { status, stderr };
}

/** The good log with one runner's result replaced. */
const but = (changed: Partial<typeof GOOD>) => Object.values({ ...GOOD, ...changed });

describe('the no-skips check', () => {
  it('passes a log where everything ran', () => {
    expect(check(Object.values(GOOD))).toEqual({ status: 0, stderr: '' });
  });

  it('reads a downloaded hosted log, with its colour and timestamps', () => {
    const hosted = Object.values(GOOD).map(
      (line) => `2026-12-24T18:20:33.1234567Z \u001b[32m${line}\u001b[0m`,
    );
    expect(check(hosted).status).toBe(0);
    expect(check([...hosted, '2026-12-24T18:20:33.1Z x: SKIPPED — no koine']).status).toBe(1);
  });

  it('allows a skip it was told about, when the counts agree', () => {
    const allowed = but({
      pytest:
        "SKIPPED [1] tests/test_a.py:9: could not import 'culturescrape'\n" +
        'SKIPPED [1] tests/test_b.py:4: the lugh sibling (../lugh) is absent\n' +
        '447 passed, 2 skipped in 4.48s',
      'common test':
        '%%% s ==> {tc_user_skip,"set AGORA_LIVE_VENDOR_TEST=1 and a key"}\n' +
        'Skipped 1 (1, 0) tests. Passed 107 tests. ',
    });
    expect(check(allowed)).toEqual({ status: 0, stderr: '' });
  });

  it.each(Object.keys(GOOD))('fails when %s left no results at all', (runner) => {
    const { status, stderr } = check(but({ [runner]: '' }));
    expect(status).toBe(1);
    expect(stderr).toContain(`no ${runner} results`);
  });

  it.each([
    ['a gate that names what it lacks', 'koine pins: SKIPPED — no koine sibling'],
    ['a gate that says it is skipping', 'Erlang/OTP toolchain not found — skipping the gate'],
    ['a gate that skips in brackets', 'path index: SKIP (cargo not found)'],
    ['an eunit test that prints', 'translate: SKIPPED: no port program'],
    ['a pytest reason', 'SKIPPED [1] tests/test_a.py:9: no reason we know\n5 passed, 1 skipped in 1.0s'],
    ['a pytest count with no reason', '5 passed, 1 skipped in 1.0s', 'pytest tests skipped'],
    ['a pytest run that only skipped', '3 skipped in 0.1s', 'pytest tests skipped'],
    ['a pytest expected failure', '5 passed, 1 xfailed in 1.0s', 'xfailed: 1'],
    ['a common test reason', '{tc_user_skip,"no port program"}\nSkipped 1 (1, 0) tests. Passed 2 tests. '],
    ['a common test automatic skip', '{tc_auto_skip,{failed,init}}\nSkipped 1 (0, 1) tests. Passed 2 tests. '],
    ['a common test count with no reason', 'Skipped 1 (1, 0) tests. Passed 2 tests. ', 'common test cases skipped'],
    ['an eunit count', '  Failed: 0.  Skipped: 1.  Passed: 154.', 'eunit tests skipped: 1'],
    ['a vitest skip', '      Tests  5 passed | 1 skipped (6)', 'vitest tests skipped: 3'],
    ['a vitest todo', '      Tests  5 passed | 1 todo (6)', 'todo: 1'],
    ['a cargo ignore', 'test result: ok. 1 passed; 0 failed; 1 ignored; 0 measured', 'cargo tests ignored: 1'],
  ])('fails on %s', (_, lines, expected?: string) => {
    const { status, stderr } = check([...Object.values(GOOD), lines]);
    expect(status).toBe(1);
    expect(stderr).toContain(expected ?? lines.split('\n')[0]);
  });

  it('reads the other way common test says all is well', () => {
    expect(check(but({ 'common test': 'All 107 tests passed. ' })).status).toBe(0);
  });

  it('fails when fewer vitest tests skip than expected, which is a stale expectation', () => {
    const { status, stderr } = check(but({ vitest: '      Tests  203 passed (203)' }));
    expect(status).toBe(1);
    expect(stderr).toContain('vitest tests skipped: 0, expected 2');
  });
});
