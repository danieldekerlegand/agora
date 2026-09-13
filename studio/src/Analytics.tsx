import { analyticsOf, type CostStats, type LatencyStats, type TrafficStats } from './analytics.ts';
import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import type { Topology } from './topology.ts';

export interface AnalyticsProps {
  topology: Topology;
  spans?: readonly ExchangeRecord[] | null;
}

export function Analytics({ topology, spans = [] }: AnalyticsProps) {
  const data = analyticsOf(spans, topology);
  return (
    <section className="studio-analytics" aria-label="analytics dashboards">
      <h2>analytics</h2>
      <div className="studio-analytics-grid">
        <Dashboard title="traffic" traffic={data.traffic} />
        <Dashboard title="latency" {...(data.latency ? { latency: data.latency } : {})} />
        <CostDashboard cost={data.cost} />
        <div className="studio-analytics-card">
          <h3>capability usage</h3>
          {data.capabilities.length === 0 ? <p>no advertised capability telemetry</p> : (
            <ul>{data.capabilities.map(({ capability, count }) => <li key={capability}>{capability}: {count} calls</li>)}</ul>
          )}
        </div>
      </div>
      <h3>by connection</h3>
      {data.edges.length === 0 ? (
        <p className="studio-none">no telemetry for the observed connections</p>
      ) : (
        <ul className="studio-analytics-edges">
          {data.edges.map(({ edge, traffic, latency }) => (
            <li key={`${edge.from}-${edge.to}`}>
              <strong>{edge.from} → {edge.to}</strong>
              <Dashboard traffic={traffic} {...(latency ? { latency } : {})} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CostDashboard({ cost }: { cost: CostStats }) {
  return (
    <div className="studio-analytics-card">
      <h3>cost</h3>
      <p>{cost.units.toFixed(2)} budget units{cost.estimatedCount ? ` · ${cost.estimatedCount} estimated` : ''}</p>
      {cost.unpricedCount ? <p>{cost.unpricedCount} unpriced calls</p> : <p>{cost.pricedCount} priced calls</p>}
    </div>
  );
}

function Dashboard({
  title,
  traffic,
  latency,
}: {
  title?: string;
  traffic?: TrafficStats;
  latency?: LatencyStats;
}) {
  return (
    <div className="studio-analytics-card">
      {title ? <h3>{title}</h3> : null}
      {traffic ? <p>{traffic.count} messages{traffic.ratePerSecond === undefined ? '' : ` · ${traffic.ratePerSecond.toFixed(2)}/s`}</p> : null}
      {latency ? (
        <p>{latency.count} timings · {latency.meanMs.toFixed(1)}ms mean · p50 {latency.p50Ms}ms · p95 {latency.p95Ms}ms</p>
      ) : title === 'latency' ? <p>no latency telemetry</p> : null}
    </div>
  );
}

