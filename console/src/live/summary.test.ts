// @vitest-environment node
//
// Real sockets again: the peers this promotes bind loopback ports and are dialed with the
// platform `fetch`, so the ratio these tests assert on is a ratio of exchanges that happened.
/**
 * How much of the suite was real — and whether the result says so.
 *
 * `live.test.ts` proves one scenario crosses real sockets. These tests hold the *reporting*
 * to account, because the honest failure mode left after that one is quieter: a suite driven
 * entirely by delta-N recordings, every step green, read by somebody as evidence that the
 * fabric holds.
 */
import { describe, expect, it } from 'vitest';

import { KOINE_SCENARIOS } from '../kcs/scenarios/index.ts';
import { LIVE_CAST } from './evidence.ts';
import { ANALYZER, FORMAT_STRESS, MEDIASTORE } from '../kcs/scenarios/format-stress.ts';
import {
  formatLiveSummary,
  percent,
  runLiveSuite,
  summariseLiveScenario,
  UnlabelledParticipantError,
  type LiveSuiteSummary,
} from './summary.ts';
import type { LiveScenarioResult } from './run.ts';

/** Every encoded koine scenario, in the order the coverage gate lists them. */
const SUITE = KOINE_SCENARIOS.map((entry) => entry.scenario);

/**
 * The peers a run can bring up today — the **committed** cast, imported rather than restated.
 *
 * A cast is a claim about *adoption*, so it is a list of names and nothing else: no scenario
 * mentions it, and moving a name in or out is the entire diff between a more and a less real
 * run. The ones absent are absent for a stated reason: promoting a peer whose steps assert
 * `cost_within_ceiling` goes red, because neither the MCP nor the A2A wire extracts routing
 * metadata yet (the openai wire is the only one that reads `body.agora`). That is a gap in
 * the wires, and it is visible here as a stand-in rather than papered over.
 *
 * It comes from `evidence.ts` because that is the cast the committed artifact was produced
 * with: the coverage numbers asserted below are therefore a gate on the artifact's own cast,
 * and a name added there without re-measuring turns this file red.
 */
const CAST = LIVE_CAST;

/** A run's per-scenario live/total, as `id → "live/total"` — the shape a reader scans. */
function coverageOf(summary: LiveSuiteSummary): Record<string, string> {
  return Object.fromEntries(
    summary.scenarios.map((entry) => [entry.scenario, `${entry.coverage.live}/${entry.coverage.total}`]),
  );
}

describe('a suite driven entirely by stand-ins', () => {
  it('reports as such, and does not read as a live pass', async () => {
    const summary = await runLiveSuite({ scenarios: SUITE });

    // Green, and that is precisely the trap: every step passed, and not one socket was
    // opened. A run like this proves the encoding — which is the replay path's claim — and
    // must never be citable as proof that the fabric holds.
    expect(summary.green).toBe(true);
    expect(summary.verdict).toBe('no-live-links');
    expect(summary.livePass).toBe(false);
    expect(summary.coverage.live).toBe(0);
    expect(summary.coverage.standin).toBe(summary.coverage.total);
    expect(percent(summary.coverage)).toBe('0%');
    expect(formatLiveSummary(summary)).toContain('NO LIVE LINKS');
  }, 30_000);

  it('names the delta-N recording behind every stood-in participant', async () => {
    const summary = await runLiveSuite({ scenarios: SUITE });

    // KCS 0.2.0's delta N is "a participant that has not adopted the bus MAY declare a
    // standin; the console uses it and records that it did". The second half is the one a
    // reader depends on, so every stand-in carries the fixture that drove it.
    const standins = summary.scenarios.flatMap((entry) => entry.standins);
    expect(standins.length).toBe(summary.coverage.total);
    for (const standin of standins) expect(standin.fixtures).toMatch(/^fixtures\/.+\.json$/u);
    expect(summary.scenarios.every((entry) => entry.live.length === 0)).toBe(true);
  }, 30_000);
});

