/** How much crossed, and what sort of thing, over the time the monitor has been watching. */
import { clockTime, counted } from '@agora/studio/ui';

import { activity, sortOf, type EventSort, type FabricEvent } from './feed.ts';

/** The most a bar is asked to tell apart, and the least time worth drawing. */
const SLICES = 48;
const LEAST_MS = 60_000;

export const SORTS: Record<EventSort, { name: string; many: string; icon: string }> = {
  failed: { name: 'Failed call', many: 'Failed calls', icon: 'm4 4 8 8M12 4l-8 8' },
  exchange: { name: 'Call', many: 'Calls', icon: 'M2 5.5h11l-3-3M14 10.5H3l3 3' },
  claim: { name: 'Claim', many: 'Claims', icon: 'M3 4h10M3 8h10M3 12h6' },
  asset: { name: 'Media', many: 'Media', icon: 'M3 3h10v10H3zM7 6l3 2-3 2z' },
};
const ORDER = Object.keys(SORTS) as EventSort[];

export function Activity({ events, until }: { events: readonly FabricEvent[]; until: number }) {
  const times = events.map((event) => Date.parse(event.at));
  const from = Math.min(...times, until - LEAST_MS);
  const slices = activity(events, from, until, SLICES);
  const most = Math.max(1, ...slices.map((slice) => ORDER.reduce((sum, kind) => sum + slice[kind], 0)));
  const every = (until - from) / SLICES;
  return (
    <figure className="studio-panel activity">
      <figcaption>
        <b>When they were first seen</b>
        {ORDER.filter((kind) => events.some((event) => sortOf(event) === kind)).map((kind) => (
          <span key={kind} className={`kind is-${kind}`}>
            <i /> {SORTS[kind].many} {events.filter((event) => sortOf(event) === kind).length}
          </span>
        ))}
      </figcaption>
      <div className="bars" aria-hidden="true">
        {slices.map((slice, index) => {
          const said = ORDER.filter((kind) => slice[kind] > 0).map(
            (kind) => `${slice[kind]} ${SORTS[kind].many.toLowerCase()}`,
          );
          return (
            <div
              key={index}
              title={`${clockTime(new Date(from + index * every).toISOString())}: ${said.join(', ') || 'nothing'}`}
            >
              {ORDER.map(
                (kind) =>
                  slice[kind] > 0 && (
                    <i
                      key={kind}
                      className={`kind is-${kind}`}
                      style={{ height: `${(slice[kind] / most) * 100}%` }}
                    />
                  ),
              )}
            </div>
          );
        })}
      </div>
      <p className="axis">
        <span>{clockTime(new Date(from).toISOString())}</span>
        <span>
          most at once: {counted(most, 'event')}
        </span>
        <span>{clockTime(new Date(until).toISOString())}</span>
      </p>
    </figure>
  );
}
