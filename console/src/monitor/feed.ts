/**
 * The live feed — the observation log, read as fabric events.
 *
 * The monitor holds no store of its own. It subscribes as a consumer, the frames land in the
 * same {@link ObservationLog} a scenario run records into, and this module projects that log
 * into one row per *thing that happened on the fabric*: a claim asserted, an asset published,
 * an exchange reported. That projection is the whole of the difference between the timeline
 * (which shows traffic the console was part of) and the feed (which shows what crossed the
 * fabric), and it is a pure function of the log — nothing here dials, buffers or retains.
 *
 * Only `frame` entries become events. A request or a response is the console's own exchange
 * with a peer; a frame is something the peer chose to publish, which is the only kind of event
 * a passive observer is entitled to (ADR-0001 decision 7).
 */
import type { Plane } from '@agora/schemas';

import { worldOf, type Facts } from '../kcs/facts.ts';
import type { Observation } from '../kcs/log.ts';
import { capabilityLabel, summariseExchange, type ExchangeRecord } from '../kcs/exchange.ts';

/**
 * A feed row's plane. `control` is not a KCB `Plane` (§2.1 types ports by the three data
 * planes) — it is where an emitted exchange record belongs, and naming it keeps the filter
 * honest about which rows are telemetry.
 */
export type FeedPlane = Plane | 'control';

export interface FabricEvent {
  /** Stable within a log: the entry's seq, its kind, and its position within that entry. */
  id: string;
  /** The observation that carried it — the timeline row this event can be traced back to. */
  seq: number;
  /** Transaction time: when the console *saw* it (KCS §4.2), not when the peer minted it. */
  at: string;
  /** The peer whose stream delivered it. */
  participant: string;
  plane: FeedPlane;
  kind: 'claim' | 'asset' | 'exchange';
  world?: string | undefined;
  /** Every KINP id the event links to (KINP §5) — what makes a row navigable. */
  ids: string[];
  summary: string;
  /** The KCS §9 exchange-record fields, present only on control-plane exchange rows. */
  provider?: string | undefined;
  caller?: string | undefined;
  verb?: string | undefined;
  /** §9(e)'s provenance trust tier — never a price tier and never a ladder rung. */
  tier?: string | undefined;
  /** §9(b)'s `spend`, in the emitter's own unit. */
  cost?: number | undefined;
  /**
   * The unit `cost` is denominated in, as the emitter stated it (§9c).
   *
   * Carried rather than assumed: `budget_units` is a quantity in the *issuing host's*
   * governance, so a monitor that printed its own unit beside somebody else's number would
   * be doing the conversion §9(c) forbids. Absent means the emitter denominated nothing,
   * and that reads *unstated*.
   */
  costUnit?: string | undefined;
  /** One of §9(d)'s four tokens; an unrecognised one reads `unknown`. */
  status?: string | undefined;
  /** KCB §7.1's pair as `name@version`, or the bare name where none was stated. */
  capability?: string | undefined;
  /** What was read off the stream, as it was read: a claim, an asset or an exchange record. */
  record: ClaimRecord | AssetRecord | ExchangeRecord;
  /** True when it came from a stand-in fixture rather than a live producer (KCS delta N). */
  standin: boolean;
}

type ClaimRecord = Facts['claims'][number];
type AssetRecord = Facts['assets'][number];

/** Project a log into the feed, in the order the console observed it. */
export function eventsFrom(entries: readonly Observation[]): FabricEvent[] {
  const events: FabricEvent[] = [];
  for (const entry of entries) {
    if (entry.direction !== 'frame') continue;
    const standin = entry.detail.standin === true;
    let index = 0;
    const push = (event: Omit<FabricEvent, 'id' | 'seq' | 'at' | 'participant' | 'standin'>): void => {
      events.push({
        ...event,
        id: `${entry.seq}:${event.kind}:${index++}`,
        seq: entry.seq,
        at: entry.at,
        participant: entry.participant,
        standin,
      });
    };
    for (const claim of entry.facts?.claims ?? []) {
      push({
        plane: 'knowledge',
        kind: 'claim',
        record: claim,
        // A claim that stated no world is still scoped by the grammar of its subject's id
        // (KINP §5) — reading that is not a guess, it is where the id says it lives.
        world: claim.world ?? worldOf(claim.subject),
        ids: [claim.id, claim.subject, claim.object, claim.world].filter(isId),
        summary: `${claim.subject} ${claim.relation}${
          claim.object === undefined ? '' : ` ${claim.object}`
        }`,
      });
    }
    for (const asset of entry.facts?.assets ?? []) {
      push({
        plane: 'media',
        kind: 'asset',
        record: asset,
        // `null` is the envelope's positive "depicts no world" (KMI delta H) and must not
        // become a world; `undefined` is an envelope that said nothing.
        world: typeof asset.source_world === 'string' ? asset.source_world : undefined,
        ids: [asset.id, ...asset.attaches_to, ...asset.constituents].filter(isId),
        summary: `${asset.id}${asset.media_type === undefined ? '' : ` · ${asset.media_type}`}${
          asset.present ? '' : ' · referenced, bytes not yet propagated'
        }`,
      });
    }
    if (entry.exchange !== undefined) {
      const record = entry.exchange;
      const world = typeof record.world === 'string' ? record.world : undefined;
      push({
        plane: 'control',
        kind: 'exchange',
        record,
        world,
        ids: [record.callee, record.caller, world, ...record.refs].filter(isId),
        summary: summariseExchange(record),
        provider: record.callee,
        caller: record.caller,
        verb: record.verb,
        tier: record.tier,
        cost: record.spend?.budget_units,
        costUnit: record.spend?.unit,
        status: record.status,
        capability: capabilityLabel(record.capability),
      });
    }
  }
  return events;
}

