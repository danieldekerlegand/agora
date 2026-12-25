/**
 * The drift gate itself, inside the schemas gate — plus the proof that it can go red.
 *
 * A gate nobody has watched fail is a gate nobody knows works, and this one is easy to write in a
 * way that passes forever (compare koine to koine; skip on any hiccup). So the suite runs it three
 * ways: against the real koine checkout when there is one, against a fabricated koine whose headers
 * match the pins (green), and against one whose header has moved (red, with the message a reader
 * needs). The skip path is exercised too — it must announce itself, never pass quietly.
 *
 * Note the deliberate difference from `version-drift.test.ts` next door, which THROWS when koine is
 * absent: that suite re-validates fixtures against koine's live schemas and has nothing to assert
 * without them, whereas this one's subject (agora's pin table) is fully present either way. Both
 * behaviours are loud; only one of them can be satisfied by a checkout with no koine beside it.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HELD_SCHEMAS } from './held-schemas.ts';
import { DECLARED_LAGS, SPEC_VERSIONS, type DeclaredLag } from '../versions.ts';
import {
  findKoineSpecsDir,
  KOINE_SPEC_FILES,
  main,
  parseSpecVersion,
  readKoineSpecVersions,
  SKIP_NOTICE,
  SPEC_KEYS,
  acceptedLags,
  specPinDrift,
  type SpecKey,
} from './koine-pin-drift.ts';

const koineSpecsDir = findKoineSpecsDir();
const MODE = koineSpecsDir === null ? 'SKIPPED' : 'ENFORCED';

/** A throwaway koine `specs/` directory whose headers say exactly what the caller asked for. */
function fakeKoineSpecs(versions: Record<SpecKey, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'agora-koine-specs-'));
  for (const spec of SPEC_KEYS) {
    writeFileSync(
      join(dir, KOINE_SPEC_FILES[spec]),
      `# Koine ${spec.toUpperCase()}\n\n**Spec version:** ${versions[spec]}\n**Status:** Candidate\n`,
    );
  }
  return dir;
}

/**
 * koine's headers as they stand when agora is exactly as current as it CLAIMS to be — every pin
 * matched, and every deliberately held row sitting at the koine version its declaration names.
 *
 * Derived from `DECLARED_LAGS` rather than hard-coded, because a declaration that this fixture
 * did not track would make the whole suite fabricate a koine nobody is holding against.
 */
const IN_SYNC: Record<SpecKey, string> = {
  ...SPEC_VERSIONS,
  ...Object.fromEntries(
    Object.entries(DECLARED_LAGS).map(([spec, lag]) => [spec, (lag as DeclaredLag).koine]),
  ),
};

/** The same world with nothing held — every pin current, no declaration in force. */
const NO_LAGS: Partial<Record<SpecKey, DeclaredLag>> = {};

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Run the CLI with console captured, so the mode line and the failure text can be asserted.
 * `resolveSpecsDir` stands in for the koine lookup — passing `() => null` is how the SKIPPED path
 * gets exercised on a host that does have koine.
 */
