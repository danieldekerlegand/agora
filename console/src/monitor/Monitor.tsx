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
import { useEffect, useMemo, useState } from 'react';

import { clockTime, counted, exactTime, Identity, Json } from '@agora/studio/ui';

import { describeMonitor, type MonitorSource } from './monitor.ts';
import { amount } from '../report/read.ts';
import { Tile } from '../report/Report.tsx';
import { useNarrow } from '../useNarrow.ts';
import { Activity, SORTS } from './Activity.tsx';
import {
  feedFacets,
  filterFeed,
  onceEach,
  sortOf,
  type FabricEvent,
  type FeedPlane,
  type SeenEvent,
} from './feed.ts';

export interface MonitorProps {
  sources: readonly MonitorSource[];
  events: readonly FabricEvent[];
  /** Why a peer is not being watched, when one is not. */
  problems?: readonly string[];
  /** True while a sweep is in flight. */
  busy: boolean;
  /** When it last looked, ISO-8601. Absent until it has. */
  lookedAt?: string | undefined;
  onRefresh: () => void;
}

/** The filter's "no clause" option — `''` because that is what an empty `<select>` reads as. */
const ANY = '';

/** How far back to look, in milliseconds. */
const SPANS: Record<string, number> = {
  'the last minute': 60_000,
  'the last 5 minutes': 300_000,
  'the last hour': 3_600_000,
};
const FROM = 'a time…';

/** How often it looks while it is live, and when it stops so that a forgotten tab does too. */
const EVERY_MS = 5_000;
const STOP_MS = 600_000;

