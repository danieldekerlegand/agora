import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ObservedSpan } from '../../console/src/kcs/spans.ts';
import { messagesOnTopology, type TopologyMessage } from './messages.ts';
import type { Topology } from './topology.ts';

const wallClock = () => Date.now();
const EMPTY_SPANS: readonly ObservedSpan[] = [];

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
    private readonly topology: Topology,
    options: MessageAnimatorOptions = {},
  ) {
    this.durationMs = Math.max(1, options.durationMs ?? 1000);
  }

  accept(spans: readonly ObservedSpan[] | null | undefined, startedAt: number): void {
    const projection = messagesOnTopology(spans, this.topology);
    for (const message of projection.messages) {
      const span = message.span as object;
      const id = message.span.id?.trim();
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
  spans?: readonly ObservedSpan[] | null;
  durationMs?: number;
  now?: () => number;
}

export function useMessageAnimation(
  spans: readonly ObservedSpan[] | null | undefined,
  topology: Topology,
  options: MessageAnimatorOptions & { now?: () => number } = {},
): MessageAnimation[] {
  const clockRef = useRef(options.now ?? wallClock);
  clockRef.current = options.now ?? wallClock;
  const readNow = useCallback(() => clockRef.current(), []);
  const animator = useMemo(
    () => new MessageAnimator(topology, options),
    [topology, options.durationMs],
  );
  const [animations, setAnimations] = useState<MessageAnimation[]>([]);

  useEffect(() => {
    animator.accept(spans, readNow());
    setAnimations(animator.snapshot(readNow()));
  }, [animator, spans, readNow]);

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
              key={`${message.span.id ?? 'message'}-${index}`}
            >
              <span
                className="studio-message-packet"
                style={{ transform: `translateX(${progress * 100}%)` }}
              />
              <span className="identity">{message.edge.from}</span> →{' '}
              <span className="identity">{message.edge.to}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
