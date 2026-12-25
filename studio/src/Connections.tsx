/**
 * The connection panel — what each link in the user's setup is doing, and for how long.
 *
 * The graph says which connections exist; this says whether their far ends answer. Every row is a
 * {@link ConnectionRecord}: a status somebody actually observed over the real direct link
 * (`connection.ts`), how long it has held that status, and — when it is unhappy — the far
 * end's own words for why, most recent first. Nothing on the row is computed here.
 *
 * It is text and only text, for the same reason the graph is (ADR-0001 decisions 3 and 7):
 * there is no retry button, no "reconnect", no verb at all. Studio watches these connections;
 * it is not on them, and a panel that could restart somebody else's link would be the first
 * step to becoming the hub this tree exists not to be.
 *
 * Nothing here fabricates a reading. A connection nobody probed says so; a fabric with no
 * connections at all draws an empty panel rather than a reassuring one, the same way an
 * unconfigured Studio draws an empty stage.
 */
import type { EdgeAnalytics } from './analytics.ts';
import { useState } from 'react';

import type { ConnectionStatus } from './connection.ts';
import { elapsed, STATUS_WORDS, took } from './format.ts';
import { uptimeOf, type ConnectionError, type ConnectionRecord } from './history.ts';
import { Identity, Name } from './Identity.tsx';
import { StatusIcon } from './StatusIcon.tsx';
import { MonitorHelp } from './TopologyGraph.tsx';

export interface ConnectionsProps {
  /** The connections to report on — the last monitoring pass, folded (`trackConnections`). */
  connections: readonly ConnectionRecord[];
  /** What crossed each connection, where the host supplied telemetry. */
  traffic?: readonly EdgeAnalytics[];
  /** What to call a participant. Its identity, unless the host knows better. */
  name?: (identity: string) => string;
}

/** Past this many, the table can be narrowed. */
const MANY = 8;
const STATUSES = ['down', 'degraded', 'up', 'unknown', 'unwatchable'] as const;
/** What is listed first. The rest keep the order they were described in. */
const URGENT = ['down', 'degraded', null] as const;

export function Connections({
  connections,
  traffic = [],
  name = (identity) => identity,
}: ConnectionsProps) {
  const busiest = Math.max(1, ...traffic.map((each) => each.traffic.count));
  // Bars that are all the same length compare nothing.
  const uneven = traffic.some((each) => each.traffic.count !== busiest);
  const [only, setOnly] = useState<ConnectionStatus | null>(null);
  const [typed, setTyped] = useState('');
  const count = (status: ConnectionStatus) =>
    connections.filter(({ health }) => health.status === status).length;
  const wanted = typed.trim().toLowerCase();
  const matches = ({ from, to, health }: ConnectionRecord) =>
    (only === null || count(only) === 0 || health.status === only) &&
    [from, to, name(from), name(to)].some((text) => text.toLowerCase().includes(wanted));
  const shown = URGENT.flatMap((urgent) =>
    connections.filter((each) => (URGENT.find((s) => s === each.health.status) ?? null) === urgent),
  ).filter(matches);
  const unwatched =
    connections.length > 0 && connections.every(({ health }) => health.unwatched === 'not-probed');

  return (
    <section className="studio-panel studio-health" id="studio-connections">
      <div className="studio-panel-head">
        <h2 id="studio-connection-health">Connections</h2>
        {connections.length > 0 ? (
          <p className="studio-note">
            {unwatched
              ? ['Nothing is checking these yet: ', <MonitorHelp key="help" />, '.']
              : 'Status is what the called side answered. It does not say whether the calling side is running.'}
          </p>
        ) : null}
      </div>
      {connections.length > MANY ? (
        <div className="studio-filters">
          <button type="button" aria-pressed={only === null} onClick={() => setOnly(null)}>
            All {connections.length}
          </button>
          {STATUSES.filter((status) => count(status) > 0).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={only === status}
              onClick={() => setOnly(only === status ? null : status)}
            >
              <StatusIcon status={status} /> <span>{STATUS_WORDS[status]}</span> {count(status)}
            </button>
          ))}
          <input
            type="search"
            aria-label="find a participant"
            placeholder="Find a participant"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      ) : null}
      {connections.length === 0 ? (
        <p className="studio-none">no connections to watch</p>
      ) : (
        <div className={uneven ? 'studio-table' : 'studio-table studio-table-even'} role="group" aria-label="connections table" tabIndex={0}>
          <div className="studio-row studio-columns" aria-hidden="true">
            <span>Status</span>
            <span>From</span>
            <span>To</span>
            <span>Protocol</span>
            <span>Messages</span>
            <span>Usual response</span>
          </div>
          <ul aria-label="connection health">
            {shown.map((connection) => (
              <li
                key={connection.key}
                className={`studio-connection studio-connection-${connection.health.status}`}
              >
                <ConnectionRow
                  connection={connection}
                  name={name}
                  busiest={uneven ? busiest : undefined}
                  traffic={traffic.find(
                    ({ edge }) => edge.from === connection.from && edge.to === connection.to,
                  )}
                />
              </li>
            ))}
          </ul>
          {shown.length === 0 ? (
            <p className="studio-none">No connection matches what you are looking for.</p>
          ) : null}
        </div>
      )}
    </section>
  );
}

