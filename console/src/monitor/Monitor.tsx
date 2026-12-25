/**
 * The live fabric monitor's panel.
 *
 * A feed of what crossed the fabric, filterable by world, plane, participant and time, with
 * every row naming the KINP ids it touched. It renders what {@link FabricMonitor} observed and
 * owns no transport of its own — the same arrangement the explorer has with the runner.
 *
 * Two things are stated on screen rather than only in the code, because both are properties of
 * the *topology* and a reader of a feed is entitled to know them: that nothing here is relayed
 * (the monitor subscribes, it does not sit between peers), and exactly how much of the control
 * plane is visible today. A monitor that quietly showed an empty invoke-level view would read
 * as "no invocations happened" when it means "nobody emitted telemetry".
 */
import { useMemo, useState } from 'react';

import { clockTime, counted, exactTime, Identity } from '@agora/studio/ui';

import { describeMonitor, type MonitorSource } from './monitor.ts';
import { Tile } from '../report/Report.tsx';
import { feedFacets, filterFeed, type FabricEvent, type FeedPlane } from './feed.ts';

export interface MonitorProps {
  sources: readonly MonitorSource[];
  events: readonly FabricEvent[];
  /** Why a peer is not being watched, when one is not. */
  problems?: readonly string[];
  /** True while a sweep is in flight. */
  busy: boolean;
  onRefresh: () => void;
}

/** The filter's "no clause" option — `''` because that is what an empty `<select>` reads as. */
const ANY = '';

