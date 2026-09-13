/**
 * Project emitted exchange telemetry onto the topology's already-known connections.
 *
 * Studio reads the console's KCS span reader rather than inspecting transports or creating a
 * second observability plane. A span is drawable only when its caller and provider identify the
 * two ends of an edge in the current topology; unknown participants are intentionally omitted.
 */
import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';

import type { Topology, TopologyEdge } from './topology.ts';

/** A KCS exchange that has been resolved to a connection the topology can draw. */
export interface TopologyMessage {
  span: ExchangeRecord;
  edge: TopologyEdge;
}

/** The projected messages and the number of telemetry records with no drawable edge. */
export interface MessageProjection {
  messages: TopologyMessage[];
  dropped: number;
}

/**
 * Match emitted spans to the directed caller-to-provider edge they traversed.
 *
 * Matching is deliberately exact and directional. The topology is the authority for which edges
 * exist; a span with a missing endpoint, or with endpoints not present in that graph, is dropped
 * rather than causing Studio to invent a participant or connection.
 */
export function messagesOnTopology(
  spans: readonly ExchangeRecord[] | null | undefined,
  topology: Topology,
): MessageProjection {
  const byEndpoints = new Map(
    topology.edges.map((edge) => [`${edge.from}\u0000${edge.to}`, edge]),
  );
  const messages: TopologyMessage[] = [];
  let dropped = 0;

  for (const span of spans ?? []) {
    const caller = span.caller?.trim();
    const provider = span.callee?.trim();
    const edge =
      caller === undefined || provider === undefined
        ? undefined
        : byEndpoints.get(`${caller}\u0000${provider}`);
    if (!edge) {
      dropped += 1;
      continue;
    }
    messages.push({ span, edge });
  }

  return { messages, dropped };
}
