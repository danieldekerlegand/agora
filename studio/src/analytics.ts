import { durationMs, type ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import type { Capability, CapabilityManifest } from '@agora/schemas';
import type { Topology, TopologyEdge, TopologyNode } from './topology.ts';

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

/** Settled spend in KCB budget units, with unknown prices kept separate from zero. */
export interface CostStats {
  count: number;
  pricedCount: number;
  unpricedCount: number;
  units: number;
  estimatedCount: number;
}

export interface CapabilityUsage {
  capability: string;
  count: number;
}

export interface Analytics {
  traffic: TrafficStats;
  latency?: LatencyStats;
  cost: CostStats;
  capabilities: CapabilityUsage[];
  edges: EdgeAnalytics[];
}

/** Aggregate emitted KCS exchanges without opening a connection or inferring missing telemetry. */
export function analyticsOf(
  spans: readonly ExchangeRecord[] | null | undefined,
  topology: Topology,
): Analytics {
  const records = (spans ?? []).filter((span) => span !== undefined);
  const edgeByPair = new Map(topology.edges.map((edge) => [pairOf(edge.from, edge.to), edge]));
  const grouped = new Map<string, ExchangeRecord[]>();
  for (const span of records) {
    const caller = span.caller?.trim();
    const provider = span.callee?.trim();
    if (!caller || !provider) continue;
    const key = pairOf(caller, provider);
    if (!edgeByPair.has(key)) continue;
    const group = grouped.get(key);
    if (group) group.push(span);
    else grouped.set(key, [span]);
  }

  const analytics: Analytics = {
    traffic: trafficOf(records),
    cost: costOf(records, topology.nodes),
    capabilities: capabilityUsageOf(records, topology.nodes),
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

function costOf(spans: readonly ExchangeRecord[], nodes: readonly TopologyNode[]): CostStats {
  const result: CostStats = { count: spans.length, pricedCount: 0, unpricedCount: 0, units: 0, estimatedCount: 0 };
  for (const span of spans) {
    const capability = advertisedCapability(span, nodes);
    if (!capability?.cost || capability.cost.unpriced === true) {
      result.unpricedCount += 1;
      continue;
    }
    const actual = span.spend?.budget_units;
    const units = typeof actual === 'number' && Number.isFinite(actual) ? actual : capability.cost.est_units;
    result.pricedCount += 1;
    result.units += units;
    if (actual === undefined) result.estimatedCount += 1;
  }
  result.units = roundUnits(result.units);
  return result;
}

function capabilityUsageOf(spans: readonly ExchangeRecord[], nodes: readonly TopologyNode[]): CapabilityUsage[] {
  const counts = new Map<string, number>();
  for (const span of spans) {
    const name = span.capability?.name.trim();
    if (!name || !advertisedCapability(span, nodes)) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  // By name, so the list keeps its order as old exchanges drop out of view.
  return [...counts]
    .map(([capability, count]) => ({ capability, count }))
    .sort((a, b) => a.capability.localeCompare(b.capability));
}

function advertisedCapability(span: ExchangeRecord, nodes: readonly TopologyNode[]): Capability | undefined {
  const provider = span.callee?.trim();
  const name = span.capability?.name.trim();
  if (!provider || !name) return undefined;
  const node = nodes.find(({ identity }) => identity === provider);
  const manifest = node?.advertised;
  if (!isManifest(manifest)) return undefined;
  return manifest.capabilities?.find((capability) => capability.name.trim() === name);
}

function isManifest(value: unknown): value is CapabilityManifest {
  if (!value || typeof value !== 'object') return false;
  const capabilities = (value as { capabilities?: unknown }).capabilities;
  return capabilities === undefined || Array.isArray(capabilities);
}

function roundUnits(units: number): number {
  return Math.round(units * 1_000_000) / 1_000_000;
}

function trafficOf(spans: readonly ExchangeRecord[]): TrafficStats {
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

function latencyOf(spans: readonly ExchangeRecord[]): LatencyStats | undefined {
  const values = spans
    .map((span) => durationMs(span))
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