function runCli(
  argv: string[],
  resolveSpecsDir?: () => string | null,
): { code: number; out: string; err: string } {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void out.push(args.join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void err.push(args.join(' ')));
  const code = resolveSpecsDir
    ? main(['node', 'koine-pin-drift.ts', ...argv], resolveSpecsDir)
    : main(['node', 'koine-pin-drift.ts', ...argv]);
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe(`agora's koine pins vs koine's own spec headers [${MODE}]`, () => {
  it(`ran in ${MODE} mode, and says so`, () => {
    const { code, out, err } = runCli([]);
    expect(code).toBe(0);
    // Whichever mode this checkout is in, the output names it — a reader of a CI log can tell an
    // enforced pass from a skipped one without knowing anything about the host.
    expect(`${out}\n${err}`).toContain(`koine pin drift gate: ${MODE}`);
  });

  it.runIf(koineSpecsDir !== null)('every pin equals the version in koine’s spec header', () => {
    const koineVersions = readKoineSpecVersions(koineSpecsDir as string);
    // Guard against a vacuous pass: koine must actually have stated a version for every row.
    for (const spec of SPEC_KEYS) {
      expect(koineVersions[spec], `${KOINE_SPEC_FILES[spec]} carries no **Spec version:** header`)
        .toBeTypeOf('string');
    }
    expect(specPinDrift(koineVersions).map((d) => d.message)).toEqual([]);
  });

  it.skipIf(koineSpecsDir !== null)('skips loudly on THIS host, which has no koine', () => {
    const { code, err } = runCli([]);
    expect(code).toBe(0); // never hard-fail a build that cannot satisfy the check...
    expect(err.startsWith(SKIP_NOTICE)).toBe(true); // ...and never let it read as a pass.
  });
});

describe('with no koine sibling, the gate skips loudly rather than passing', () => {
  // Run unconditionally, with the koine lookup stubbed out: the branch that must never quietly
  // pass is the one a host WITH koine would otherwise never execute, so it is the last branch that
  // should be left to the environment to cover.
  const noKoine = () => null;

  it('exits 0 — a checkout with no way to satisfy the check is not failed by it', () => {
    expect(runCli([], noKoine).code).toBe(0);
  });

  it('says SKIPPED, what went unchecked, and how to enforce it', () => {
    const { err } = runCli([], noKoine);
    expect(err.startsWith(SKIP_NOTICE)).toBe(true);
    expect(err).toContain('koine pin drift gate: SKIPPED');
    expect(err).toContain('schemas/src/versions.ts');
    expect(err).toContain('clone koine next to agora');
    // Nothing in the notice can be mistaken for the ENFORCED pass line.
    expect(err).not.toContain('pins match koine');
  });

  it('lists every held schema copy, with koine and without', () => {
    for (const find of [noKoine, () => koineSpecsDir]) {
      const { err } = runCli([], find);
      for (const file of Object.keys(HELD_SCHEMAS)) expect(err).toContain(file);
    }
  });

  it('prints the notice on stderr, where a CI log will not fold it away', () => {
    const { out } = runCli([], noKoine);
    expect(out).toBe('');
  });
});

describe('the drift gate can actually go red', () => {
  it('passes when koine’s headers match the pins', () => {
    const { code, out } = runCli(['--specs', fakeKoineSpecs(IN_SYNC)]);
    expect(code).toBe(0);
    const declared = Object.keys(DECLARED_LAGS).length;
    // The all-clear line reads differently depending on whether anything is held, and both
    // readings are asserted here so neither can quietly become the other.
    expect(out).toContain(
      declared === 0
        ? `all ${SPEC_KEYS.length} pins match koine`
        : `${String(SPEC_KEYS.length - declared)} of ${SPEC_KEYS.length} pins match koine`,
    );
  });

  it('fails end to end when koine moves past a row, naming spec, both versions and the fix', () => {
    // Which red branch the CLI can reach depends on the register it is compiled against. This
    // moves the first HELD row, so the branch is the stale declaration — exactly the failure this
    // tree hit when koine published six specs in a day. The undeclared branch is proved below,
    // where the lag set is injectable; between them both messages a reader could meet are covered.
    const spec = Object.keys(DECLARED_LAGS)[0] as SpecKey;
    const moved = `${IN_SYNC[spec]}-moved`;
    const { code, err } = runCli(['--specs', fakeKoineSpecs({ ...IN_SYNC, [spec]: moved })]);
    expect(code).toBe(1);
    expect(err).toContain('koine pin drift gate: ENFORCED');
    expect(err).toContain(`${spec}: the declared lag was recorded against koine ${IN_SYNC[spec]}`);
    expect(err).toContain(`koine/specs/${KOINE_SPEC_FILES[spec]} now states ${moved}`);
    expect(err).toContain('re-declare against that version or advance the pin');
    // One report per drifted row, not a blanket "pins are stale": every OTHER row is still held
    // by a declaration the gate accepted, and those print as HELD rather than as drift.
    expect(err).toContain(`1 of ${SPEC_KEYS.length} pins disagree with koine`);
  });

  it('reports a spec whose header it cannot read, rather than treating it as agreement', () => {
    const dir = fakeKoineSpecs(IN_SYNC);
    writeFileSync(join(dir, KOINE_SPEC_FILES.kmi), '# Koine KMI\n\nSpec version: 9.9.9\n');
    const drift = specPinDrift(readKoineSpecVersions(dir));
    expect(drift.map((d) => d.spec)).toEqual(['kmi']);
    expect(drift[0]?.message).toContain('no readable `**Spec version:**` header');
  });

  it('reports every drifted row at once', () => {
    const drift = specPinDrift({ ...IN_SYNC, kcb: '9.0.0', kcs: '9.0.0' });
    expect(drift.map((d) => d.spec)).toEqual(['kcb', 'kcs']);
    expect(drift.map((d) => d.koine)).toEqual(['9.0.0', '9.0.0']);
    expect(drift.map((d) => d.pinned)).toEqual([SPEC_VERSIONS.kcb, SPEC_VERSIONS.kcs]);
  });
});

describe('the header reader', () => {
  it('reads line 3 of a koine spec', () => {
    expect(parseSpecVersion('# Koine X\n\n**Spec version:** 1.2.3\n**Status:** Ratified\n')).toBe(
      '1.2.3',
    );
  });

  it('is null when the header is absent or reshaped', () => {
    expect(parseSpecVersion('# Koine X\n\n**Version:** 1.2.3\n')).toBeNull();
    expect(parseSpecVersion('')).toBeNull();
  });

  it('covers every pinned spec — a new pin without a koine file fails here, not silently', () => {
    expect(Object.keys(KOINE_SPEC_FILES).sort()).toEqual(Object.keys(SPEC_VERSIONS).sort());
  });
});

describe('the CLI contract', () => {
  it('rejects an unknown argument with the usage exit code', () => {
    expect(runCli(['--all']).code).toBe(2);
    expect(runCli(['--specs']).code).toBe(2);
  });

  it('rejects a --specs directory that does not exist', () => {
    const { code, err } = runCli(['--specs', join(tmpdir(), 'agora-no-such-koine-specs')]);
    expect(code).toBe(2);
    expect(err).toContain('no such directory');
  });
});

/**
 * The declared-lag register — `versions.ts`'s second policy branch, and the one that used to be
 * documentable and unreachable.
 *
 * An escape hatch is only worth having if it is harder to abuse than the thing it replaces. The
 * thing it replaces is advancing a pin you have not implemented, so every one of these tests is
 * about a declaration NOT being honoured: the whole value of the mechanism is in the four ways it
 * says no. A lenient version of this would be strictly worse than having none, because it would
 * turn "the gate is red" into "add a line".
 */
describe('a deliberate lag is declared, dated, and expires on its own (versions.ts)', () => {
  const HELD: DeclaredLag = {
    pinned: '1.0.0',
    koine: '1.1.0',
    reason: 'the fold adds a shape this build has not implemented',
    until: 'the shape lands',
  };
  // A world of its own, built off the pin table rather than off IN_SYNC: these tests are about
  // the mechanism, and one that only worked while the real register held a particular row would
  // be testing today's register instead.
  const PINS: Record<SpecKey, string> = { ...SPEC_VERSIONS, kgp: '1.0.0' };
  const KOINE: Record<SpecKey, string> = { ...SPEC_VERSIONS, kgp: '1.1.0' };

  it('accepts a declaration that names this pin and koine’s version today', () => {
    expect(specPinDrift(KOINE, PINS, { kgp: HELD })).toEqual([]);

    const [held, ...rest] = acceptedLags(KOINE, PINS, { kgp: HELD });
    expect(rest).toEqual([]);
    expect(held?.spec).toBe('kgp');
    // Reported, never suppressed — and the report carries both halves a reader needs.
    expect(held?.message).toContain('HELD at 1.0.0');
    expect(held?.message).toContain('states 1.1.0');
    expect(held?.message).toContain(HELD.reason);
    expect(held?.message).toContain(HELD.until);
  });

  it('re-opens the moment koine moves AGAIN — a lag never widens by neglect', () => {
    // The property the whole mechanism turns on. The declaration was made against 1.1.0; koine
    // is now at 1.2.0, which nobody has read. Without this, one line of register text would
    // cover every future fold of that spec forever.
    const drift = specPinDrift({ ...KOINE, kgp: '1.2.0' }, PINS, { kgp: HELD });
    expect(drift.map((one) => one.spec)).toEqual(['kgp']);
    expect(drift[0]?.message).toContain('koine moved again');
    expect(drift[0]?.message).toContain('recorded against koine 1.1.0');
  });

  it('refuses a declaration describing a hold that is not the one in force', () => {
    const drift = specPinDrift(KOINE, { ...PINS, kgp: '1.0.5' }, { kgp: HELD });
    expect(drift[0]?.message).toContain('holds this row at 1.0.0 but SPEC_VERSIONS pins 1.0.5');
  });

  it('refuses a hold with no reason, and one with no ending condition', () => {
    for (const broken of [
      { ...HELD, reason: '  ' },
      { ...HELD, until: '' },
    ]) {
      const drift = specPinDrift(KOINE, PINS, { kgp: broken });
      expect(drift[0]?.message).toContain('both a reason and the condition that ends it');
    }
  });

  it('refuses a declaration on a row that is not lagging, so it cannot outlive its reason', () => {
    // The row caught up. The declaration is now a claim about a hold nobody is holding, and the
    // next `make check` after the catch-up is what says so.
    const drift = specPinDrift(SPEC_VERSIONS, SPEC_VERSIONS, {
      kgp: { ...HELD, pinned: SPEC_VERSIONS.kgp, koine: SPEC_VERSIONS.kgp },
    });
    expect(drift.map((one) => one.spec)).toEqual(['kgp']);
    expect(drift[0]?.message).toContain('this row is not lagging');
  });

  it('refuses to hold against a koine header it cannot read', () => {
    const drift = specPinDrift({ ...KOINE, kgp: null }, PINS, { kgp: HELD });
    expect(drift[0]?.message).toContain('cannot be re-checked against anything');
  });

  it('still fails an UNdeclared lag, naming both versions, the file to edit and the register', () => {
    // The branch the CLI test above does not reach, because it moves a declared row. It is the
    // first thing a reader meets when koine moves and nobody has written anything down, so it
    // keeps its full message here rather than only its existence.
    const drift = specPinDrift(KOINE, PINS, NO_LAGS);
    expect(drift.map((one) => one.spec)).toEqual(['kgp']);
    expect(drift[0]?.message).toContain(`kgp: agora pins ${PINS.kgp}`);
    expect(drift[0]?.message).toContain(`koine/specs/${KOINE_SPEC_FILES.kgp} states ${KOINE.kgp}`);
    expect(drift[0]?.message).toContain('schemas/src/versions.ts');
    expect(drift[0]?.message).toContain('DECLARED_LAGS');
    expect(drift[0]?.message).toContain('the condition that ends it');
  });

  it('every declaration actually in the register is one the gate would accept', () => {
    // Not a tautology: it re-derives each entry's own claim rather than reading the live gate,
    // so a hand-edited `pinned` that no longer matches this table is caught here.
    for (const [spec, lag] of Object.entries(DECLARED_LAGS) as [SpecKey, DeclaredLag][]) {
      expect(lag.pinned, `${spec}: the declared hold must be the pin in force`).toBe(
        SPEC_VERSIONS[spec],
      );
      expect(lag.reason.trim().length, `${spec}: a hold states why`).toBeGreaterThan(0);
      expect(lag.until.trim().length, `${spec}: a hold states what ends it`).toBeGreaterThan(0);
    }
  });
});