describe('a suite with part of the cast listening', () => {
  it('states the ratio rather than implying it', async () => {
    const summary = await runLiveSuite({ scenarios: SUITE, cast: CAST });

    expect(summary.green).toBe(true);
    expect(summary.transportFailures).toEqual([]);
    // Live against stood in, counted in participant slots, per scenario and over the suite.
    expect(coverageOf(summary)).toEqual({
      'kcs:worlds-to-fabric': '3/3',
      'kcs:media-transform': '3/4',
      'kcs:kmi-otio-roundtrip': '3/4',
      'kcs:finetune': '2/3',
      'kcs:finetune-multimodal': '1/3',
      'kcs:producer-exhaust-finetune': '1/3',
      // The two the DR-7/DR-8 extensions rewrote (`910-…`). Both grew by roughly their own
      // size in assertions — 16→44 and 13→27 — and by nothing here: a slot is a participant,
      // and neither fold added one. Re-measured after the extension, left where it was.
      'kcs:live-schema-mutation': '2/4',
      'kcs:multi-authority': '3/6',
      // The three koine added after the encoding set was frozen at nine (DR-11/12/13). Two
      // of them stand in for the whole of one owner's side, which is why the suite ratio
      // holds at 59% rather than rising: more scenarios, the same five identities listening.
      'kcs:resume-checkpoint': '2/4',
      'kcs:subscription-firehose': '3/4',
      'kcs:cross-owner-posture': '2/4',
      // The thirteenth, encoded on this branch because koine filed its absence as DR-14.
      // Four peers, one of them (`refkb`) in the committed cast — so the suite ratio FALLS
      // from 59% to 56% for the honest reason: a new scenario brings three more recordings
      // and one more live slot, and a percentage that only ever rises is a percentage nobody
      // is measuring.
      'kcs:audio-modalities': '1/4',
      'kcs:format-stress': '1/2',
    });
    expect(summary.coverage).toEqual({ live: 27, standin: 21, total: 48, ratio: 27 / 48 });
    expect(percent(summary.coverage)).toBe('56%');
    // Partly real is its own verdict: it is not a live pass, and it is not nothing either.
    expect(summary.verdict).toBe('partial-live');
    expect(summary.livePass).toBe(false);
  }, 60_000);

  it('says which scenarios were wholly live and which were not', async () => {
    const summary = await runLiveSuite({ scenarios: SUITE, cast: CAST });
    const verdicts = Object.fromEntries(
      summary.scenarios.map((entry) => [entry.scenario, entry.verdict]),
    );

    // One scenario's whole cast is up, so that scenario — and only that scenario — is a live
    // pass. Per-scenario, because a suite-level average would hide it either way.
    expect(verdicts['kcs:worlds-to-fabric']).toBe('live-pass');
    expect(summary.scenarios.find((entry) => entry.scenario === 'kcs:worlds-to-fabric')?.livePass).toBe(
      true,
    );
    expect(verdicts['kcs:format-stress']).toBe('partial-live');
  }, 60_000);

  it('tallies each identity across the suite, live and stood in alike', async () => {
    const summary = await runLiveSuite({ scenarios: SUITE, cast: CAST });
    const tally = Object.fromEntries(
      summary.participants.map((entry) => [entry.identity, `${entry.live} live / ${entry.standin} standin`]),
    );

    expect(tally['analyzer:agent:pipeline']).toBe('10 live / 0 standin');
    expect(tally['provider:agent:trainer']).toBe('0 live / 3 standin');
    // Two of the same platform's agents, one of them up and one of them not: the tally is per
    // identity, so a cast that half-adopted cannot round itself up to "mediastore is live".
    expect(tally['mediastore:agent:adapter']).toBe('1 live / 0 standin');
    expect(tally['mediastore:agent:composer']).toBe('0 live / 4 standin');
  }, 60_000);

  it('prints the ratio at the top, where a reader will actually see it', async () => {
    const text = formatLiveSummary(await runLiveSuite({ scenarios: SUITE, cast: CAST }));

    expect(text.split('\n')[0]).toBe('KCS over live links — PARTIAL LIVE');
    expect(text).toContain('56% of participant slots live (27 live, 21 stand-in, 48 total)');
    expect(text).toContain('stand-in: mediastore:agent:composer ← fixtures/koine/format-stress/mediastore.json');
  }, 60_000);
});

describe('promoting a stand-in', () => {
  it('is a fixture change and not a scenario rewrite', async () => {
    // The document as encoded, before anything is run against it.
    const encoded = JSON.stringify(FORMAT_STRESS);

    const stood = await runLiveSuite({ scenarios: [FORMAT_STRESS] });
    const promoted = await runLiveSuite({ scenarios: [FORMAT_STRESS], cast: [ANALYZER] });

    // The one thing that must not have happened: an edit to the encoding. `cast` is the whole
    // of the difference between the two runs — delta N's promise, checked rather than stated.
    expect(JSON.stringify(FORMAT_STRESS)).toBe(encoded);
    expect(stood.scenarios[0]?.coverage.live).toBe(0);
    expect(promoted.scenarios[0]?.live).toEqual([ANALYZER]);
    expect(promoted.scenarios[0]?.standins.map((entry) => entry.identity)).toEqual([MEDIASTORE]);
    // Same document, same verdict, different substrate — which is the property that makes a
    // stand-in an honest placeholder rather than a second implementation.
    expect(stood.green && promoted.green).toBe(true);
    expect(promoted.verdict).toBe('partial-live');
    expect(stood.verdict).toBe('no-live-links');
  }, 30_000);

  it('leaves the run asking the same questions it asked stood in for', async () => {
    const stood = await runLiveSuite({ scenarios: [FORMAT_STRESS] });
    const promoted = await runLiveSuite({ scenarios: [FORMAT_STRESS], cast: [ANALYZER] });
    const asked = (summary: LiveSuiteSummary): string[] =>
      summary.scenarios.flatMap((entry) => [entry.scenario, ...entry.standins.map((s) => s.fixtures)]);

    // The fixture behind the peer that is still stood in for is unchanged too: promotion
    // removed a recording from the run, it did not rewrite the ones that remain.
    expect(asked(promoted)).toEqual(['kcs:format-stress', 'fixtures/koine/format-stress/mediastore.json']);
    expect(asked(stood)[0]).toBe(asked(promoted)[0]);
  }, 30_000);

  it('refuses a cast member no scenario has a recording for', async () => {
    await expect(
      runLiveSuite({ scenarios: [FORMAT_STRESS], cast: ['nobody:agent:ghost'] }),
    ).rejects.toThrow(/nobody:agent:ghost/u);
  });
});

describe('a participant that cannot say how it was reached', () => {
  it('is an error, not a slot a reader will assume was real', () => {
    const unlabelled: LiveScenarioResult = {
      scenario: 'kcs:format-stress',
      title: 'stand-in with nothing behind it',
      green: true,
      durationMs: 1,
      participants: [{ identity: MEDIASTORE, mode: 'standin', exchanges: 0 }],
      transportFailures: [],
      report: {} as LiveScenarioResult['report'],
    };

    expect(() => summariseLiveScenario(unlabelled)).toThrow(UnlabelledParticipantError);
    expect(() =>
      summariseLiveScenario({
        ...unlabelled,
        participants: [{ identity: ANALYZER, mode: 'live', exchanges: 3 }],
      }),
    ).toThrow(/recorded live with no address/u);
  });
});
