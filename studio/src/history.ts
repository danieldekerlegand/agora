/**
 * The connection log — how long each connection has held its status, and what it said when it
 * stopped working.
 *
 * A reading from `connection.ts` is a single moment: the far end answered, or it did not,
 * just now. What a person watching a fabric actually needs is the two things a moment cannot
 * carry — *how long* it has been that way, and *what the last failures said* — so this module
 * folds a sequence of passes into exactly those, and nothing else.
 *
 * It is a pure fold, deliberately: `trackConnections(previous, monitored)` is a function of
 * the last records and the newest pass, with the clock injected. No timer lives here, nothing
 * subscribes, and there is no background loop to leak — the host decides when a pass happens
 * (`useConnections`), the same way it owns the probe and the discovery surface.
 *
 * Three rules keep the log honest, and they are the whole file:
 *
 * 1. **Uptime is measured, never assumed.** A connection's clock starts at the first reading
 *    that saw its current status and resets the moment that status changes. A status nobody
 *    observed (`unknown`) accrues no uptime at all — a monitor that counted unwatched minutes
 *    as green would be inventing the very fact it exists to report.
 * 2. **A connection that leaves the graph takes its history with it.** Records are keyed off
 *    the edges of the pass that just landed, so a link that is no longer on the fabric has no
 *    row, exactly as `discoverTopology` keeps no departed node. There is nothing to reap.
 * 3. **An address that went away is an outage.** A far end that was dialed on an earlier pass and
 *    publishes no address on this one has been observed, and what was observed is bad news. Only
 *    the log can tell it from a peer that never published one, so the log is where it is ruled.
 */
import type { DirectLink, MonitoredEdge, MonitoredTopology } from './connection.ts';
import { statedName, type TopologyEdge } from './topology.ts';

/** What one failure said, and how many readings in a row have said it. */
export interface ConnectionError {
  /** The far end's own words, or what stopped the dial. Never Studio's paraphrase. */
  detail: string;
  /** The status the reading carried: it answered unhappily, or it did not answer. */
  status: 'degraded' | 'down';
  /** When it was last seen (epoch ms), on the clock the reading was taken against. */
  at?: number;
  /** How many consecutive readings said this same thing — one row, not a hundred. */
  count: number;
}

/** One connection, its latest reading, how long that reading has held, and its recent failures. */
export interface ConnectionRecord extends MonitoredEdge {
  /** Identifies this connection across passes — the same key the graph draws rows by. */
  key: string;
  /** When the current status was first observed (epoch ms). */
  since: number;
  /** How long the current status has held, in ms. Uptime while the status is `up`. */
  heldMs?: number;
  /** The most recent failures, newest first. Bounded, and empty when there were none. */
  errors: readonly ConnectionError[];
  /** Where the far end was last dialed — on this pass, or on an earlier one if not on this. */
  link?: DirectLink;
}

/** How a pass is folded into the log. */
export interface TrackOptions {
  /** The clock, for readings that carried no timestamp. Injected so a gate can pin it. */
  now?: () => number;
  /** How many recent failures to keep per connection. Older ones fall off the end. */
  keep?: number;
}

/** How many failures a connection remembers. Enough to see a pattern, not a log file. */
const RECENT = 5;

/** What a failure is called when the reading carried no words of the far end's own. */
const SILENT_FAILURE = 'no answer';
const UNSTATED_FAILURE = 'answered with an error';
const WITHDRAWN = 'the far end no longer publishes the address it was dialed at';

/**
 * What identifies a connection across passes: the name it was first stated under
 * ({@link TopologyEdge.statedAs}), which no change of address or merge of identity can move.
 */
export function connectionKey(
  edge: Pick<TopologyEdge, 'from' | 'to' | 'transport' | 'capability' | 'statedAs'>,
): string {
  return edge.statedAs?.[0] ?? statedName(edge);
}

/**
 * Fold the newest monitoring pass into the running log.
 *
 * Every connection on the new pass gets a record; connections that were on the previous one
 * carry their clock and their failures forward. A status that is unchanged keeps its `since`,
 * so uptime accumulates across passes; a status that moved starts a new clock, because that is
 * precisely the moment being timed. {@link MonitoredEdge.link} is carried forward too: it is how
 * the next pass knows this far end has been dialed before.
 */
