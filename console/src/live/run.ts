/**
 * Running an encoded KCS scenario over **live links**.
 *
 * `kcs/scenarios/replay.ts` is the deterministic half: bundled fixtures, a fixed clock, and a
 * `fetch` that throws if anything so much as tries to dial. It proves the encoding is
 * well-formed. It cannot prove the fabric holds, because in a replay no connection is ever
 * opened — so a suite that only replays is a suite that has never been run.
 *
 * This is the other half. The **same** documents, unedited, against participants that are
 * really listening: discovery is a real crawl of a real `/.well-known/kcb-manifest.json`
 * (KCB §3), the dial is whatever wire that manifest advertises (`kcs/wire.ts` picks it, not
 * this module), and every leg crosses a socket. Participants that have not been stood up are
 * still driven from their delta-N stand-in recordings, and the result says which was which,
 * per scenario.
 *
 * ## The one outcome this module exists to prevent
 *
 * A live run that quietly falls back to a fixture is worse than no live run at all: it makes
 * an **unrun suite look green**. So the fallback is closed from both ends.
 *
 * 1. **Before the run**, each peer is crawled. A crawl that fails — nothing listening, a bad
 *    manifest, a manifest claiming to be somebody else — throws
 *    {@link UnreachableParticipantError}, which names the participant and the address it was
 *    dialed at. There is no degraded path to take.
 * 2. **During the run**, the fixture loader refuses the stand-in of every participant that was
 *    declared live ({@link guardedFixtures}). Even if discovery somehow half-succeeded, the
 *    recording is not reachable from this run.
 * 3. **After the run**, the report's own `participants` are re-checked: a peer that came back
 *    `stubbed` or undiscovered is the same failure, raised the same way.
 *
 * Everything else about the run is the ordinary runner — the console is a participant and an
 * observer, never a hub (ADR-0001 decision 7), and it dials on nobody's behalf but its own.
 */
import { createRegistry, manifestUrl, registerFromWellKnown } from '@agora/registry';
import { transportOf, type Transport } from '@agora/sdk';
import type { Json, ScenarioDocument, Step } from '@agora/schemas';
import type { Resolver } from '@agora/resolver';

import { bundledStandins } from '../fixtures/standins.ts';
import { platformFetch, type HttpFetch } from '../kcs/http.ts';
import type { ConformanceReport } from '../kcs/outcome.ts';
import { runScenario } from '../kcs/runner.ts';
import { parseFixture, type FixtureLoader } from '../kcs/standin.ts';
import { startPeer, type LivePeer, type LiveTransport } from './peer.ts';

/** How a participant was reached in a live run. */
export type ParticipantMode = 'live' | 'standin';

/**
 * Thrown when a participant a run declared **live** could not be reached — or when a
 * participant was reached neither live nor by a recording, and so cannot be labelled at all.
 *
 * Loud and by name, because the alternative is the failure mode this whole path exists to
 * close: a run that shrugs, replays the recording, and reports green.
 */
export class UnreachableParticipantError extends Error {
  readonly identity: string;
  readonly address: string;
  readonly reason: string;

  constructor(identity: string, address: string, reason: string) {
    super(
      `${identity} could not be reached at ${address}: ${reason}. ` +
        'A live run does not fall back to its stand-in fixture — that would make an unrun ' +
        'suite look green.',
    );
    this.name = 'UnreachableParticipantError';
    this.identity = identity;
    this.address = address;
    this.reason = reason;
  }
}

/** One participant, as a live run reached it. */
export interface LiveParticipantRecord {
  identity: string;
  mode: ParticipantMode;
  /** The address actually dialed. Absent for a stand-in — nothing was dialed. */
  endpoint?: string | undefined;
  /** The protocol that address is dialed over, as the SDK projects it from the manifest. */
  transport?: Transport | undefined;
  /** The recording driving it, when it is standing in (delta N). */
  fixtures?: string | undefined;
  /** How long the pre-flight manifest crawl of this peer took, in ms. Live only. */
  dialMs?: number | undefined;
  /** Observations recorded against this peer during the run — how much traffic it carried. */
  exchanges: number;
  /** How the report described the connection. */
  note?: string | undefined;
}

/** What one scenario did over live links. */
export interface LiveScenarioResult {
  scenario: string;
  title: string;
  /** Every step and every assertion held (`kcs/outcome.ts`). */
  green: boolean;
  /** How long the whole run took, in ms — real elapsed time, not an injected counter. */
  durationMs: number;
  participants: LiveParticipantRecord[];
  /**
   * Steps against a **live** participant that did not pass.
   *
   * A step declaring `expect: reject` that was duly refused *passes*, so this counts only
   * exchanges that went wrong on the way — an unreachable address, a protocol the peer would
   * not speak, a liveness bound that blew. Zero is the bar a live run is held to; a refusal
   * the document asked for is not a transport failure and must never be counted as one.
   */
  transportFailures: string[];
  /** The full conformance report, for a reader who wants the log slice behind a verdict. */
  report: ConformanceReport;
}

