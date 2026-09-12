/**
 * The gated-ship report, inside the schemas gate — plus the proof that it catches `55`.
 *
 * A guard nobody has watched fail is indistinguishable from one that always passes, and this one
 * is unusually easy to write that way: detect nothing, disclose nothing, exit 0 forever. So the
 * suite is built around the fixture the finding came from — the real, committed
 * `tasks/chief/completed/55-kcs-observability-rewrite.json`, read off disk exactly as it stood
 * when it shipped `ObservedSpan` against a koine clause that does not exist. Against an empty
 * register it MUST fail; against the register as written it must report and exit 0; and if koine
 * ever folds the clause, the disclosure must go red rather than outlive its gap.
 *
 * The other half is precision. Two sentences in this corpus look like koine gates and are not —
 * `10-litellm-leaf-gateway`'s "GATED ON US-1" (an internal story gate) and
 * `70-spec-pin-repin-and-drift-gate`'s "what agora does when koine's spec is at candidate: … hold
 * at the last ratified version" (a policy statement). Both are asserted NOT to match, because a
 * report that cries wolf gets an entry written to silence it, which is the failure mode this whole
 * mechanism exists to prevent.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { findKoineSpecsDir } from './koine-pin-drift.ts';
import {
  auditGates,
  collectTasklists,
  detectKoineGate,
  GATE_DECLARATIONS,
  hasShipped,
  koineDocReader,
  main,
  NO_TASKS_NOTICE,
  SKIP_NOTICE,
  type DetectedGate,
  type GateDeclaration,
  type Tasklist,
} from './gated-ship-report.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..', '..');
const TASKS_DIR = join(REPO_ROOT, 'tasks', 'chief');
const koineSpecsDir = findKoineSpecsDir();
const koineRoot = koineSpecsDir === null ? null : dirname(koineSpecsDir);
const MODE = koineRoot === null ? 'SKIPPED' : 'ENFORCED';
const hasCorpus = existsSync(TASKS_DIR);

/** The tasklist that named its gate and shipped anyway — the fixture the story is written from. */
const FIFTY_FIVE = join(TASKS_DIR, 'completed', '55-kcs-observability-rewrite.json');
const hasFiftyFive = existsSync(FIFTY_FIVE);

/** `55` as it stands in git, parsed — not a paraphrase of it. */
function fiftyFive(): Tasklist {
  return {
    id: '55-kcs-observability-rewrite',
    file: 'tasks/chief/completed/55-kcs-observability-rewrite.json',
    document: JSON.parse(readFileSync(FIFTY_FIVE, 'utf8')),
  };
}

/** That tasklist's register entry — the one this suite drives red and green. */
function entryFor(tasklist: string): GateDeclaration {
  const entry = GATE_DECLARATIONS.find((e) => e.tasklist === tasklist);
  if (entry === undefined) throw new Error(`no GATE_DECLARATIONS entry for ${tasklist}`);
  return entry;
}

/**
 * `55` as it stood while its clause was still absent — the fixture the shipped-ahead half of
 * this gate was written from.
 *
 * It is derived from the live entry rather than invented beside it, so the `doc` and `clause`
 * it checks stay the real ones; only the verdict is rewound. **The live entry closed on
 * 2026-09-12** — koine folded the clause as KCS 0.4.0 §9 + §5.1, the surface was rewritten
 * against the ratified text and the entry was re-verdicted `ratified` — and the lifecycle it
 * used to exercise is exactly what must go on being pinned: *reported not failed* while the
 * gap is open, *red* the day it closes, and a remedy that terminates. Reading those three off
 * the live register would have deleted the check in the same change that closed the gap.
 */
function fiftyFiveBeforeTheFold(): GateDeclaration {
  return {
    ...entryFor('55-kcs-observability-rewrite'),
    verdict: 'shipped-ahead',
    note: 'It shipped the `ObservedSpan` vocabulary anyway (mergedToMain 9ec7350).',
    proposal: 'docs/reference/koine-adr-kcs-emitted-telemetry.md (+ its koine-side tasklist)',
  };
}

/** A koine checkout that says exactly what the caller asked, and nothing else. */
function fakeKoine(docs: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'agora-fake-koine-'));
  for (const [relative, text] of Object.entries(docs)) {
    const path = join(root, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  return root;
}

/** A `tasks/chief/` of throwaway tasklists — `completed/<name>` puts one in the retired half. */
function fakeTasks(tasklists: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'agora-fake-tasks-'));
  mkdirSync(join(dir, 'completed'), { recursive: true });
  for (const [name, document] of Object.entries(tasklists))
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(document, null, 2));
  return dir;
}

