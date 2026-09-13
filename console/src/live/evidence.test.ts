// @vitest-environment node
//
// Real sockets: producing the evidence runs the whole encoded suite over live links, so these
// tests take a few hundred ms and assert on what actually crossed them.
/**
 * The committed artifact, and whether it can be believed.
 *
 * `summary.ts` computes the ratio; this file is about the ratio somebody else can *cite*. Three
 * failures matter here and each has a test:
 *
 * 1. **Stale.** A committed result that no longer describes what the suite does is worse than
 *    none, because it is cited with confidence. `--check` regenerates and compares the address.
 * 2. **Unlabelled.** A slot the artifact cannot say was live or stood in for is read as real.
 * 3. **Reaching into koine.** Per ADR-0001 evidence flows back by being citable. The writer
 *    refuses any path outside the console package, so a regeneration cannot edit a sibling.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { KOINE_SCENARIOS } from '../kcs/scenarios/index.ts';
import {
  buildEvidence,
  diskFixtures,
  evidenceDrift,
  EVIDENCE_COMMAND,
  EVIDENCE_FILE,
  EVIDENCE_PATH,
  formatEvidence,
  LIVE_CAST,
  main,
  produceEvidence,
  readEvidence,
  serializeEvidence,
  verifyEvidence,
  writeEvidence,
  type LiveRunEvidence,
} from './evidence.ts';

const STAMP = (): string => '2026-01-01T00:00:00.000Z';

/** The artifact as committed. Absent is a failure in its own right — see the first test. */
const committed = readEvidence();

describe('the committed artifact', () => {
  it('exists, and says what it is evidence of', () => {
    expect(committed, `${EVIDENCE_FILE} is missing — run \`${EVIDENCE_COMMAND}\``).toBeDefined();
    const evidence = committed as LiveRunEvidence;

    // Everything koine's gate has to read off it without opening a second file: which
    // participants listened, which were recordings, what each scenario concluded, and the one
    // command that produces it again.
    expect(evidence.command).toBe(EVIDENCE_COMMAND);
    expect(evidence.check_command).toBe(`${EVIDENCE_COMMAND} --check`);
    expect(evidence.cast).toEqual([...LIVE_CAST].sort((left, right) => left.localeCompare(right)));
    expect(evidence.scenarios.map((entry) => entry.scenario)).toEqual(
      KOINE_SCENARIOS.map((entry) => entry.scenario.id),
    );
    for (const entry of evidence.scenarios) {
      // Cited to koine's own prose, so the gate can tell which pass this replays.
      expect(entry.source).toBe(
        KOINE_SCENARIOS.find((koine) => koine.scenario.id === entry.scenario)?.source,
      );
      expect(typeof entry.green).toBe('boolean');
      expect(entry.coverage.live + entry.coverage.standin).toBe(entry.coverage.total);
      // Every slot labelled, one way or the other. An unlabelled one reads as real.
      expect(entry.live.length + entry.standins.length).toBe(entry.coverage.total);
      for (const standin of entry.standins) expect(standin.fixtures).not.toBe('');
    }
  });

  it('answers to its own name — an edited verdict no longer verifies', async () => {
    const evidence = committed as LiveRunEvidence;

    expect(await verifyEvidence(evidence)).toBe(true);
    // The challenge that makes it worth keeping: flip the verdict after the fact and the
    // address stops matching. A citation is only as good as this.
    expect(await verifyEvidence({ ...evidence, green: !evidence.green })).toBe(false);
    // …but wall-clock is outside the address, so re-writing it hours later is not a change in
    // what was observed (the same split `kcs/archive.ts` makes for a report).
    expect(await verifyEvidence({ ...evidence, generated_at: STAMP() })).toBe(true);
  });

  it('is current: regenerating it observes the same fabric', async () => {
    // The staleness gate, and the reason this file is in `make check-console` rather than a
    // command somebody remembers to run. `--check` re-runs the whole suite over live links.
    expect(await main(['node', 'evidence.ts', '--check'])).toBe(0);
  }, 60_000);

  it('is what `make kcs-evidence` produces — one command, not two', () => {
    const makefile = readFileSync(new URL('../../../Makefile', import.meta.url), 'utf8');
    // The Makefile spells `node` as `$(NODE)` — scripts/with-node22.sh, which locates a Node 22+
    // and execs node with the arguments unchanged (CLAUDE.md, "Quality gates"). Normalize that
    // away before comparing: the claim here is that the command the artifact NAMES is the command
    // the Makefile RUNS, not how the interpreter gets found. Pin the spelling too, so the
    // normalization cannot quietly start hiding a real rename.
    const recipes = makefile.replace(/\$\(NODE\) /g, 'node ');

    expect(makefile).toMatch(/^NODE\s*:=.*with-node22\.sh node$/m);
    expect(recipes).toContain(EVIDENCE_COMMAND);
    expect(recipes).toContain(`${EVIDENCE_COMMAND} --check`);
  });
});

