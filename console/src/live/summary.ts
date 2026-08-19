/**
 * How much of a live run was **real** — the ratio, stated rather than implied.
 *
 * `run.ts` proves one scenario can cross real sockets. This module answers the question a
 * reader of that result actually has: *how much of it did?* A suite where one participant
 * listens and five are read off recordings is a useful run and an honest one — but only if
 * it says so. The failure this exists to prevent is the quieter cousin of the one `run.ts`
 * closes: not a run that fell back to a fixture, but a run that was **always** fixtures and
 * is read as a live pass because the word "live" appears in the command that produced it.
 *
 * So three rules hold here, and none of them is a formatting preference:
 *
 * 1. **Every stand-in is labelled.** A participant that was stood in for carries the delta-N
 *    recording that drove it ({@link LiveStandin}). A record that cannot say which — live
 *    with no address, or stood in with no fixture — is an {@link UnlabelledParticipantError},
 *    because an unlabelled slot is exactly the slot a reader would assume was real.
 * 2. **The ratio is a field, not a footnote.** {@link LiveCoverage} counts participant slots
 *    live against stood in, per scenario and over the suite, and it is computed from the
 *    records rather than declared by the caller.
 * 3. **`livePass` means every slot was live and green.** A suite that is entirely stand-ins
 *    reports {@link LiveVerdict `no-live-links`} and `livePass: false` even when every step
 *    passed — that run proves the encoding, which is the replay path's job, and it must not
 *    be citable as proof that the fabric holds.
 *
 * The suite runner here promotes a **cast** — identities to bring up from their own
 * recordings — and is the only thing that varies between a fully stood-in run and a fully
 * live one. No scenario document is read for anything but its participants and its steps, so
 * adoption is a change to the cast and never to the encoding (KCS delta N).
 */
import type { ScenarioDocument } from '@agora/schemas';

import type { HttpFetch } from '../kcs/http.ts';
import type { FixtureLoader } from '../kcs/standin.ts';
import type { Resolver } from '@agora/resolver';

import type { LivePeer, LiveTransport } from './peer.ts';
import {
  closePeers,
  promoteStandins,
  runLiveScenario,
  type LiveScenarioResult,
} from './run.ts';

/**
 * Thrown when a participant record cannot say how it was reached.
 *
 * Loud, because the alternative is a slot a reader counts as real when nothing was dialed for
 * it — the whole reason this module exists.
 */
export class UnlabelledParticipantError extends Error {
  readonly scenario: string;
  readonly identity: string;

  constructor(scenario: string, identity: string, reason: string) {
    super(
      `${scenario} cannot say how ${identity} was reached: ${reason}. ` +
        'An unlabelled participant is read as a real one, which is how a suite of ' +
        'recordings comes to be cited as a live pass.',
    );
    this.name = 'UnlabelledParticipantError';
    this.scenario = scenario;
    this.identity = identity;
  }
}

/** One participant that was stood in for, with the recording that drove it (delta N). */
export interface LiveStandin {
  identity: string;
  fixtures: string;
}

/** Live against stood-in, as a count of participant slots. */
export interface LiveCoverage {
  live: number;
  standin: number;
  total: number;
  /** `live / total`, `0` when there is nothing to count. Rounded nowhere — format at the edge. */
  ratio: number;
}

/**
 * What a run *is*, in one word.
 *
 * * `red` — a step, an assertion or a transport failed. Coverage is beside the point.
 * * `no-live-links` — nothing was dialed. Green here means the encoding is well-formed, which
 *   is the replay path's claim, and nothing more.
 * * `partial-live` — some participants listened and some were recordings. The honest state of
 *   a fabric mid-adoption, and the one a reader most needs the ratio for.
 * * `live-pass` — every participant listened, and it went green.
 */
export type LiveVerdict = 'red' | 'no-live-links' | 'partial-live' | 'live-pass';

/** One scenario's live run, summarised. */
export interface LiveScenarioSummary {
  scenario: string;
  title: string;
  green: boolean;
  durationMs: number;
  verdict: LiveVerdict;
  /** Green **and** nothing stood in for. Strictly narrower than `green` — deliberately. */
  livePass: boolean;
  coverage: LiveCoverage;
  /** The identities that were really listening, in the document's participant order. */
  live: string[];
  standins: LiveStandin[];
  transportFailures: string[];
}

