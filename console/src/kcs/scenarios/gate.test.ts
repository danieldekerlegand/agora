/**
 * The suite is IN the gate, and cheap enough to stay there.
 *
 * The point of encoding koine's pressure tests was never that they can be run — it is that
 * they ARE run, on every change, without anyone deciding to. A suite that lives behind a
 * flag, an env var or a `make check-scenarios` nobody types has the same failure mode as the
 * prose it replaced: it holds until the day it quietly does not.
 *
 * That wiring is ordinary Makefile plumbing, and ordinary plumbing is exactly what gets
 * refactored by someone who has no idea what it was load-bearing for. So the path is
 * asserted here, hop by hop, from `make check` down to this directory:
 *
 *     make check → check-ts → npm run test → workspaces (console) → vitest run → these files
 *
 * Every hop is read off the file that actually configures it. A rename that breaks the chain
 * fails HERE, next to the scenarios it would have stopped protecting, rather than showing up
 * as a gate that got suspiciously fast.
 *
 * The second half is the cost, measured on every run (`timing.ts`). A suite is only in the
 * default gate as long as nobody has a reason to pull it out.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { KOINE_SCENARIOS } from './index.ts';
import { formatTimings, REPLAY_BUDGET_MS, timeSuite, totalMs } from './timing.ts';

const HERE = dirname(fileURLToPath(import.meta.url)); // console/src/kcs/scenarios
const ROOT = resolve(HERE, '..', '..', '..', '..'); // the repo root
const read = (...path: string[]): string => readFileSync(join(ROOT, ...path), 'utf8');

/** One target's block from the Makefile: its prerequisites line plus its recipe. */
function makeTarget(makefile: string, target: string): string {
  const lines = makefile.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`${target}:`));
  expect(start, `no \`${target}:\` target in the Makefile`).toBeGreaterThanOrEqual(0);
  const body = lines.slice(start + 1);
  const end = body.findIndex((line) => line !== '' && !/^[\t#]/.test(line));
  return [lines[start], ...(end === -1 ? body : body.slice(0, end))].join('\n');
}

describe('the encoded suite is wired into make check', () => {
  it('runs `check-ts`, which runs the workspace test script', () => {
    const makefile = read('Makefile');
    const check = makeTarget(makefile, 'check');
    expect(
      check,
      '`make check` no longer depends on check-ts — the encoded koine scenarios are not in ' +
        'the default gate, so a scenario that stopped holding would not fail the build',
    ).toContain('check-ts');
    // npm is reached through `$(NPM)` — scripts/with-node22.sh, which locates a Node 22+ and
    // execs npm with the arguments unchanged (CLAUDE.md, "Quality gates"). The hop is still
    // `npm run test`; both halves are asserted so the indirection cannot hide a broken chain.
    expect(makefile).toMatch(/^NPM\s*:=.*with-node22\.sh npm$/m);
    expect(makeTarget(makefile, 'check-ts')).toContain('$(NPM) run test');
  });

  it('reaches the console through the workspace, with no path filter or flag', () => {
    const root = JSON.parse(read('package.json')) as {
      workspaces: string[];
      scripts: Record<string, string>;
    };
    expect(root.workspaces).toContain('console');
    expect(root.scripts['test']).toContain('--workspaces');
    const consolePkg = JSON.parse(read('console', 'package.json')) as {
      scripts: Record<string, string>;
    };
    // `vitest run` and nothing else: a path argument here would be the quietest possible way
    // to drop a directory out of the gate.
    expect(consolePkg.scripts['test']?.trim()).toBe('vitest run');
    // …and the vitest config must not exclude it back out again.
    expect(read('console', 'vite.config.ts')).not.toMatch(/exclude/);
  });

  it('holds no scenario test that skips itself', () => {
    // A conditional suite is a flag by another name. The one legitimate conditional in this
    // directory is koine's absence (`coverage.test.ts` / `invariants.test.ts` skip LOUDLY
    // when there is no sibling checkout, and say what went unchecked) — that is a printed
    // banner, never a silent vitest skip, so nothing here may use one.
    // `\b` rather than `\(` on purpose: a suppressor chained AHEAD of `.each(…)` takes out a
    // whole file and would sail straight past a pattern that demanded the call parenthesis.
    // (Which also means nothing in this directory, including this file, may spell one out in
    // prose — the scan reads its own source too, and that is the right trade.)
    const suppressed = new RegExp(String.raw`\.(skip|todo|only|skipIf|runIf)\b`);
    const env = new RegExp(String.raw`process\.env`);
    const tests = readdirSync(HERE).filter((file) => file.endsWith('.test.ts'));
    expect(tests.length).toBeGreaterThanOrEqual(4);
    for (const file of tests) {
      const source = readFileSync(join(HERE, file), 'utf8');
      expect(suppressed.test(source), `${file} suppresses a test — the gate is conditional`).toBe(
        false,
      );
      expect(env.test(source), `${file} reads the environment — the gate is behind a flag`).toBe(
        false,
      );
    }
  });
});

describe('the encoded suite is cheap enough to sit in the default gate', () => {
  it(`replays all ${KOINE_SCENARIOS.length} scenarios inside the ${REPLAY_BUDGET_MS} ms budget`, async () => {
    const timings = await timeSuite();
    // Recorded on every run, green or red: the trend is the thing worth seeing, and a number
    // that only ever prints on failure is a tripwire rather than a record.
    console.info(formatTimings(timings));
    expect(timings.map((timing) => timing.green)).toEqual(timings.map(() => true));
    expect(timings).toHaveLength(KOINE_SCENARIOS.length);
    expect(
      totalMs(timings),
      `one sequential pass over the encoded suite exceeded ${REPLAY_BUDGET_MS} ms. That is ` +
        `roughly two orders of magnitude above what it cost when it was written, so something ` +
        `changed in kind — a replay that started dialling, a fixture that grew, an assertion ` +
        `that went quadratic over the log. Fix the cause; do not raise the budget.`,
    ).toBeLessThan(REPLAY_BUDGET_MS);
  });
});