describe('producing it', () => {
  it('records the live and the stood-in halves of a real run', async () => {
    const evidence = await produceEvidence(LIVE_CAST, { now: STAMP, fixtures: diskFixtures() });

    expect(evidence.generated_at).toBe(STAMP());
    expect(evidence.green).toBe(true);
    expect(evidence.transport_failures).toEqual([]);
    // Re-measured twice on the `910-…` branch, and the contrast is the point. The DR-7/DR-8
    // encoding EXTENSIONS took `kcs:live-schema-mutation` from 16 assertions to 44 and
    // `kcs:multi-authority` from 13 to 27 and moved this by **nothing**: the unit is the
    // participant slot — who was listening — and a fold changes what a conformant peer says,
    // not who is in the room. Encoding koine's thirteenth pressure test (DR-14) moved it for
    // exactly the opposite reason — a new scenario brings four more slots, three of them
    // recordings and one of them `refkb`, which is in the committed cast. So the ratio FALLS,
    // 59% → 56%, on a branch that added conformance coverage. That is the honest direction: a
    // percentage that only ever rises is a percentage nobody is measuring.
    expect(evidence.coverage).toEqual({ live: 27, standin: 21, total: 48, percent: '56%' });
    // Partly real is its own verdict, and it is not a live pass: the artifact must not read
    // like proof the whole fabric holds when twenty-one slots were recordings.
    expect(evidence.verdict).toBe('partial-live');
    expect(evidence.live_pass).toBe(false);
    // The same run, again, mints the same id — which is what makes "stale" detectable at all.
    expect(evidence.evidence_id).toBe((committed as LiveRunEvidence).evidence_id);
  }, 60_000);

  it('leads with the ratio and the address, where a reader will see them', () => {
    const lines = formatEvidence(committed as LiveRunEvidence).split('\n');

    expect(lines[0]).toContain('PARTIAL LIVE');
    expect(lines[1]).toContain('56% of participant slots live');
    expect(lines[2]).toBe((committed as LiveRunEvidence).evidence_id);
    expect(lines[3]).toContain(EVIDENCE_COMMAND);
  });

  it('serialises canonically, so a diff between two artifacts is a diff between two runs', () => {
    expect(serializeEvidence(committed as LiveRunEvidence)).toBe(
      readFileSync(EVIDENCE_PATH, 'utf8'),
    );
  });
});

describe('the staleness check', () => {
  const fresh = (): LiveRunEvidence => structuredClone(committed as LiveRunEvidence);

  it('passes an artifact that observed the same fabric, however old the stamp', () => {
    expect(evidenceDrift({ ...fresh(), generated_at: '2020-01-01T00:00:00.000Z' }, fresh())).toEqual(
      [],
    );
  });

  it('names what moved when a scenario changes verdict', async () => {
    const stale = fresh();
    const first = stale.scenarios[0];
    if (first === undefined) throw new Error('the artifact records no scenarios');
    stale.scenarios = [{ ...first, green: false, verdict: 'red' }, ...stale.scenarios.slice(1)];
    const restamped = await buildEvidence(
      { ...summaryless(stale) },
      LIVE_CAST,
      { now: STAMP },
    );

    const drift = evidenceDrift(restamped, fresh());

    expect(drift[0]).toContain('is stale');
    expect(drift.join('\n')).toContain(`${first.scenario}: red (red) → green (${first.verdict})`);
    expect(drift.join('\n')).toContain(EVIDENCE_COMMAND);
  });

  it('says so when nothing has been produced yet, rather than passing quietly', () => {
    expect(evidenceDrift(undefined, fresh())).toEqual([
      `${EVIDENCE_FILE} does not exist — run \`${EVIDENCE_COMMAND}\` to produce it`,
    ]);
  });
});

describe('what it refuses to do', () => {
  it('will not write outside the console package — koine is cited, never edited', () => {
    // ADR-0001: the flow is one-way. A regeneration that could reach a sibling checkout is a
    // tasklist editing the spec repo it is supposed to produce evidence for.
    expect(() => writeEvidence(committed as LiveRunEvidence, '/tmp/kcs-live-run.json')).toThrow(
      /outside/u,
    );
    expect(() =>
      writeEvidence(committed as LiveRunEvidence, `${EVIDENCE_PATH}/../../../koine/evidence.json`),
    ).toThrow(/outside/u);
  });

  it('will not read a stand-in recording from outside the console package either', async () => {
    await expect(diskFixtures()('../../koine/scenarios/e2e-finetune.md')).rejects.toThrow(
      /refusing to read a fixture outside/u,
    );
  });

  it('rejects a flag it does not know rather than guessing at it', async () => {
    expect(await main(['node', 'evidence.ts', '--force'])).toBe(2);
  });
});

/**
 * Re-shape an artifact back into the summary `buildEvidence` takes.
 *
 * Only the drift test needs it: it has to produce a *differing* artifact without standing the
 * whole cast up a second time, and going through `buildEvidence` keeps the address derived the
 * one way rather than hand-written.
 */
function summaryless(evidence: LiveRunEvidence): Parameters<typeof buildEvidence>[0] {
  return {
    scenarios: evidence.scenarios.map((entry) => ({
      scenario: entry.scenario,
      title: entry.title,
      green: entry.green,
      durationMs: 0,
      verdict: entry.verdict,
      livePass: entry.live_pass,
      coverage: {
        live: entry.coverage.live,
        standin: entry.coverage.standin,
        total: entry.coverage.total,
        ratio: entry.coverage.total === 0 ? 0 : entry.coverage.live / entry.coverage.total,
      },
      live: [...entry.live],
      standins: entry.standins.map((standin) => ({ ...standin })),
      transportFailures: [...entry.transport_failures],
    })),
    green: evidence.green,
    verdict: evidence.verdict,
    livePass: evidence.live_pass,
    coverage: {
      live: evidence.coverage.live,
      standin: evidence.coverage.standin,
      total: evidence.coverage.total,
      ratio: evidence.coverage.total === 0 ? 0 : evidence.coverage.live / evidence.coverage.total,
    },
    participants: evidence.participants.map((entry) => ({ ...entry })),
    transportFailures: [...evidence.transport_failures],
    durationMs: 0,
  };
}