export interface LiveRunOptions {
  scenario: ScenarioDocument;
  /** The participants that are really listening. Everyone else stays a stand-in. */
  peers: readonly LivePeer[];
  /** Where a *stand-in* participant's recording is loaded from. Defaults to the bundled set. */
  fixtures?: FixtureLoader | undefined;
  /** Defaults to the platform fetch — a live run dials for real. */
  fetch?: HttpFetch | undefined;
  resolver?: Resolver | undefined;
}

/**
 * Run one encoded scenario with the given participants live and the rest stood in for.
 *
 * The scenario document is not read for anything but its participant list and its steps: no
 * flag, no live-only variant, no branch. Promoting a participant is a change to what is
 * *running*, never to what is *encoded*.
 */
export async function runLiveScenario(options: LiveRunOptions): Promise<LiveScenarioResult> {
  const { scenario, peers } = options;
  const fetch = options.fetch ?? platformFetch();
  const declared = new Set(scenario.participants.map((participant) => participant.identity));
  for (const peer of peers) {
    if (!declared.has(peer.identity)) {
      throw new Error(`${scenario.id} declares no participant ${peer.identity} to bring live`);
    }
  }

  const registry = createRegistry();
  const dialled = new Map<string, { endpoint: string; transport?: Transport | undefined; dialMs: number }>();
  for (const peer of peers) {
    const startedAt = performance.now();
    const address = manifestUrl(peer.url);
    let identity: string;
    try {
      // A real crawl of a real well-known manifest: the same discovery any stranger runs
      // (KCB §3), over the same transport, with no shortcut past it.
      identity = (await registerFromWellKnown(registry, peer.url, { fetch })).identity;
    } catch (error) {
      throw new UnreachableParticipantError(peer.identity, address, message(error));
    }
    if (identity !== peer.identity) {
      registry.remove(identity);
      throw new UnreachableParticipantError(
        peer.identity,
        address,
        `the manifest served there is ${identity}`,
      );
    }
    const registration = registry.get(identity);
    const endpoint = registration === undefined ? peer.url : addressOf(registration.address.endpoints);
    dialled.set(peer.identity, {
      endpoint,
      transport: registration === undefined ? undefined : transportOf(registration.address),
      dialMs: performance.now() - startedAt,
    });
  }

  const live = new Set(peers.map((peer) => peer.identity));
  const report = await runScenario(scenario, {
    registry,
    fetch,
    fixtures: guardedFixtures(scenario, live, options.fixtures ?? bundledFixtureLoader()),
    ...(options.resolver === undefined ? {} : { resolver: options.resolver }),
  });

  const participants = report.participants.map((outcome): LiveParticipantRecord => {
    const dial = dialled.get(outcome.identity);
    if (!outcome.stubbed && !outcome.discovered) {
      // Reached neither way: no registration to dial and no recording to read. Counting it
      // as live would inflate the ratio with a slot nothing ever happened on.
      throw new UnreachableParticipantError(
        outcome.identity,
        dial?.endpoint ?? 'no address',
        outcome.note ?? 'it is neither in the registry nor standing in',
      );
    }
    const mode: ParticipantMode = outcome.stubbed ? 'standin' : 'live';
    if (live.has(outcome.identity) && mode !== 'live') {
      throw new UnreachableParticipantError(
        outcome.identity,
        dial?.endpoint ?? 'no address',
        outcome.note ?? 'the run did not reach it',
      );
    }
    return {
      identity: outcome.identity,
      mode,
      endpoint: mode === 'live' ? (dial?.endpoint ?? outcome.endpoint) : undefined,
      transport: mode === 'live' ? dial?.transport : undefined,
      fixtures: mode === 'standin' ? standinOf(scenario, outcome.identity) : undefined,
      dialMs: dial?.dialMs,
      exchanges: report.observations.filter((entry) => entry.participant === outcome.identity).length,
      note: outcome.note,
    };
  });

  return {
    scenario: report.scenario,
    title: report.title,
    green: report.green,
    durationMs: report.durationMs,
    participants,
    transportFailures: transportFailuresIn(scenario, report, live),
    report,
  };
}

/**
 * Stand up the named participants from the scenario's **own** stand-in recordings.
 *
 * This is the promotion path, and its shape is the point: what a peer serves when it goes
 * live is what its recording already said it answers. No scenario is edited, no second
 * fixture format exists, and the caller names identities rather than supplying behaviour.
 */
