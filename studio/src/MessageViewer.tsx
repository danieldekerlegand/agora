import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { correlationOf, durationMs as exchangeDurationMs, type ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { messagesOnTopology, type TopologyMessage } from './messages.ts';
import type { Topology } from './topology.ts';

const wallClock = () => Date.now();
const EMPTY_SPANS: readonly ExchangeRecord[] = [];

export interface MessageAnimation {
  message: TopologyMessage;
  progress: number;
}

export interface MessageAnimatorOptions {
  durationMs?: number;
}

interface ActiveMessage {
  message: TopologyMessage;
  startedAt: number;
}

export class MessageAnimator {
  private readonly durationMs: number;
  private readonly active = new Map<string, ActiveMessage>();
  private sequence = 0;
  private readonly seenIds = new Set<string>();
  private readonly seenSpans = new WeakSet<object>();

  constructor(
    /** The graph new messages are placed on. Replacing it replays nothing already seen. */
    public topology: Topology,
    options: MessageAnimatorOptions = {},
  ) {
    this.durationMs = Math.max(1, options.durationMs ?? 1000);
  }

  accept(spans: readonly ExchangeRecord[] | null | undefined, startedAt: number): void {
    if (!spans) return; // Nothing was read, which is not a reading of nothing.
    // Remember only what the host still supplies, or a long-lived page would remember every message.
    const supplied = new Set(spans.map(correlationOf));
    for (const id of this.seenIds) if (!supplied.has(id)) this.seenIds.delete(id);
    const projection = messagesOnTopology(spans, this.topology);
    for (const message of projection.messages) {
      const span = message.span as object;
      const id = correlationOf(message.span);
      if (id ? this.seenIds.has(id) : this.seenSpans.has(span)) continue;
      if (id) this.seenIds.add(id);
      else this.seenSpans.add(span);
      this.active.set(id ?? `message-${this.sequence++}`, { message, startedAt });
    }
  }

  snapshot(now: number): MessageAnimation[] {
    const result: MessageAnimation[] = [];
    for (const [key, active] of this.active) {
      const progress = Math.min(1, Math.max(0, (now - active.startedAt) / this.durationMs));
      if (progress >= 1) this.active.delete(key);
      else result.push({ message: active.message, progress });
    }
    return result;
  }
}

export interface MessageViewerProps {
  topology: Topology;
  spans?: readonly ExchangeRecord[] | null;
  durationMs?: number;
  now?: () => number;
}

type InspectableSpan = ExchangeRecord & {
  /** Payload is optional because the reader preserves only fields emitted by telemetry. */
  payload?: unknown;
};

function payloadOf(span: ExchangeRecord): unknown {
  return (span as InspectableSpan).payload;
}

function payloadText(payload: unknown): string {
  if (payload === undefined) return 'payload not included in telemetry';
  if (typeof payload === 'string') return payload;
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return 'payload could not be displayed';
  }
}

function MessageInspector({ message }: { message: TopologyMessage }) {
  const { edge, span } = message;
  return (
    <aside className="studio-message-inspector" aria-label="message payload inspector">
      <h3>selected message</h3>
      <dl>
        <div>
          <dt>direction</dt>
          <dd>{edge.from} → {edge.to}</dd>
        </div>
        <div>
          <dt>transport</dt>
          <dd>{edge.transport ?? 'not reported'}</dd>
        </div>
        <div>
          <dt>timing</dt>
          <dd>
            {span.started_at ?? 'start not reported'}
            {exchangeDurationMs(span) === undefined ? '' : ` · ${exchangeDurationMs(span)}ms`}
          </dd>
        </div>
        <div>
          <dt>payload</dt>
          <dd><pre>{payloadText(payloadOf(span))}</pre></dd>
        </div>
      </dl>
    </aside>
  );
}

export function useMessageAnimation(
  spans: readonly ExchangeRecord[] | null | undefined,
  topology: Topology,
  options: MessageAnimatorOptions & { now?: () => number } = {},
): MessageAnimation[] {
  const clockRef = useRef(options.now ?? wallClock);
  clockRef.current = options.now ?? wallClock;
  const readNow = useCallback(() => clockRef.current(), []);
  const animator = useMemo(
    () => new MessageAnimator(topology, options),
    // Not `topology`: a new graph would forget what has already been played.
    [options.durationMs],
  );
  const [animations, setAnimations] = useState<MessageAnimation[]>([]);

  useEffect(() => {
    animator.topology = topology;
    animator.accept(spans, readNow());
    setAnimations(animator.snapshot(readNow()));
  }, [animator, topology, spans, readNow]);

  useEffect(() => {
    if (animations.length === 0) return undefined;
    const timer = setInterval(() => setAnimations(animator.snapshot(readNow())), 16);
    return () => clearInterval(timer);
  }, [animator, animations.length, readNow]);

  return animations;
}

export function MessageViewer({
  topology,
  spans = EMPTY_SPANS,
  durationMs,
  now,
}: MessageViewerProps) {
  const options: MessageAnimatorOptions & { now?: () => number } = {};
  if (durationMs !== undefined) options.durationMs = durationMs;
  if (now !== undefined) options.now = now;
  const animations = useMessageAnimation(spans, topology, options);
  const [selected, setSelected] = useState<TopologyMessage | null>(null);

  return (
    <section className="studio-messages" aria-label="message flow">
      <h2>message flow</h2>
      {animations.length === 0 ? (
        <p className="studio-none">no messages in flight</p>
      ) : (
        <ul aria-live="polite">
          {animations.map(({ message, progress }, index) => (
            <li
              className="studio-message"
              data-edge={`${message.edge.from}→${message.edge.to}`}
              data-progress={progress}
              key={correlationOf(message.span) ?? `message-${index}`}
            >
              <button
                type="button"
                className="studio-message-select"
                aria-label={`inspect message ${correlationOf(message.span) ?? index + 1}`}
                onClick={() => setSelected(message)}
              >
                <span
                  className="studio-message-packet"
                  style={{ left: `${progress * 100}%` }}
                />
                <span className="identity">{message.edge.from}</span> →{' '}
                <span className="identity">{message.edge.to}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected ? <MessageInspector message={selected} /> : null}
    </section>
  );
}
