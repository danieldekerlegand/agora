/**
 * Project emitted exchange telemetry onto the topology's already-known connections.
 *
 * Studio reads the console's KCS span reader rather than inspecting transports or creating a
 * second observability plane. A span is drawable only when its caller and provider identify the
 * two ends of an edge in the current topology; unknown participants are intentionally omitted.
 */
import { correlationOf, type ExchangeRecord } from '../../console/src/kcs/exchange.ts';

import type { Topology, TopologyEdge } from './topology.ts';

/** A KCS exchange that has been resolved to a connection the topology can draw. */
export interface TopologyMessage {
  span: ExchangeRecord;
  edge: TopologyEdge;
}

/**
 * What tells one message from another, however often the host reads its records afresh. Several
 * calls made for one request share a trace and a parent, so the trace alone does not.
 */
export function messageId(span: ExchangeRecord): string | undefined {
  const trace = correlationOf(span);
  if (trace === undefined) return undefined;
  const { caller, callee, capability, started_at: startedAt } = span;
  return JSON.stringify([trace, caller, callee, capability?.name, startedAt]);
}

/** Whether two readings are of one message. */
export function isSameMessage(a: TopologyMessage, b: TopologyMessage | null | undefined): boolean {
  if (!b) return false;
  const id = messageId(a.span);
  return a.span === b.span || (id !== undefined && id === messageId(b.span));
}

/** Every message made for the same request as this one, in the order they started. */
export function wholeCall(
  message: TopologyMessage,
  among: readonly TopologyMessage[],
): readonly TopologyMessage[] {
  const trace = message.span.trace?.trace_id;
  const steps = among.filter(
    (each) => trace !== undefined && each.span.trace?.trace_id === trace,
  );
  if (!steps.some((each) => isSameMessage(each, message))) steps.push(message);
  const start = ({ span }: TopologyMessage) => Date.parse(span.started_at ?? '') || 0;
  return steps.sort((a, b) => start(a) - start(b));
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

/** Whether an exchange ended without what was asked for. */
export const hasFailed = ({ status }: Pick<ExchangeRecord, 'status'>): boolean =>
  status === 'failed' || status === 'refused';

/** When each step of a call ran, as shares of the whole of it. */
export interface CallSchedule {
  steps: readonly { start: number; end: number }[];
  /** How long the whole call took. Absent where a step was sent without its times. */
  tookMs?: number;
}

/** Where the times are not known, each step is given an equal turn. */
export function scheduleOf(call: readonly TopologyMessage[]): CallSchedule {
  const times = call.map(({ span }) => ({
    start: Date.parse(span.started_at ?? ''),
    end: Date.parse(span.ended_at ?? ''),
  }));
  const first = Math.min(...times.map(({ start }) => start));
  const tookMs = Math.max(...times.map(({ end }) => end)) - first;
  if (!(tookMs > 0)) {
    return { steps: call.map((_, at) => ({ start: at / call.length, end: (at + 1) / call.length })) };
  }
  return {
    steps: times.map(({ start, end }) => ({ start: (start - first) / tookMs, end: (end - first) / tookMs })),
    tookMs,
  };
}
