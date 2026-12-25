import { describe, expect, it } from 'vitest';

import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';

import { topologyOf, type TopologyNode } from './topology.ts';
import { messagesOnTopology, scheduleOf, type TopologyMessage } from './messages.ts';

const span = (caller: string, provider: string, id: string): ExchangeRecord => ({
  caller,
  callee: provider,
  trace: { trace_id: id },
  verb: 'invoke',
  status: 'ok',
  refs: [],
  defects: [],
});

function topology() {
  const node = (identity: string): TopologyNode => ({
    identity,
    address: { identity, endpoints: {} },
    reachable: false,
    discovered: true,
  });
  return topologyOf({
    nodes: [node('caller'), node('provider')],
    observed: {
      participants: [],
      connections: [{ from: 'caller', to: 'provider', transport: 'a2a' }],
    },
  });
}

describe('messagesOnTopology', () => {
  it('maps each emitted span to its directed topology edge', () => {
    const graph = topology();
    const first = span('caller', 'provider', 'first');
    const second = span('caller', 'provider', 'second');

    const projection = messagesOnTopology([first, second], graph);

    expect(projection.messages).toEqual([
      { span: first, edge: graph.edges[0] },
      { span: second, edge: graph.edges[0] },
    ]);
    expect(projection.dropped).toBe(0);
  });

  it('drops spans whose participants are not represented by an edge', () => {
    const graph = topology();
    const known = span('caller', 'provider', 'known');
    const unknown = span('missing-caller', 'missing-provider', 'unknown');

    const projection = messagesOnTopology([known, unknown], graph);

    expect(projection.messages).toEqual([{ span: known, edge: graph.edges[0] }]);
    expect(projection.dropped).toBe(1);
  });

  it('does not reverse an edge for a provider-to-caller span', () => {
    const graph = topology();

    expect(messagesOnTopology([span('provider', 'caller', 'reverse')], graph)).toEqual({
      messages: [],
      dropped: 1,
    });
  });
});

describe('scheduleOf', () => {
  const step = (started_at?: string, ended_at?: string) =>
    ({ span: { ...span('caller', 'provider', 'one'), started_at, ended_at } }) as TopologyMessage;
  const at = (ms: number) => new Date(ms).toISOString();

  it('places each step within the whole call', () => {
    expect(scheduleOf([step(at(1000), at(1400)), step(at(1100), at(1200))])).toEqual({
      steps: [
        { start: 0, end: 1 },
        { start: 0.25, end: 0.5 },
      ],
      tookMs: 400,
    });
  });

  it('gives every step an equal turn where one of them came without its times', () => {
    expect(scheduleOf([step(at(1000), at(1400)), step(at(1100))])).toEqual({
      steps: [
        { start: 0, end: 0.5 },
        { start: 0.5, end: 1 },
      ],
    });
    expect(scheduleOf([]).steps).toEqual([]);
  });
});
