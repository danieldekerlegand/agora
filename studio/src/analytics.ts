import type { ObservedSpan } from '../../console/src/kcs/spans.ts';
import type { Topology, TopologyEdge } from './topology.ts';

export interface LatencyStats {
  count: number;
  minMs: number;
  maxMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
}

export interface TrafficStats {
  count: number;
  ratePerSecond?: number;
}

export interface EdgeAnalytics {
  edge: TopologyEdge;
  traffic: TrafficStats;
  latency?: LatencyStats;
}

export interface Analytics {
  traffic: TrafficStats;
  latency?: LatencyStats;
  edges: EdgeAnalytics[];
}

/** Aggregate emitted KCS exchanges without opening a connection or inferring missing telemetry. */
export function analyticsOf(
  spans: readonly ObservedSpan[] | null | undefined,
  topology: Topology,
): Analytics {
  const records = (spans ?? []).filter((span) => span !== undefined);
  const edgeByPair = new Map(topology.edges.map((edge) => [pairOf(edge.from, edge.to), edge]));
  const grouped = new Map<string, ObservedSpan[]>();
  for (const span of records) {
    const caller = span.caller?.trim();
    const provider = span.provider?.trim();
    if (!caller || !provider) continue;
    const key = pairOf(caller, provider);
    if (!edgeByPair.has(key)) continue;
    const group = grouped.get(key);
    if (group) group.push(span);
    else grouped.set(key, [span]);
  }

  const analytics: Analytics = {
    traffic: trafficOf(records),
    edges: topology.edges.flatMap((edge) => {
      const edgeSpans = grouped.get(pairOf(edge.from, edge.to)) ?? [];
      if (edgeSpans.length === 0) return [];
      const result: EdgeAnalytics = { edge, traffic: trafficOf(edgeSpans) };
      const latency = latencyOf(edgeSpans);
      if (latency) result.latency = latency;
      return [result];
    }),
  };
  const latency = latencyOf(records);
  if (latency) analytics.latency = latency;
  return analytics;
}

function pairOf(from: string, to: string): string {
  return `${from}\u0000${to}`;
}

function trafficOf(spans: readonly ObservedSpan[]): TrafficStats {
  const times = spans
    .map((span) => Date.parse(span.started_at ?? ''))
    .filter((time): time is number => Number.isFinite(time));
  const traffic: TrafficStats = { count: spans.length };
  if (times.length >= 2) {
    const durationSeconds = (Math.max(...times) - Math.min(...times)) / 1000;
    if (durationSeconds > 0) traffic.ratePerSecond = spans.length / durationSeconds;
  }
  return traffic;
}

function latencyOf(spans: readonly ObservedSpan[]): LatencyStats | undefined {
  const values = spans
    .map((span) => span.duration_ms)
    .filter((duration): duration is number => duration !== undefined && Number.isFinite(duration));
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    minMs: sorted[0] as number,
    maxMs: sorted[sorted.length - 1] as number,
    meanMs: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
  };
}

function percentile(sorted: readonly number[], fraction: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] as number;
}
