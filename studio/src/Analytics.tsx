/**
 * The headline numbers, and which capabilities are being used.
 *
 * Every figure is counted from the exchanges the host handed in. Where there are none the tile
 * says what is missing, so an empty tile is never read as a fabric doing nothing.
 */
import type { ReactNode } from 'react';

import { durationMs, type ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { Bar } from './Connections.tsx';
import type { Analytics as Figures, CapabilityUsage } from './analytics.ts';
import { counted, took } from './format.ts';
import type { ConnectionRecord } from './history.ts';

export interface AnalyticsProps {
  figures: Figures;
  connections?: readonly ConnectionRecord[];
  spans?: readonly ExchangeRecord[] | null;
  /** How many of the messages listed failed or were refused, and how to see just those. */
  failed?: number;
  onFailed?: () => void;
}

export function Analytics({ figures, connections = [], spans, failed = 0, onFailed }: AnalyticsProps) {
  const { traffic, latency, cost } = figures;
  const withStatus = (status: string) =>
    connections.filter(({ health }) => health.status === status).length;
  const [up, down, degraded] = [withStatus('up'), withStatus('down'), withStatus('degraded')];
  const unread = connections.length - up - down - degraded;
  const watched = up + down + degraded;
  const rate = traffic.ratePerSecond;
  const times = (spans ?? []).flatMap((span) => durationMs(span) ?? []).slice(-40);

  return (
    <section className="studio-tiles" aria-label="at a glance">
      <Tile
        name="Connections up"
        value={watched > 0 ? `${up} of ${connections.length}` : '–'}
      >
        {connections.length === 0 ? <span>none seen yet</span> : null}
        {down > 0 ? (
          <a className="studio-is-down" href="#studio-connections">
            {down} down
          </a>
        ) : null}
        {degraded > 0 ? (
          <a className="studio-is-degraded" href="#studio-connections">
            {degraded} degraded
          </a>
        ) : null}
        {unread > 0 && watched > 0 ? <span>{unread} not watched</span> : null}
        {unread > 0 && watched === 0 ? (
          <a className="studio-is-unknown" href="#studio-connections">
            {unread} not watched yet
          </a>
        ) : null}
        {connections.length > 0 && up === connections.length ? <span>all answering</span> : null}
      </Tile>
      <Tile name="Messages" value={traffic.count.toLocaleString()}>
        <span>
          {traffic.count === 0
            ? 'none seen yet'
            : rate === undefined
              ? 'too few to give a rate'
              : rate < 1
                ? `${Math.round(rate * 60)} a minute`
                : `${rate.toFixed(1)} a second`}
        </span>
        {failed > 0 ? (
          <button type="button" className="studio-link studio-is-down" onClick={onFailed}>
            {failed} failed or refused
          </button>
        ) : null}
      </Tile>
      <Tile
        name="Usual response"
        value={latency ? took(latency.p50Ms) : '–'}
        aside={times.length > 1 ? <Sparkline values={times} /> : null}
      >
        <span>{latency ? `95% within ${took(latency.p95Ms)}` : 'no timings yet'}</span>
      </Tile>
      <Tile name="Spend" value={cost.pricedCount > 0 ? cost.units.toLocaleString() : '–'}>
        <span>
          {cost.pricedCount > 0
            ? `budget units, about ${(cost.units / cost.pricedCount).toFixed(1)} a call`
            : cost.unpricedCount > 0
              ? `${counted(cost.unpricedCount, 'call')}, none priced`
              : 'no calls yet'}
        </span>
        {cost.estimatedCount > 0 ? <span>{cost.estimatedCount} estimated</span> : null}
        {cost.pricedCount > 0 && cost.unpricedCount > 0 ? <span>{cost.unpricedCount} without a price</span> : null}
      </Tile>
    </section>
  );
}

function Tile({
  name,
  value,
  aside,
  children,
}: {
  name: string;
  value: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="studio-tile">
      <h2>{name}</h2>
      <p className="studio-value">{value}</p>
      <p className="studio-tile-more">{children}</p>
      {aside}
    </div>
  );
}

/** The last few response times, oldest first. Its tile has the numbers, so this is only a shape. */
function Sparkline({ values }: { values: readonly number[] }) {
  const top = Math.max(...values, 1);
  const points = values.map((value, at) => {
    const x = (at / (values.length - 1)) * 96 + 2;
    return `${x.toFixed(1)},${(34 - (value / top) * 30).toFixed(1)}`;
  });
  return (
    <span className="studio-sparkline" aria-hidden="true">
      <svg viewBox="0 0 100 36">
        <polyline points={points.join(' ')} />
      </svg>
      last {values.length}
    </span>
  );
}

export function Capabilities({
  usage,
  calls,
}: {
  usage: readonly CapabilityUsage[];
  /** How many calls were seen in all, to say why none of them is listed. */
  calls: number;
}) {
  const busiest = Math.max(1, ...usage.map(({ count }) => count));
  return (
    <section className="studio-panel studio-capabilities" aria-labelledby="studio-usage-title">
      <div className="studio-panel-head">
        <h2 id="studio-usage-title">Capabilities used</h2>
      </div>
      {usage.length === 0 ? (
        <p className="studio-none">
          {calls === 0
            ? 'No calls yet.'
            : 'None of the calls seen name a capability their provider has published.'}
        </p>
      ) : (
        <ul aria-labelledby="studio-usage-title">
          {usage.map(({ capability, count }) => (
            <li key={capability}>
              <span className="identity">{capability}</span>{' '}
              <span className="studio-number">{counted(count, 'call')}</span>
              <Bar share={count / busiest} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
