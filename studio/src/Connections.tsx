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
import { counted, elapsed, took } from './format.ts';
import { uptimeOf, type ConnectionError, type ConnectionRecord } from './history.ts';
import { StatusIcon } from './StatusIcon.tsx';

export interface ConnectionsProps {
  /** The connections to report on — the last monitoring pass, folded (`trackConnections`). */
  connections: readonly ConnectionRecord[];
  /** What crossed each connection, where the host supplied telemetry. */
  traffic?: readonly EdgeAnalytics[];
  /** What to call a participant. Its identity, unless the host knows better. */
  name?: (identity: string) => string;
}

export function Connections({
  connections,
  traffic = [],
  name = (identity) => identity,
}: ConnectionsProps) {
  const busiest = Math.max(1, ...traffic.map((each) => each.traffic.count));
  return (
    <section className="studio-panel studio-health" id="studio-connections">
      <div className="studio-panel-head">
        <h2 id="studio-connection-health">Connections</h2>
        {connections.length > 0 ? (
          <p className="studio-note">
            Status is what the called side answered. It does not say whether the near end is running.
          </p>
        ) : null}
      </div>
      {connections.length === 0 ? (
        <p className="studio-none">no connections to watch</p>
      ) : (
        <div className="studio-table" role="group" aria-label="connections table" tabIndex={0}>
          <div className="studio-row studio-columns" aria-hidden="true">
            <span>Status</span>
            <span>From</span>
            <span>To</span>
            <span>Over</span>
            <span>Messages</span>
            <span>Usual response</span>
          </div>
          <ul aria-label="connection health">
            {connections.map((connection) => (
              <li
                key={connection.key}
                className={`studio-connection studio-connection-${connection.health.status}`}
              >
                <ConnectionRow
                  connection={connection}
                  name={name}
                  busiest={busiest}
                  traffic={traffic.find(
                    ({ edge }) => edge.from === connection.from && edge.to === connection.to,
                  )}
                />
              </li>
            ))}
          </ul>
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
  busiest: number;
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
            <span className="status"> {health.status}</span>
            <span className="studio-status-more">
              {probed !== undefined ? <span> at its {probed} address</span> : null}
              {hosted && health.unwatched === undefined ? (
                <span> at the capability’s own address</span>
              ) : null}
              {held !== undefined ? (
                <span className={uptime !== undefined ? 'uptime' : 'held'}> for {elapsed(held)}</span>
              ) : null}
              {health.unwatched !== undefined && health.detail ? <span> {health.detail}</span> : null}
            </span>
          </span>
        </span>
        <span className="studio-usage">
          {traffic ? (
            <>
              <span className="studio-number"> {traffic.traffic.count}</span>
              <span className="studio-hidden"> messages</span>
              <Bar share={traffic.traffic.count / busiest} />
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
              <ErrorRow error={error} />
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
  if (called === identity) return <span className="identity">{identity}</span>;
  return (
    <>
      <span className="label">{called}</span> <span className="identity">{identity}</span>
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
function ErrorRow({ error }: { error: ConnectionError }) {
  return (
    <>
      <span className="error-status">{error.status}:</span>{' '}
      <span className="error-detail">{error.detail}</span>
      {error.count > 1 ? (
        <span className="error-count" title={`${counted(error.count, 'reading')} said so`}>
          {' '}
          ×{error.count}
        </span>
      ) : null}
    </>
  );
}