export function trackConnections(
  previous: readonly ConnectionRecord[] | null | undefined,
  monitored: MonitoredTopology,
  options: TrackOptions = {},
): ConnectionRecord[] {
  const now = options.now ?? (() => Date.now());
  const keep = options.keep ?? RECENT;
  // Under every name it was stated by: two links drawn as one edge may come apart again.
  const before = new Map<string, ConnectionRecord>();
  for (const record of previous ?? []) {
    for (const name of record.statedAs ?? [record.key]) before.set(name, record);
  }
  // A link restated under its far end's new name still joins the same two participants.
  const restated = new Set(monitored.edges.flatMap((edge) => edge.statedAs ?? []));
  const unclaimed = (previous ?? []).filter(
    (record) => !(record.statedAs ?? [record.key]).some((name) => restated.has(name)),
  );

  return monitored.edges.map((reading) => {
    const key = connectionKey(reading);
    const priors = (reading.statedAs ?? [key]).flatMap((name) => before.get(name) ?? []);
    // Two rows that became one keep the history of the one somebody was watching.
    const prior =
      priors.find((record) => record.link) ??
      priors[0] ??
      unclaimed.find((record) => joinsTheSame(record, reading));
    const edge = withdrawn(reading, prior, monitored);
    const at = edge.health.at ?? now();
    const unchanged = prior !== undefined && prior.health.status === edge.health.status;
    const held = unchanged ? prior.since : at;

    const record: ConnectionRecord = {
      ...edge,
      key,
      since: held,
      errors: foldError(prior?.errors ?? [], edge, at, keep),
    };
    // An unobserved connection has nothing to time: no reading ever placed it in this state.
    if (edge.health.unwatched === undefined) record.heldMs = Math.max(0, at - held);
    const link = edge.link ?? prior?.link;
    if (link) record.link = link;
    return record;
  });
}

/** Whether two edges are one connection by what they resolve to, whatever they were called. */
function joinsTheSame(a: TopologyEdge, b: TopologyEdge): boolean {
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.capability === b.capability &&
    a.transport === b.transport
  );
}

/**
 * The edge as the log reads it: a far end that was dialed before and has no address now is `down`.
 * With nothing left to name its transport, the row keeps the one it last had.
 *
 * Not when whoever was dialed is still there at the same address. Then the peer did not go away;
 * what went is the resolver's word that this name means that peer, which is no news about it.
 */
function withdrawn(
  edge: MonitoredEdge,
  prior: ConnectionRecord | undefined,
  { nodes }: MonitoredTopology,
): MonitoredEdge {
  if (edge.link || !prior) return edge;
  const transport = edge.transport ?? prior.transport;
  const named: MonitoredEdge = transport === undefined ? edge : { ...edge, transport };
  if (edge.health.unwatched !== 'no-address' || !prior.link) return named;
  const { identity, endpoint } = prior.link;
  const dialed = nodes.find((node) => node.identity === identity);
  const published = dialed ? [dialed.address, ...(dialed.alsoAt ?? [])] : [];
  if (published.some(({ endpoints }) => Object.values(endpoints).includes(endpoint))) return named;
  return { ...named, health: { status: 'down', detail: WITHDRAWN } };
}

/** A connection's uptime — how long its far end has been up, and `undefined` when it is not up. */
export function uptimeOf(record: ConnectionRecord): number | undefined {
  return record.health.status === 'up' ? record.heldMs : undefined;
}

/**
 * The failures a connection remembers after this reading.
 *
 * A healthy or unobserved reading adds nothing and erases nothing: what a connection said when
 * it last broke is the most useful thing on the panel for the minute after it recovers. A
 * repeat of the failure already at the head collapses into it — a peer that has been refusing
 * for an hour is one fact with a count, not sixty identical rows.
 */
function foldError(
  previous: readonly ConnectionError[],
  edge: MonitoredEdge,
  at: number,
  keep: number,
): readonly ConnectionError[] {
  const status = edge.health.status;
  if (status !== 'degraded' && status !== 'down') return previous;

  const detail =
    edge.health.detail ?? (status === 'down' ? SILENT_FAILURE : UNSTATED_FAILURE);
  const [head, ...rest] = previous;
  if (head && head.status === status && head.detail === detail) {
    return [{ ...head, at, count: head.count + 1 }, ...rest];
  }
  return [{ detail, status, at, count: 1 }, ...previous].slice(0, keep);
}