export function Monitor({
  sources,
  events: read,
  problems = [],
  busy,
  lookedAt,
  onRefresh,
}: MonitorProps) {
  const [world, setWorld] = useState(ANY);
  const [plane, setPlane] = useState<FeedPlane | ''>(ANY);
  const [participant, setParticipant] = useState(ANY);
  const [span, setSpan] = useState(ANY);
  const [from, setFrom] = useState('');
  const [picked, setPicked] = useState<string>();
  const [pages, setPages] = useState(1);
  const [filtering, setFiltering] = useState(false);
  const narrow = useNarrow();
  const page = pages * (narrow ? 10 : 50);

  // A recording says the same thing every time, so on its own it is not worth asking again.
  const [asked, setAsked] = useState<boolean>();
  const live = asked ?? sources.some((source) => source.standin === undefined);
  useEffect(() => {
    if (!live) return;
    const looking = setInterval(onRefresh, EVERY_MS);
    const stopping = setTimeout(() => setAsked(false), STOP_MS);
    return () => {
      clearInterval(looking);
      clearTimeout(stopping);
    };
  }, [live, onRefresh]);

  const events = useMemo(() => onceEach(read), [read]);
  const now = lookedAt === undefined ? Date.now() : Date.parse(lookedAt);
  const back = SPANS[span];
  const since = back === undefined ? (span === FROM ? from.trim() : '') : new Date(now - back).toISOString();
  const facets = useMemo(() => feedFacets(events), [events]);
  const shown = useMemo(
    () =>
      filterFeed(events, {
        ...(world === ANY ? {} : { world }),
        ...(plane === ANY ? {} : { plane }),
        ...(participant === ANY ? {} : { participant }),
        ...(since === '' ? {} : { since }),
      }),
    [events, world, plane, participant, since],
  );
  const monitor = describeMonitor();
  const watching = sources.length > 0;

  const calls = events.filter((event) => event.kind === 'exchange');
  const failed = events.filter((event) => sortOf(event) === 'failed').length;
  const telling = sources.filter((source) => source.emitsTelemetry).length;
  const [last] = events;
  const open = shown.find((event) => event.id === picked);
  const narrowed = shown.length < events.length;

  return (
    <section aria-label="fabric monitor" className="monitor">
      <header className="run-head">
        <div className="run-title">
          <h2>What is crossing the fabric</h2>
          {watching && (
            <span className={live ? 'live is-live' : 'live'} role="status">
              {live ? 'Live' : 'Paused'}
            </span>
          )}
          <span className="live-controls">
            {lookedAt !== undefined && <span>looked at {clockTime(lookedAt)}</span>}
            {watching && (
              <button type="button" className="studio-button" onClick={() => setAsked(!live)}>
                {live ? 'Pause' : 'Go live'}
              </button>
            )}
            <button type="button" className="studio-button" disabled={busy} onClick={onRefresh}>
              Look again
            </button>
          </span>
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

      {!watching && events.length === 0 && (
        <section className="studio-panel blank" aria-label="nothing to watch">
          <h3>{lookedAt === undefined ? 'Looking for streams…' : 'No peer publishes a stream to watch'}</h3>
          {lookedAt !== undefined && (
            <>
              <p>
                To watch a peer, have it put a <code>subscribe</code> address in the manifest it
                registers. Then look again.
              </p>
              <details className="limits">
                <summary>What cannot be seen from here</summary>
                <p data-testid="monitor-limitation">{monitor.limitation}</p>
              </details>
            </>
          )}
        </section>
      )}

      {(watching || events.length > 0) && (
        <>
          <div className="studio-tiles" aria-label="at a glance" role="region">
            <Tile name="Events seen" value={events.length}>
              {last === undefined ? 'none yet' : `last at ${clockTime(last.at)}`}
            </Tile>
            <Tile name="Claims and media" value={events.length - calls.length}>
              {counted(events.filter((event) => event.kind === 'claim').length, 'claim')},{' '}
              {events.filter((event) => event.kind === 'asset').length} media
            </Tile>
            <Tile name="Calls between peers" value={calls.length}>
              {failed > 0 ? <b className="refusal">{failed} failed</b> : 'only those a peer recorded'}
            </Tile>
            <Tile name="Streams watched" value={sources.length}>
              {`${telling} of ${sources.length} ${telling === 1 ? 'records its' : 'record their'} calls`}
            </Tile>
          </div>

          {events.length > 0 && <Activity events={events} until={now} />}

          <div className="monitor-columns">
            <section className="studio-panel" aria-label="events">
              <div className="studio-panel-head filters">
                <h2>
                  Events{' '}
                  <span data-testid="feed-count">
                    {shown.length} of {events.length}
                  </span>
                </h2>
                {narrow && (
                  <button
                    type="button"
                    className="studio-button"
                    aria-expanded={filtering}
                    onClick={() => setFiltering(!filtering)}
                  >
                    Filter
                  </button>
                )}
                {(!narrow || filtering) && (
                  <>
                    <label>
                      <span>Plane</span>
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
                      <select aria-label="since" value={span} onChange={(event) => setSpan(event.target.value)}>
                        <option value={ANY}>it started</option>
                        {[...Object.keys(SPANS), FROM].map((entry) => (
                          <option key={entry} value={entry}>
                            {entry}
                          </option>
                        ))}
                      </select>
                      {span === FROM && (
                        <input
                          aria-label="since when"
                          placeholder="2026-07-22T11:00Z"
                          value={from}
                          onChange={(event) => setFrom(event.target.value)}
                        />
                      )}
                    </label>
                  </>
                )}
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
                <>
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
                      {shown.slice(0, page).map((event) => (
                        <Row
                          key={event.id}
                          event={event}
                          picked={event.id === picked}
                          onPick={() => setPicked(event.id === picked ? undefined : event.id)}
                          inline={narrow}
                        />
                      ))}
                    </tbody>
                  </table>
                  {shown.length > page && (
                    <button type="button" className="more" onClick={() => setPages(pages + 1)}>
                      Show older, {shown.length - page} left
                    </button>
                  )}
                </>
              )}
            </section>

            <aside>
              {open !== undefined && !narrow && (
                <section className="studio-panel" aria-label="event">
                  <div className="studio-panel-head">
                    <h2>{SORTS[sortOf(open)].name}</h2>
                    <button type="button" className="studio-button" onClick={() => setPicked(undefined)}>
                      Close
                    </button>
                  </div>
                  <EventDetail event={open} />
                </section>
              )}
              <section className="studio-panel" aria-label="watch list">
                <div className="studio-panel-head">
                  <h2>Watching</h2>
                </div>
                <ul aria-label="monitored sources" className="sources">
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
              </section>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}

/** One event. A call says who called whom, for what, and how it ended, in the peer's own terms. */
function Row({
  event,
  picked,
  onPick,
  inline,
}: {
  event: SeenEvent;
  picked: boolean;
  onPick: () => void;
  /** Whether what is picked opens in the row, there being nowhere beside it. */
  inline: boolean;
}) {
  const sort = sortOf(event);
  return (
    <tr data-testid={`event-${event.id}`} className={picked ? 'is-picked' : undefined} onClick={onPick}>
      <td className="studio-number">
        <time dateTime={event.at} title={event.at}>
          {exactTime(event.at)}
        </time>
      </td>
      <td>
        <span className={`kind is-${sort}`}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d={SORTS[sort].icon} />
          </svg>
          {SORTS[sort].name}
        </span>
      </td>
      <td>
        <button
          type="button"
          className="what"
          aria-expanded={picked}
          onClick={(click) => {
            click.stopPropagation();
            onPick();
          }}
        >
          {event.kind === 'exchange'
            ? `${event.verb ?? 'called'} ${event.capability ?? 'something unstated'}`
            : event.summary}
        </button>
        {event.kind === 'exchange' && (
          <>
            <p className="ids">
              {event.caller ?? 'someone'} → {event.provider ?? 'someone'}
            </p>
            <dl className="said">
              <div className={sort === 'failed' ? 'refusal' : undefined}>
                <dt>ended</dt>
                <dd>{event.status ?? 'unstated'}</dd>
              </div>
              <div>
                <dt>spent</dt>
                <dd>
                  {event.cost === undefined
                    ? 'unstated'
                    : amount(event.cost, event.costUnit ?? 'units (no unit stated)')}
                </dd>
              </div>
              <div>
                <dt>trust tier</dt>
                <dd>{event.tier ?? 'unstated'}</dd>
              </div>
            </dl>
          </>
        )}
        {event.times > 1 && <p className="studio-note">read {event.times} times, unchanged</p>}
        {picked && inline && <EventDetail event={event} />}
      </td>
      <td>
        <span className="by">published by </span>
        <Identity>{event.participant}</Identity>
        {event.standin && <p className="studio-note">from a recording</p>}
      </td>
    </tr>
  );
}

/** Everything one event said: the ids it touches, and the record as it was read. */
function EventDetail({ event }: { event: FabricEvent }) {
  return (
    <div className="event-detail">
      <h3>World</h3>
      <p className="ids">{event.world ?? 'none stated'}</p>
      <h3>Ids it touches</h3>
      <ul className="ids">
        {event.ids.map((id) => (
          <li key={id}>{id}</li>
        ))}
      </ul>
      <h3>As it was read</h3>
      <pre tabIndex={0} aria-label="the record">
        <Json text={JSON.stringify(event.record, null, 2)} />
      </pre>
    </div>
  );
}