/** Every gate the real corpus declares, keyed by tasklist. */
function realGates(): DetectedGate[] {
  return collectTasklists(TASKS_DIR)
    .map(detectKoineGate)
    .filter((g): g is DetectedGate => g !== null);
}

afterEach(() => void vi.restoreAllMocks());

/** Runs the CLI with console captured, like `koine-pin-drift.test.ts` next door. */
function runCli(
  argv: string[],
  resolveKoineRoot?: () => string | null,
  resolveTasksDir?: () => string,
): { code: number; out: string; err: string } {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void out.push(args.join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void err.push(args.join(' ')));
  const code = main(
    ['node', 'gated-ship-report.ts', ...argv],
    resolveKoineRoot ?? (() => koineRoot),
    resolveTasksDir ?? (() => TASKS_DIR),
  );
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe(`agora's declared koine gates vs koine's own documents [${MODE}]`, () => {
  it(`ran in ${MODE} mode, and says so`, () => {
    const { code, out, err } = runCli([]);
    expect(code).toBe(0);
    expect(`${out}\n${err}`).toContain(`gated-ship report: ${MODE}`);
  });

  it.runIf(koineRoot !== null && hasCorpus)(
    'every declared gate in the corpus is accounted for — this is the ratchet',
    () => {
      // The one assertion that turns red when a NEW surface ships against a clause koine does not
      // have, or when a disclosure stops describing koine. It is not a claim that nothing ever
      // shipped ahead; `55` did, and its entry now records the clause that closed it.
      const audit = auditGates(realGates(), koineDocReader(koineRoot as string));
      expect(audit.failures.map((f) => f.message)).toEqual([]);
    },
  );

  it.runIf(koineRoot !== null && hasFiftyFive)(
    'reports 55 as ratified now that koine folded the clause and the surface was rewritten',
    () => {
      // This test asserted SHIPPED AHEAD until 2026-09-12, which was the truth for as long as
      // koine had no clause. koine folded it (KCS 0.4.0 §9 + §5.1), the surface was rewritten
      // against the ratified text and the entry was re-verdicted — so what the register claims
      // is now re-checked against koine's own document on every run instead.
      const { code, out, err } = runCli([]);
      expect(code).toBe(0);
      expect(`${out}\n${err}`).toContain('55-kcs-observability-rewrite: RATIFIED');
      expect(`${out}\n${err}`).toContain('koine/specs/conformance-scenario.md carries the clause');
    },
  );

  it.runIf(hasCorpus)('names every register entry’s tasklist in the corpus', () => {
    // The orphan half, stated directly: an entry about a tasklist nobody can read is a claim about
    // nothing. (`auditGates` fails on it too; this says which file is missing.)
    const ids = new Set(collectTasklists(TASKS_DIR).map((t) => t.id));
    for (const entry of GATE_DECLARATIONS) expect([entry.tasklist, ids.has(entry.tasklist)]).toEqual([entry.tasklist, true]);
  });

  it('requires a shipped-ahead entry to name the proposal that closes it', () => {
    for (const entry of GATE_DECLARATIONS.filter((e) => e.verdict === 'shipped-ahead'))
      expect(entry.proposal?.trim() ?? '').not.toBe('');
  });
});

describe('55 as it stood — the fixture this check was written from', () => {
  it.runIf(hasFiftyFive)('is detected as a shipped tasklist declaring a koine gate', () => {
    const gate = detectKoineGate(fiftyFive());
    expect(gate).not.toBeNull();
    expect(gate?.shipped).toBe(true);
    expect(gate?.mergedToMain).toBe('9ec7350');
    // Both signals, because 55 declared both — and a future tasklist may declare only one.
    expect(gate?.dependsOn).toContain('koine:68-kcs-open-questions');
    expect(gate?.quotes).toContain('Cross-repo: gated on the ratified koine extension.');
    expect(gate?.quotes.some((q) => /When koine ratifies a KCS emitted-telemetry/.test(q))).toBe(
      true,
    );
  });

  it.runIf(hasFiftyFive)('FAILS against an empty register — the state the repo was actually in', () => {
    const audit = auditGates([detectKoineGate(fiftyFive()) as DetectedGate], () => null, []);
    expect(audit.failures).toHaveLength(1);
    expect(audit.failures[0]?.kind).toBe('undisclosed');
    expect(audit.failures[0]?.message).toContain('55-kcs-observability-rewrite: SHIPPED (9ec7350)');
    expect(audit.failures[0]?.message).toContain('GATE_DECLARATIONS says nothing about it');
  });

  it.runIf(hasFiftyFive)('is REPORTED, not failed, once the register says what happened', () => {
    const koine = fakeKoine({
      'specs/conformance-scenario.md': '# KCS\n\nNo telemetry clause here.\n',
    });
    const audit = auditGates(
      [detectKoineGate(fiftyFive()) as DetectedGate],
      koineDocReader(koine),
      [fiftyFiveBeforeTheFold()],
    );
    expect(audit.failures).toEqual([]);
    expect(audit.reported.map((f) => f.kind)).toEqual(['shipped-ahead']);
    expect(audit.reported[0]?.message).toContain('still contains none of: emitted telemetry');
  });

  it.runIf(hasFiftyFive)('goes RED the day koine folds the clause, so the disclosure cannot outlive its gap', () => {
    const koine = fakeKoine({
      'specs/conformance-scenario.md':
        '# KCS\n\n## §9 Emitted telemetry\n\nA participant MAY emit an observed span.\n',
    });
    const audit = auditGates(
      [detectKoineGate(fiftyFive()) as DetectedGate],
      koineDocReader(koine),
      [fiftyFiveBeforeTheFold()],
    );
    expect(audit.reported).toEqual([]);
    expect(audit.failures[0]?.kind).toBe('stale');
    expect(audit.failures[0]?.message).toContain('koine FOLDED this clause');
    expect(audit.failures[0]?.message).toContain('re-verdict this entry `ratified`');
  });

  /**
   * The remedy the stale-absent message names has to be a remedy. It said DELETE until
   * 2026-09-12, and deleting is not a close for a tasklist that still declares a gate and still
   * shipped — the entry goes away and the very next run fails the same tasklist as *undisclosed*
   * instead. An instruction that swaps one red for another is worse than none: it sends the
   * person who owns the rewrite down a path that cannot end, and the second failure names a
   * different defect than the one they were fixing.
   */
  it.runIf(hasFiftyFive)('does not tell a reader to delete an entry deletion cannot close', () => {
    const koine = fakeKoine({
      'specs/conformance-scenario.md': '# KCS\n\n## §9 The exchange record (emitted telemetry)\n',
    });
    const gate = detectKoineGate(fiftyFive()) as DetectedGate;
    const stale = auditGates([gate], koineDocReader(koine), [fiftyFiveBeforeTheFold()]);
    expect(stale.failures[0]?.message).not.toContain('DELETE this entry');

    // Take the message at its old word — delete the entry — and the gate is still red, at a
    // different defect. This is the whole reason the wording changed.
    const deleted = auditGates([gate], koineDocReader(koine), []);
    expect(deleted.failures.map((f) => f.kind)).toEqual(['undisclosed']);
    expect(deleted.failures[0]?.message).toContain('GATE_DECLARATIONS says nothing about it');
  });

  it.runIf(hasFiftyFive)('goes green on the close it does name — the surface rewritten, the entry re-verdicted', () => {
    const koine = fakeKoine({
      'specs/conformance-scenario.md': '# KCS\n\n## §9 The exchange record (emitted telemetry)\n',
    });
    const closed: GateDeclaration = {
      ...entryFor('55-kcs-observability-rewrite'),
      verdict: 'ratified',
      note: 'koine folded it as KCS 0.4.0 §9 (2026-09-12); the surface was rewritten against it.',
    };
    const audit = auditGates([detectKoineGate(fiftyFive()) as DetectedGate], koineDocReader(koine), [
      closed,
    ]);
    expect(audit.failures).toEqual([]);
    expect(audit.ratified[0]?.message).toContain('RATIFIED');
  });
});

describe('what counts as a gate — and what must not', () => {
  const tasklist = (document: unknown): Tasklist => ({ id: 'x', file: 'x.json', document });

  it('detects a prose-only gate, with no dependsOn at all', () => {
    const gate = detectKoineGate(
      tasklist({ description: 'Cross-repo: gated on the ratified koine extension.' }),
    );
    expect(gate?.dependsOn).toEqual([]);
    expect(gate?.quotes).toHaveLength(1);
  });

  it('detects the koine-event shape ("when koine ratifies …")', () => {
    expect(
      detectKoineGate(tasklist({ d: 'When koine ratifies the extension, rewrite spans.ts.' })),
    ).not.toBeNull();
  });

  it('detects a dependsOn gate nested inside a story', () => {
    const gate = detectKoineGate(
      tasklist({ userStories: [{ id: 'US-1', dependsOn: ['koine:12-a-clause'] }] }),
    );
    expect(gate?.dependsOn).toEqual(['koine:12-a-clause']);
  });

  it('ignores an INTERNAL story gate — "GATED ON US-1" is not a koine gate', () => {
    expect(
      detectKoineGate(tasklist({ d: 'GATED ON US-1 and US-2: proceed only if the spike confirmed.' })),
    ).toBeNull();
  });

  it('ignores a policy sentence that merely mentions koine and ratification', () => {
    // 70-spec-pin-repin-and-drift-gate, verbatim — the near-miss that shaped the pattern.
    expect(
      detectKoineGate(
        tasklist({
          d:
            "A stated policy lives next to the pins covering what agora does when koine's spec is " +
            'at candidate: pin forward, hold at the last ratified version, or pin forward only ' +
            'when the change is additive.',
        }),
      ),
    ).toBeNull();
  });

  it.runIf(hasCorpus)('finds neither of those two in the real corpus', () => {
    const ids = realGates().map((g) => g.id);
    expect(ids).not.toContain('10-litellm-leaf-gateway');
    expect(ids).not.toContain('70-spec-pin-repin-and-drift-gate');
    expect(ids).toContain('55-kcs-observability-rewrite');
  });

  it('counts a tasklist as shipped when merged, or when every story passes', () => {
    expect(hasShipped({ mergedToMain: 'abc1234' })).toBe(true);
    expect(hasShipped({ userStories: [{ passes: true }, { passes: true }] })).toBe(true);
    expect(hasShipped({ userStories: [{ passes: true }, { passes: false }] })).toBe(false);
    expect(hasShipped({ userStories: [] })).toBe(false);
    expect(hasShipped({})).toBe(false);
  });

  it('lets an unshipped gate wait, undisclosed and unfailed', () => {
    const gate = detectKoineGate(
      tasklist({ dependsOn: ['koine:71-autonomy-posture-clause'], userStories: [{ passes: false }] }),
    ) as DetectedGate;
    const audit = auditGates([gate], () => null, []);
    expect(audit.failures).toEqual([]);
    expect(audit.waiting.map((g) => g.id)).toEqual(['x']);
  });
});

describe('a register entry is a claim, re-checked every run', () => {
  const shipped = (id: string): DetectedGate => ({
    id,
    file: `tasks/chief/completed/${id}.json`,
    shipped: true,
    mergedToMain: 'deadbee',
    dependsOn: ['koine:1-a-clause'],
    quotes: ['gated on koine.'],
  });
  const base: GateDeclaration = {
    tasklist: 'a-tasklist',
    declared: 'gated on koine',
    doc: 'specs/capability-bus.md',
    clause: ['the clause'],
    verdict: 'ratified',
    note: 'held',
  };
  const withClause = koineDocReader(
    fakeKoine({ 'specs/capability-bus.md': '# KCB\n\nHere is the clause.\n' }),
  );
  const withoutClause = koineDocReader(fakeKoine({ 'specs/capability-bus.md': '# KCB\n' }));

  it('passes a ratified claim koine’s document supports', () => {
    const audit = auditGates([shipped('a-tasklist')], withClause, [base]);
    expect(audit.failures).toEqual([]);
    expect(audit.ratified.map((f) => f.tasklist)).toEqual(['a-tasklist']);
  });

  it('fails a ratified claim koine’s document does not support', () => {
    const audit = auditGates([shipped('a-tasklist')], withoutClause, [base]);
    expect(audit.failures[0]?.kind).toBe('stale');
    expect(audit.failures[0]?.message).toContain('recorded as held when it was not');
  });

  it('fails a ratified claim whose document koine does not even have', () => {
    const audit = auditGates([shipped('a-tasklist')], () => null, [base]);
    expect(audit.failures[0]?.message).toContain('does not exist');
  });

  it('fails a shipped-ahead disclosure with no proposal', () => {
    const audit = auditGates([shipped('a-tasklist')], withoutClause, [
      { ...base, verdict: 'shipped-ahead' },
    ]);
    expect(audit.failures[0]?.message).toContain('must name the proposal');
  });

  it('fails an entry that names neither a document nor a clause', () => {
    const audit = auditGates([shipped('a-tasklist')], withClause, [
      { ...base, doc: null, clause: [] },
    ]);
    expect(audit.failures[0]?.message).toContain('must name the koine document AND at least one');
  });

  it('fails a not-a-surface-gate entry that pretends to check koine', () => {
    const audit = auditGates([shipped('a-tasklist')], withClause, [
      { ...base, verdict: 'not-a-surface-gate' },
    ]);
    expect(audit.failures[0]?.message).toContain('it asserts nothing about koine');
  });

  it('excludes a not-a-surface-gate entry that checks nothing, with its reason', () => {
    const audit = auditGates([shipped('a-tasklist')], withClause, [
      { ...base, verdict: 'not-a-surface-gate', doc: null, clause: [], note: 'it quotes 55' },
    ]);
    expect(audit.failures).toEqual([]);
    expect(audit.excluded[0]?.message).toContain('NOT A SURFACE GATE — it quotes 55');
  });

  it('fails an entry for a tasklist that declares no gate at all', () => {
    const audit = auditGates([shipped('a-tasklist')], withClause, [
      base,
      { ...base, tasklist: 'a-tasklist-that-went-away' },
    ]);
    expect(audit.failures.map((f) => f.kind)).toEqual(['orphaned']);
    expect(audit.failures[0]?.message).toContain('a-tasklist-that-went-away');
  });
});

describe('the CLI contract', () => {
  it('goes red, end to end, on an undisclosed gated ship', () => {
    const tasks = fakeTasks({
      'completed/99-a-surface': {
        mergedToMain: 'c0ffee1',
        description: 'Cross-repo: gated on the ratified koine extension.',
      },
    });
    const koine = fakeKoine({ 'specs/conformance-scenario.md': '# KCS\n' });
    const { code, err } = runCli(['--tasks', tasks, '--koine', koine]);
    expect(code).toBe(1);
    expect(err).toContain('99-a-surface: SHIPPED (c0ffee1)');
    expect(err).toContain('undisclosed or misdescribed');
  });

  it('goes red, end to end, when the register describes tasklists the corpus does not have', () => {
    // The other direction of the ratchet: point the CLI at a corpus with none of the declared
    // tasklists in it and every entry is orphaned. A register is only a record while it still
    // matches the thing it claims to describe. (The green end-to-end run is the real corpus, at
    // the top of this file — `ran in ENFORCED mode, and says so`.)
    const tasks = fakeTasks({ '99-plain': { description: 'No cross-repo gate here.' } });
    const koine = fakeKoine({ 'specs/conformance-scenario.md': '# KCS\n' });
    const { code, err } = runCli(['--tasks', tasks, '--koine', koine]);
    expect(code).toBe(1);
    expect(err).toContain('55-kcs-observability-rewrite: GATE_DECLARATIONS has an entry');
    expect(err).toContain('declares no koine gate');
  });

  it('skips loudly with no koine sibling — never a silent pass', () => {
    const { code, out, err } = runCli([], () => null);
    expect(code).toBe(0);
    expect(err).toBe(SKIP_NOTICE);
    expect(err).toContain('gated-ship report: SKIPPED');
    expect(err).toContain('clone koine next to agora');
    expect(out).toBe('');
    // Nothing in the notice can be mistaken for the ENFORCED all-clear.
    expect(err).not.toContain('all accounted for');
  });

  it('skips loudly with no tasks/chief/ — the repo:<submodule> worktree case', () => {
    const { code, err } = runCli([], undefined, () => join(tmpdir(), 'agora-no-such-tasks'));
    expect(code).toBe(0);
    expect(err).toBe(NO_TASKS_NOTICE);
    expect(err).toContain('no tasks/chief/');
  });

  it('rejects an unknown argument, and a flag with no value, with the usage exit code', () => {
    expect(runCli(['--all', 'x']).code).toBe(2);
    expect(runCli(['--koine']).code).toBe(2);
  });

  it('rejects a directory that does not exist', () => {
    const { code, err } = runCli(['--koine', join(tmpdir(), 'agora-no-such-koine')]);
    expect(code).toBe(2);
    expect(err).toContain('no such directory');
  });
});