/**
 * One connection: who dials whom over what, how it is doing, and how long it has been doing it.
 *
 * `up` shows uptime, because that is the question a healthy link raises. Anything else shows
 * how long it has been that way and what it said, because that is the question an unhealthy
 * one raises. `unknown` shows neither and says why it has nothing to show — the reading is
 * "nobody looked", and dressing it as either health or failure would be a lie in one direction.
 *
 * The status is the far end's, because that is who was dialed: a green row whose
 * caller was never started says something true about the callee and nothing about the link.
 * When the address dialed was not the connection's own transport, the row says which it was. A row
 * marked unwatchable makes no claim about the far end at all, so it does not name it.
 */
function ConnectionRow({
  connection,
  name,
  busiest,
  traffic,
}: {
  connection: ConnectionRecord;
  name: (identity: string) => string;
  /** The most messages on any connection, where they differ. */
  busiest: number | undefined;
  traffic: EdgeAnalytics | undefined;
}) {
  const { health, errors } = connection;
  const uptime = uptimeOf(connection);
  const dialed = health.unwatched === undefined ? connection.link?.transport : undefined;
  const probed = dialed === connection.transport ? undefined : dialed;
  const hosted = connection.link !== undefined && connection.link.transport === undefined;
  // One reading has held for no time yet, and "for 0ms" would read as a measurement.
  const held = connection.heldMs || undefined;

  return (
    <>
      <div className="studio-row">
        <span className="studio-end">
          <End identity={connection.from} name={name} />
        </span>
        <span className="studio-hidden"> → </span>
        <span className="studio-end">
          <End identity={connection.to} name={name} />
        </span>
        <span className="transport"> {connection.transport ?? <Blank says="transport not stated" />}</span>
        <span className="studio-status">
          <StatusIcon status={health.status} />
          <span>
            {health.unwatched !== 'by-design' ? (
              <span className="studio-hidden"> far end</span>
            ) : null}
            <span className="status"> {STATUS_WORDS[health.status]}</span>
            <span className="studio-status-more">
              {held !== undefined ? (
                <span className={uptime !== undefined ? 'uptime' : 'held'}> for {elapsed(held)}</span>
              ) : health.status === 'up' && errors.length > 0 ? (
                <span> just came back</span>
              ) : null}
              {probed !== undefined ? (
                <span title={`Asked at its ${probed} address`}>
                  {held === undefined ? '' : ','} via {probed}
                </span>
              ) : null}
              {hosted && health.unwatched === undefined ? (
                <span title="Asked at the capability’s own address">
                  {held === undefined ? '' : ','} via the capability
                </span>
              ) : null}
              {health.unwatched !== undefined && health.unwatched !== 'not-probed' && health.detail ? <span> {health.detail}</span> : null}
            </span>
          </span>
        </span>
        <span className="studio-usage">
          {traffic ? (
            <>
              <span className="studio-number"> {traffic.traffic.count}</span>
              <span className="studio-hidden"> messages</span>
              {busiest ? <Bar share={traffic.traffic.count / busiest} /> : null}
            </>
          ) : (
            <Blank says="no messages seen" />
          )}
        </span>
        <span className="studio-number">
          {traffic?.latency ? (
            <>
              {' '}
              {took(traffic.latency.p50Ms)}
              <span className="studio-second"> slowest {took(traffic.latency.maxMs)}</span>
            </>
          ) : (
            <Blank says="no timings" />
          )}
        </span>
      </div>
      {errors.length > 0 ? (
        <ul className="studio-errors" aria-label="recent failures">
          {errors.map((error, index) => (
            <li key={index}>
              <ErrorRow error={error} now={health.status} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** One end of a connection: its name, and its identity under that where the two differ. */
function End({ identity, name }: { identity: string; name: (identity: string) => string }) {
  const called = name(identity);
  if (called === identity) return <Identity>{identity}</Identity>;
  return (
    <>
      <Name>{called}</Name>{' '}
      <Identity>{identity}</Identity>
    </>
  );
}

/** Nothing to show, said in words to anyone who cannot see that the cell is empty. */
function Blank({ says }: { says: string }) {
  return (
    <span className="studio-blank">
      <span aria-hidden="true">–</span>
      <span className="studio-hidden"> {says}</span>
    </span>
  );
}

/** A share of the largest value beside it. The number is always written next to it. */
export function Bar({ share }: { share: number }) {
  return (
    <span className="studio-bar" aria-hidden="true">
      <span style={{ width: `${Math.max(2, share * 100)}%` }} />
    </span>
  );
}

/** One failure, in the far end's words — with how many readings in a row have said it. */
function ErrorRow({ error, now }: { error: ConnectionError; now: ConnectionStatus }) {
  return (
    <>
      {/* The row already says how it is now. */}
      <span className={error.status === now ? 'studio-hidden' : undefined}>
        {error.status === now ? '' : 'Earlier, '}
        {error.status}:
      </span>{' '}
      <span className="error-detail">{error.detail}</span>
      {error.count > 1 ? (
        <span className="error-count"> ({error.count} checks in a row)</span>
      ) : null}
    </>
  );
}