/** A whole suite's live run, summarised. */
export interface LiveSuiteSummary {
  scenarios: LiveScenarioSummary[];
  green: boolean;
  verdict: LiveVerdict;
  livePass: boolean;
  /** Participant **slots** across the suite — a peer in three scenarios counts three times. */
  coverage: LiveCoverage;
  /** Distinct identities, each with the number of scenarios it was live / stood in for in. */
  participants: LiveIdentityTally[];
  transportFailures: string[];
  durationMs: number;
}

/** One identity's share of the suite — a peer may be live in one scenario and stood in in another. */
export interface LiveIdentityTally {
  identity: string;
  live: number;
  standin: number;
}

/**
 * The participants to bring up, as identities or as identity → transport.
 *
 * A cast, not a scenario edit: each named peer is served from the recording its own scenario
 * already declares for it, over whichever of KCB §4's two peer-to-peer transports it is asked
 * to publish. Adoption moves a name into this list; nothing else moves.
 */
export type LiveCast = readonly string[] | Readonly<Record<string, LiveTransport>>;

export interface LiveSuiteOptions {
  scenarios: readonly ScenarioDocument[];
  /** Who is listening. Omitted or empty means a fully stood-in run, and it reports as one. */
  cast?: LiveCast | undefined;
  fixtures?: FixtureLoader | undefined;
  fetch?: HttpFetch | undefined;
  resolver?: Resolver | undefined;
}

/**
 * Run every scenario with the cast live and the rest stood in for, and summarise the lot.
 *
 * A cast member no scenario declares a stand-in for is an error rather than a no-op: a name
 * that quietly matched nothing would show up as a suite with fewer live links than the
 * command that ran it appears to promise, which is the misreading this module is against.
 */
export async function runLiveSuite(options: LiveSuiteOptions): Promise<LiveSuiteSummary> {
  const cast = castTransports(options.cast ?? []);
  const unmatched = new Set(cast.keys());
  const results: LiveScenarioResult[] = [];
  for (const scenario of options.scenarios) {
    const promote = scenario.participants.filter(
      (participant) => participant.standin !== undefined && cast.has(participant.identity),
    );
    for (const participant of promote) unmatched.delete(participant.identity);
    const peers = await standUp(scenario, promote.map((participant) => participant.identity), cast, options.fixtures);
    try {
      results.push(
        await runLiveScenario({
          scenario,
          peers,
          ...(options.fixtures === undefined ? {} : { fixtures: options.fixtures }),
          ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
          ...(options.resolver === undefined ? {} : { resolver: options.resolver }),
        }),
      );
    } finally {
      await closePeers(peers);
    }
  }
  if (unmatched.size > 0) {
    throw new Error(
      `no scenario in this suite declares a stand-in for ${[...unmatched].sort().join(', ')} — ` +
        'there is no recording to promote, so the cast would be smaller than it reads',
    );
  }
  return summariseLiveSuite(results);
}

/** Summarise one scenario's live run. */
export function summariseLiveScenario(result: LiveScenarioResult): LiveScenarioSummary {
  const live: string[] = [];
  const standins: LiveStandin[] = [];
  for (const record of result.participants) {
    if (record.mode === 'live') {
      if (record.endpoint === undefined) {
        throw new UnlabelledParticipantError(
          result.scenario,
          record.identity,
          'it is recorded live with no address',
        );
      }
      live.push(record.identity);
    } else {
      if (record.fixtures === undefined) {
        throw new UnlabelledParticipantError(
          result.scenario,
          record.identity,
          'it is recorded as a stand-in with no fixture behind it',
        );
      }
      standins.push({ identity: record.identity, fixtures: record.fixtures });
    }
  }
  const coverage = coverageOf(live.length, standins.length);
  const verdict = verdictOf(result.green && result.transportFailures.length === 0, coverage);
  return {
    scenario: result.scenario,
    title: result.title,
    green: result.green,
    durationMs: result.durationMs,
    verdict,
    livePass: verdict === 'live-pass',
    coverage,
    live,
    standins,
    transportFailures: result.transportFailures,
  };
}

/** Summarise a whole suite's live run — the ratio a reader is owed, over every scenario. */
export function summariseLiveSuite(results: readonly LiveScenarioResult[]): LiveSuiteSummary {
  const scenarios = results.map(summariseLiveScenario);
  const green = scenarios.every((entry) => entry.green);
  const transportFailures = scenarios.flatMap((entry) =>
    entry.transportFailures.map((failure) => `${entry.scenario}: ${failure}`),
  );
  const coverage = coverageOf(
    scenarios.reduce((total, entry) => total + entry.coverage.live, 0),
    scenarios.reduce((total, entry) => total + entry.coverage.standin, 0),
  );
  const verdict = verdictOf(green && transportFailures.length === 0, coverage);
  return {
    scenarios,
    green,
    verdict,
    livePass: verdict === 'live-pass',
    coverage,
    participants: tally(scenarios),
    transportFailures,
    durationMs: scenarios.reduce((total, entry) => total + entry.durationMs, 0),
  };
}