export async function promoteStandins(
  scenario: ScenarioDocument,
  identities: readonly string[],
  options: { transport?: LiveTransport; fixtures?: FixtureLoader } = {},
): Promise<LivePeer[]> {
  const load = options.fixtures ?? bundledFixtureLoader();
  const started: LivePeer[] = [];
  try {
    for (const identity of identities) {
      const path = standinOf(scenario, identity);
      if (path === undefined) {
        throw new Error(
          `${scenario.id} declares no stand-in for ${identity} — there is no recording to serve`,
        );
      }
      started.push(
        await startPeer({
          identity,
          fixture: parseFixture(await load(path), path),
          ...(options.transport === undefined ? {} : { transport: options.transport }),
        }),
      );
    }
  } catch (error) {
    await closePeers(started);
    throw error;
  }
  return started;
}

/** Take a cast down. Every peer is closed even if one of them refuses to. */
export async function closePeers(peers: readonly LivePeer[]): Promise<void> {
  await Promise.allSettled(peers.map((peer) => peer.close()));
}

/**
 * The fixture loader a live run is allowed: the ordinary one, minus the recordings of every
 * participant that is supposed to be listening.
 *
 * Belt to the pre-flight crawl's braces. The crawl already fails loudly on an unreachable
 * peer, but that check runs once, before the run; this one holds for the whole of it. If any
 * path ever led back to a live participant's recording, this is where it stops — with the
 * participant named, rather than with a green report nobody can distinguish from a real one.
 */
export function guardedFixtures(
  scenario: ScenarioDocument,
  live: ReadonlySet<string>,
  base: FixtureLoader,
): FixtureLoader {
  const forbidden = new Map<string, string>();
  for (const participant of scenario.participants) {
    if (!live.has(participant.identity)) continue;
    if (participant.standin !== undefined) {
      forbidden.set(participant.standin.fixtures, participant.identity);
    }
  }
  return async (path: string): Promise<Json> => {
    const identity = forbidden.get(path);
    if (identity !== undefined) {
      throw new Error(
        `refusing to load ${path}: ${identity} is live in this run, and degrading to its ` +
          'stand-in would report an unrun exchange as a passing one',
      );
    }
    return await base(path);
  };
}

/** The recording a scenario declares for one participant, if it declares one. */
export function standinOf(scenario: ScenarioDocument, identity: string): string | undefined {
  return scenario.participants.find((participant) => participant.identity === identity)?.standin
    ?.fixtures;
}

/**
 * Steps against a live participant that did not pass — the transport-level failure count.
 *
 * Read off the *document* rather than off the report, because only the document says which
 * participant a step addressed. `assert` and `resolve` steps name none: an assertion that did
 * not hold is a finding about the fabric, not about the wire, and counting it here would let
 * a transport bar be met (or missed) for the wrong reason.
 */
function transportFailuresIn(
  scenario: ScenarioDocument,
  report: ConformanceReport,
  live: ReadonlySet<string>,
): string[] {
  const addressed = new Map<string, string>();
  for (const step of allSteps(scenario)) {
    const participant = participantOf(step);
    if (participant !== undefined) addressed.set(step.id, participant);
  }
  const failures: string[] = [];
  for (const step of report.steps) {
    const participant = addressed.get(step.id);
    if (participant === undefined || !live.has(participant)) continue;
    if (step.status === 'passed') continue;
    failures.push(`${step.id} → ${participant}: ${step.status} — ${step.error ?? 'no reason given'}`);
  }
  return failures;
}

function allSteps(scenario: ScenarioDocument): Step[] {
  return [...(scenario.setup ?? []), ...scenario.steps, ...(scenario.teardown ?? [])];
}

/** The participant a step addresses — `assert` and `resolve` address none. */
function participantOf(step: Step): string | undefined {
  return 'participant' in step ? step.participant : undefined;
}

/** The first published address, so a record says where the run actually went. */
function addressOf(endpoints: Record<string, string | undefined>): string {
  for (const name of ['mcp', 'a2a', 'openai']) {
    const endpoint = endpoints[name];
    if (typeof endpoint === 'string' && endpoint !== '') return endpoint;
  }
  return Object.values(endpoints).find((endpoint) => endpoint !== undefined) ?? 'no address';
}

/** The bundled recordings, as a loader — the same set the replay path reads. */
function bundledFixtureLoader(): FixtureLoader {
  const bundled = bundledStandins();
  return async (path: string): Promise<Json> => {
    const document = bundled[path];
    if (document === undefined) throw new Error(`no bundled fixture at ${path}`);
    return await Promise.resolve(document);
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
