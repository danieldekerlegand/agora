import { describe, expect, it } from 'vitest';

import { analyticsOf } from './analytics.ts';
import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import type { Topology } from './topology.ts';

const topology: Topology = {
  nodes: [
    { identity: 'app', address: { identity: 'app', endpoints: {} }, reachable: true, discovered: true },
    {
      identity: 'service',
      address: { identity: 'service', endpoints: {} },
      reachable: true,
      discovered: true,
      advertised: {
        kcb_version: '0.3.0',
        identity: 'service',
        endpoints: {},
        capabilities: [
          { name: 'invoke', cost: { tier: 'paid', est_units: 12 } },
          { name: 'unknown', cost: { tier: 'vendor', est_units: 0, unpriced: true } },
        ],
      },
    },
    { identity: 'other', address: { identity: 'other', endpoints: {} }, reachable: true, discovered: true },
  ],
  edges: [
    { from: 'app', to: 'service', scope: 'internal', transport: 'a2a' },
    { from: 'service', to: 'other', scope: 'internal', transport: 'mcp' },
  ],
};

// §9(b) mints no duration: it states `started_at` and `ended_at`, *together*, and a reader
// derives the span between them. So a latency fixture states both instants.
const span = (duration_ms: number, started_at: string, caller = 'app', provider = 'service'): ExchangeRecord => ({
  started_at,
  ended_at: new Date(Date.parse(started_at) + duration_ms).toISOString().replace(/Z$/, 'Z'),
  caller,
  callee: provider,
  verb: 'invoke',
  capability: { name: 'invoke' },
  status: 'ok',
  refs: [],
  defects: [],
});

describe('analyticsOf', () => {
  it('computes network and per-edge message counts, rates, and latency percentiles', () => {
    const data = analyticsOf(
      [
        span(10, '2026-01-01T00:00:00.000Z'),
        span(30, '2026-01-01T00:00:01.000Z'),
        span(20, '2026-01-01T00:00:02.000Z'),
        span(80, '2026-01-01T00:00:02.000Z', 'service', 'other'),
      ],
      topology,
    );

    expect(data.traffic).toEqual({ count: 4, ratePerSecond: 2 });
    expect(data.latency).toMatchObject({ count: 4, minMs: 10, maxMs: 80, meanMs: 35, p50Ms: 20, p95Ms: 80 });
    expect(data.cost).toEqual({ count: 4, pricedCount: 3, unpricedCount: 1, units: 36, estimatedCount: 3 });
    expect(data.capabilities).toEqual([{ capability: 'invoke', count: 3 }]);
    expect(data.edges).toHaveLength(2);
    expect(data.edges[0]).toMatchObject({ traffic: { count: 3 }, latency: { count: 3, meanMs: 20, p50Ms: 20, p95Ms: 30 } });
    expect(data.edges[1]).toMatchObject({ traffic: { count: 1 }, latency: { count: 1, meanMs: 80, p50Ms: 80, p95Ms: 80 } });
  });

  it('lists capabilities by name, whatever order they were called in', () => {
    const at = '2026-01-01T00:00:00.000Z';
    const data = analyticsOf([{ ...span(5, at), capability: { name: 'unknown' } }, span(5, at)], topology);
    expect(data.capabilities.map(({ capability }) => capability)).toEqual(['invoke', 'unknown']);
  });

  it('keeps an explicitly unpriced capability out of spend totals', () => {
    const data = analyticsOf([{ ...span(5, '2026-01-01T00:00:00.000Z'), capability: { name: 'unknown' }, spend: { budget_units: 0, unit: 'app:credit' } }], topology);
    expect(data.cost).toEqual({ count: 1, pricedCount: 0, unpricedCount: 1, units: 0, estimatedCount: 0 });
    expect(data.capabilities).toEqual([{ capability: 'unknown', count: 1 }]);
  });

  it('does not fabricate dashboards when telemetry is empty', () => {
    expect(analyticsOf([], topology)).toEqual({ traffic: { count: 0 }, cost: { count: 0, pricedCount: 0, unpricedCount: 0, units: 0, estimatedCount: 0 }, capabilities: [], edges: [] });
  });
});