export function Monitor({ sources, events, problems = [], busy, onRefresh }: MonitorProps) {
  const [world, setWorld] = useState(ANY);
  const [plane, setPlane] = useState<FeedPlane | ''>(ANY);
  const [participant, setParticipant] = useState(ANY);
  const [since, setSince] = useState(ANY);
  const facets = useMemo(() => feedFacets(events), [events]);
  const shown = useMemo(
    () =>
      filterFeed(events, {
        ...(world === ANY ? {} : { world }),
        ...(plane === ANY ? {} : { plane }),
        ...(participant === ANY ? {} : { participant }),
        ...(since.trim() === ANY ? {} : { since: since.trim() }),
      }),
    [events, world, plane, participant, since],
  );
  const monitor = describeMonitor();

  const calls = events.filter((event) => event.kind === 'exchange');
  const telling = sources.filter((source) => source.emitsTelemetry).length;
  const last = events.at(-1);
  const narrowed = shown.length < events.length;

  return (
    <section aria-label="fabric monitor" className="monitor">
      <header className="run-head">
        <div className="run-title">
          <h2>What is crossing the fabric</h2>
          <button type="button" className="studio-button" disabled={busy} onClick={onRefresh}>
            {busy ? 'Looking…' : 'Look again'}
          </button>
        </div>
        <p>
          What the peers on the watch list publish, whoever caused it. The console only listens
          here, and nothing passes through it.
        </p>
      </header>

      {problems.length > 0 && (
        <div role="alert" className="trouble">
          {problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </div>
      )}

      <div className="studio-tiles" aria-label="at a glance" role="region">
        <Tile name="Events seen" value={events.length}>
          {last === undefined ? 'none yet' : `last at ${clockTime(last.at)}`}
        </Tile>
        <Tile name="Claims and media" value={events.length - calls.length}>
          {counted(events.filter((event) => event.kind === 'claim').length, 'claim')},{' '}
          {events.filter((event) => event.kind === 'asset').length} media
        </Tile>
        <Tile name="Calls between peers" value={calls.length}>
          only those a peer chose to record
        </Tile>
        <Tile name="Streams watched" value={sources.length}>
          {sources.length === 0
            ? 'no peer publishes one'
            : `${telling} of ${sources.length} ${telling === 1 ? 'records' : 'record'} its calls`}
        </Tile>
      </div>

      <div className="monitor-columns">
        <section className="studio-panel" aria-label="events">
          <div className="studio-panel-head filters">
            <h2>
              Events{' '}
              <span data-testid="feed-count">
                {shown.length} of {events.length}
              </span>
            </h2>
            <label>
              <span>Kind of traffic</span>
              <select
                aria-label="plane"
                value={plane}
                onChange={(event) => {
                  setPlane(event.target.value as FeedPlane | '');
                }}
              >
                <option value={ANY}>any</option>
                {facets.planes.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>From</span>
              <select
                aria-label="participant"
                value={participant}
                onChange={(event) => {
                  setParticipant(event.target.value);
                }}
              >
                <option value={ANY}>anyone</option>
                {facets.participants.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>World</span>
              <select
                aria-label="world"
                value={world}
                onChange={(event) => {
                  setWorld(event.target.value);
                }}
              >
                <option value={ANY}>any</option>
                {facets.worlds.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Since</span>
              <input
                aria-label="since"
                placeholder="2026-07-22T11:00Z"
                value={since}
                onChange={(event) => {
                  setSince(event.target.value);
                }}
              />
            </label>
          </div>

          {shown.length === 0 ? (
            <div className="blank">
              <h3>{narrowed ? 'Nothing matches' : 'Nothing seen yet'}</h3>
              <p>
                {narrowed
                  ? 'Loosen a filter to see the rest.'
                  : 'Events show here once a peer on the watch list publishes one.'}
              </p>
            </div>
          ) : (
            <table aria-label="fabric events" className="feed">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Kind</th>
                  <th scope="col">What</th>
                  <th scope="col">Published by</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((event) => (
                  <Row key={event.id} event={event} />
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="studio-panel" aria-label="watch list">
          <div className="studio-panel-head">
            <h2>Watching</h2>
          </div>
          <ul aria-label="monitored sources" className="sources">
            {sources.length === 0 && <li>No peer publishes a stream to watch.</li>}
            {sources.map((source) => (
              <li key={source.identity} data-testid={`source-${source.identity}`}>
                <Identity>{source.identity}</Identity>
                <p>
                  {source.standin === undefined
                    ? (source.endpoint ?? 'no address')
                    : 'a recording, not a live connection'}
                </p>
                <p>{source.worlds.length === 0 ? 'its whole stream' : source.worlds.join(', ')}</p>
                <p>
                  {source.emitsTelemetry ? 'records its calls' : 'does not record its calls'}
                </p>
              </li>
            ))}
          </ul>
          <details className="limits">
            <summary>What cannot be seen from here</summary>
            <p data-testid="monitor-limitation">{monitor.limitation}</p>
          </details>
        </aside>
      </div>
    </section>
  );
}

const KINDS: Record<FabricEvent['kind'], { name: string; icon: string }> = {
  claim: { name: 'Claim', icon: 'M3 4h10M3 8h10M3 12h6' },
  asset: { name: 'Media', icon: 'M3 3h10v10H3zM7 6l3 2-3 2z' },
  exchange: { name: 'Call', icon: 'M2 5.5h11l-3-3M14 10.5H3l3 3' },
};

/** One event. A call says who called whom, for what, and how it ended, in the peer's own terms. */
function Row({ event }: { event: FabricEvent }) {
  const call = event.kind === 'exchange';
  return (
    <tr data-testid={`event-${event.id}`}>
      <td className="studio-number">
        <time dateTime={event.at} title={event.at}>
          {exactTime(event.at)}
        </time>
      </td>
      <td>
        <span className={`kind is-${event.kind}`}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d={KINDS[event.kind].icon} />
          </svg>
          {KINDS[event.kind].name}
        </span>
      </td>
      <td>
        {call ? (
          <>
            <p className="what">
              <span>{event.verb ?? 'called'}</span> <code>{event.capability ?? 'no capability stated'}</code>
            </p>
            <p className="ids">
              {event.caller ?? 'someone'} → {event.provider ?? 'someone'}
            </p>
            <dl className="said">
              <div>
                <dt>ended</dt>
                <dd>{event.status ?? 'unstated'}</dd>
              </div>
              <div>
                <dt>spent</dt>
                <dd>
                  {event.cost === undefined
                    ? 'unstated'
                    : `${event.cost} ${event.costUnit ?? 'units (no unit stated)'}`}
                </dd>
              </div>
              <div>
                <dt>trust tier</dt>
                <dd>{event.tier ?? 'unstated'}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="what">{event.summary}</p>
        )}
        <details className="touched">
          <summary>
            {event.world === undefined ? 'no world stated' : `in ${event.world}`},{' '}
            {counted(event.ids.length, 'id')}
          </summary>
          <p className="ids">
            {event.ids.map((id) => (
              <code key={id}>{id}</code>
            ))}
          </p>
        </details>
      </td>
      <td>
        <Identity>{event.participant}</Identity>
        {event.standin && <p className="studio-note">from a recording</p>}
      </td>
    </tr>
  );
}