/** An event, and how often the same record has been read off the same stream. */
export interface SeenEvent extends FabricEvent {
  times: number;
}

/**
 * The feed with each record in it once, newest first.
 *
 * A producer that serves a snapshot delivers the same records every time it is looked at. That
 * is one event published once, so it keeps the time it was first seen, and the count says it was
 * read again. Two calls that differ anywhere, in when they started or in their trace, stay two.
 */
export function onceEach(events: readonly FabricEvent[]): SeenEvent[] {
  const seen = new Map<string, SeenEvent>();
  for (const event of events) {
    const key = JSON.stringify([event.participant, event.kind, event.record]);
    const before = seen.get(key);
    if (before === undefined) seen.set(key, { ...event, times: 1 });
    else before.times += 1;
  }
  return [...seen.values()].reverse();
}

/** What an event is to somebody looking for trouble: its kind, with failed calls set apart. */
export type EventSort = FabricEvent['kind'] | 'failed';

/** A call that says nothing of how it ended has not said that it failed. */
export function sortOf(event: FabricEvent): EventSort {
  const failed = event.kind === 'exchange' && event.status !== undefined && event.status !== 'ok';
  return failed ? 'failed' : event.kind;
}

/** How many events of each kind were first seen in each equal slice between two times. */
export function activity(
  events: readonly FabricEvent[],
  from: number,
  to: number,
  slices: number,
): Record<EventSort, number>[] {
  const counts = Array.from({ length: slices }, () => ({
    failed: 0,
    exchange: 0,
    claim: 0,
    asset: 0,
  }));
  for (const event of events) {
    const at = Date.parse(event.at);
    if (!(at >= from && at <= to)) continue;
    const slice = counts[Math.min(slices - 1, Math.floor(((at - from) / (to - from)) * slices))];
    if (slice !== undefined) slice[sortOf(event)] += 1;
  }
  return counts;
}

/** Every axis the feed can be narrowed on. An absent clause does not narrow. */
export interface FeedFilter {
  world?: string | undefined;
  plane?: FeedPlane | undefined;
  participant?: string | undefined;
  /** ISO-8601, inclusive — compared against the transaction time the log stamped. */
  since?: string | undefined;
  until?: string | undefined;
}

/** The rows a filter admits. Every stated clause must hold. */
export function filterFeed<E extends FabricEvent>(
  events: readonly E[],
  filter: FeedFilter = {},
): E[] {
  return events.filter((event) => {
    if (filter.world !== undefined && event.world !== filter.world) return false;
    if (filter.plane !== undefined && event.plane !== filter.plane) return false;
    if (filter.participant !== undefined && event.participant !== filter.participant) return false;
    if (filter.since !== undefined && event.at < filter.since) return false;
    if (filter.until !== undefined && event.at > filter.until) return false;
    return true;
  });
}

/** The values actually present in a feed — what the UI offers to filter by. */
export interface FeedFacets {
  worlds: string[];
  planes: FeedPlane[];
  participants: string[];
}

export function feedFacets(events: readonly FabricEvent[]): FeedFacets {
  const worlds = new Set<string>();
  const planes = new Set<FeedPlane>();
  const participants = new Set<string>();
  for (const event of events) {
    if (event.world !== undefined) worlds.add(event.world);
    planes.add(event.plane);
    participants.add(event.participant);
  }
  return { worlds: [...worlds], planes: [...planes], participants: [...participants] };
}

function isId(value: string | undefined): value is string {
  return value !== undefined;
}