/**
 * The summary as text a person can read at a glance — the header is the ratio.
 *
 * Deliberately blunt about a fully stood-in run: "NO LIVE LINKS" on the first line, because
 * the thing being guarded against is somebody scanning the last line, seeing green, and
 * citing it.
 */
export function formatLiveSummary(summary: LiveSuiteSummary): string {
  const lines = [
    `KCS over live links — ${summary.verdict.toUpperCase().replace(/-/gu, ' ')}`,
    `${percent(summary.coverage)} of participant slots live ` +
      `(${summary.coverage.live} live, ${summary.coverage.standin} stand-in, ` +
      `${summary.coverage.total} total)`,
    `${summary.scenarios.length} scenarios, ${summary.scenarios.filter((entry) => entry.green).length} green, ` +
      `${summary.transportFailures.length} transport failures`,
    '',
  ];
  for (const entry of summary.scenarios) {
    lines.push(
      `${entry.green ? 'green' : 'RED  '}  ${entry.scenario} — ` +
        `${entry.coverage.live}/${entry.coverage.total} live (${entry.verdict})`,
    );
    if (entry.live.length > 0) lines.push(`        live:     ${entry.live.join(', ')}`);
    for (const standin of entry.standins) {
      lines.push(`        stand-in: ${standin.identity} ← ${standin.fixtures}`);
    }
  }
  return lines.join('\n');
}

/** `live/total` as a whole-number percentage, for a header a person reads. */
export function percent(coverage: LiveCoverage): string {
  return `${Math.round(coverage.ratio * 100)}%`;
}

/** Stand the named identities up from this scenario's own recordings, closing them all on any failure. */
async function standUp(
  scenario: ScenarioDocument,
  identities: readonly string[],
  cast: ReadonlyMap<string, LiveTransport | undefined>,
  fixtures: FixtureLoader | undefined,
): Promise<LivePeer[]> {
  const peers: LivePeer[] = [];
  try {
    for (const identity of identities) {
      const transport = cast.get(identity);
      peers.push(
        ...(await promoteStandins(scenario, [identity], {
          ...(transport === undefined ? {} : { transport }),
          ...(fixtures === undefined ? {} : { fixtures }),
        })),
      );
    }
  } catch (error) {
    await closePeers(peers);
    throw error;
  }
  return peers;
}

/** The cast as identity → transport; a bare list takes {@link startPeer}'s default. */
function castTransports(cast: LiveCast): Map<string, LiveTransport | undefined> {
  const transports = new Map<string, LiveTransport | undefined>();
  if (Array.isArray(cast)) {
    for (const identity of cast as readonly string[]) transports.set(identity, undefined);
    return transports;
  }
  for (const [identity, transport] of Object.entries(cast as Record<string, LiveTransport>)) {
    transports.set(identity, transport);
  }
  return transports;
}

function coverageOf(live: number, standin: number): LiveCoverage {
  const total = live + standin;
  return { live, standin, total, ratio: total === 0 ? 0 : live / total };
}

/**
 * Green plus coverage, in one word.
 *
 * `no-live-links` outranks green on purpose: a run that dialed nobody has not exercised a
 * transport, whatever its steps did.
 */
function verdictOf(green: boolean, coverage: LiveCoverage): LiveVerdict {
  if (!green) return 'red';
  if (coverage.live === 0) return 'no-live-links';
  return coverage.standin === 0 ? 'live-pass' : 'partial-live';
}

/** Each distinct identity, with how many scenarios it listened in and how many it was recorded in. */
function tally(scenarios: readonly LiveScenarioSummary[]): LiveIdentityTally[] {
  const tallies = new Map<string, LiveIdentityTally>();
  const of = (identity: string): LiveIdentityTally => {
    const found = tallies.get(identity) ?? { identity, live: 0, standin: 0 };
    tallies.set(identity, found);
    return found;
  };
  for (const scenario of scenarios) {
    for (const identity of scenario.live) of(identity).live += 1;
    for (const standin of scenario.standins) of(standin.identity).standin += 1;
  }
  return [...tallies.values()].sort((left, right) => left.identity.localeCompare(right.identity));
}
