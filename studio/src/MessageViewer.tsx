import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { correlationOf, durationMs as exchangeDurationMs, type ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { clockTime, exactTime, namesIn, took } from './format.ts';
import { Name } from './Identity.tsx';
import { StatusIcon } from './StatusIcon.tsx';
import { hasFailed,
  isSameMessage,
  messageId,
  messagesOnTopology,
  wholeCall,
  type TopologyMessage,
} from './messages.ts';
import type { Topology } from './topology.ts';

const wallClock = () => Date.now();
/** How many messages the list goes back. */
const LISTED = 50;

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
    const supplied = new Set(spans.map(messageId));
    for (const id of this.seenIds) if (!supplied.has(id)) this.seenIds.delete(id);
    // A backlog plays its newest on each connection, not all of it at once.
    const newest = new Map<TopologyMessage['edge'], TopologyMessage>();
    for (const message of messagesOnTopology(spans, this.topology).messages) {
      const span = message.span as object;
      const id = messageId(message.span);
      if (id ? this.seenIds.has(id) : this.seenSpans.has(span)) continue;
      if (id) this.seenIds.add(id);
      else this.seenSpans.add(span);
      newest.set(message.edge, message);
    }
    for (const message of newest.values()) {
      const id = messageId(message.span) ?? `message-${this.sequence++}`;
      this.active.set(id, { message, startedAt });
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
  /** The message to show in full, where the host follows it. Otherwise the list keeps its own. */
  selected?: TopologyMessage | null;
  onSelect?: (message: TopologyMessage | null) => void;
  /** Whether to list only what failed or was refused. */
  failedOnly?: boolean;
  onFailedOnly?: (only: boolean) => void;
}

/** Past this many characters no row has both names on one line, so that all rows look alike. */
const LONG = 28;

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

/** How it ended, for one that did not simply succeed. */
function Outcome({ of: { status } }: { of: ExchangeRecord }) {
  if (status === 'ok') return null;
  return (
    <>
      <span className={`studio-outcome studio-outcome-${status}`}>
        <StatusIcon status={status === 'unknown' ? 'unknown' : 'down'} /> {status}
      </span>{' '}
    </>
  );
}

function MessageInspector({
  message,
  steps,
  name,
  onSelect,
}: {
  message: TopologyMessage;
  /** Everything called for the same request, this message included. */
  steps: readonly TopologyMessage[];
  name: (identity: string) => string;
  onSelect: (message: TopologyMessage | null) => void;
}) {
  const { edge, span } = message;
  const duration = exchangeDurationMs(span);
  return (
    <aside className="studio-message-inspector" aria-label="message payload inspector">
      <div className="studio-chosen-head">
        <h3>
          {name(edge.from)} → {name(edge.to)}
        </h3>
        <button type="button" className="studio-close" aria-label="Close message" onClick={() => onSelect(null)}>
          ×
        </button>
      </div>
      {hasFailed(span) ? (
        <p className="studio-failure">
          <Outcome of={span} />
          {span.status_detail ?? 'It did not say why.'}
        </p>
      ) : null}
      {steps.length > 1 ? (
        <ol className="studio-steps" aria-label="the whole call">
          {steps.map((step, at) => {
            const taken = exchangeDurationMs(step.span);
            return (
              <li key={messageId(step.span) ?? at}>
                <button
                  type="button"
                  aria-current={isSameMessage(step, message) ? 'step' : undefined}
                  onClick={() => onSelect(step)}
                >
                  <span className="studio-step">{at + 1}</span>{' '}
                  <span>
                    {name(step.edge.from)} → {name(step.edge.to)}
                  </span>{' '}
                  <span className="studio-number">
                    <Outcome of={step.span} />
                    {taken === undefined ? '' : took(taken)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
      <dl>
        <Fact name="Asked for">{span.capability?.name ?? 'not reported'}</Fact>
        {hasFailed(span) ? null : (
          <Fact name="Outcome">
            {span.status}
            {span.status_detail ? `: ${span.status_detail}` : ''}
          </Fact>
        )}
        <Fact name="Took">{duration === undefined ? 'not reported' : took(duration)}</Fact>
        <Fact name="Protocol">{edge.transport ?? 'not reported'}</Fact>
        <Fact name="Started">
          <time title={span.started_at}>{exactTime(span.started_at)}</time>
        </Fact>
        <Fact name="Trace">
          <span className="identity">{correlationOf(span) ?? 'not reported'}</span>
        </Fact>
        <Fact name="Payload" wide={payloadOf(span) !== undefined}>
          {payloadOf(span) === undefined ? (
            'not included in telemetry'
          ) : (
            <pre tabIndex={0}>{payloadText(payloadOf(span))}</pre>
          )}
        </Fact>
      </dl>
    </aside>
  );
}

function Fact({ name, wide, children }: { name: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'studio-wide' : undefined}>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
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

/**
 * What crossed the fabric, newest first.
 *
 * The list holds still while somebody points at it or tabs through it: a row that moves away as it
 * is clicked cannot be read.
 */
export function MessageViewer({
  topology,
  spans,
  selected: given,
  onSelect,
  failedOnly = false,
  onFailedOnly,
}: MessageViewerProps) {
  const { messages } = messagesOnTopology(spans, topology);
  const failures = messages.filter(({ span }) => hasFailed(span));
  const latest = (failedOnly ? failures : messages).slice(-LISTED).reverse();
  const [held, setHeld] = useState<readonly TopologyMessage[] | null>(null);
  const [own, setOwn] = useState<TopologyMessage | null>(null);
  const selected = given === undefined ? own : given;
  const select = (message: TopologyMessage | null) => {
    setOwn(message);
    onSelect?.(message);
  };
  const name = namesIn(topology);
  // A list held still is let go when a different one is asked for.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    setHeld(null);
    if (list.current) list.current.scrollTop = 0;
  }, [failedOnly]);
  useEffect(() => {
    if (selected) list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);

  const shown = held ?? latest;
  const reached = latest.findIndex((message) => isSameMessage(message, shown[0]));
  const stacked = shown.some(({ edge }) => `${name(edge.from)}${name(edge.to)}`.length > LONG);
  const missed = reached < 0 ? latest.length : reached;
  const hold = () => setHeld((before) => before ?? latest);

  return (
    <section
      className="studio-panel studio-messages"
      id="studio-messages"
      aria-label="message flow"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(null);
      }}
    >
      <div className="studio-panel-head">
        <h2>Messages</h2>
        {held ? (
          <p className="studio-held">Paused{missed > 0 ? ` · ${missed} new` : ''}</p>
        ) : null}
        {onFailedOnly && failures.length > 0 ? (
          <button
            type="button"
            className="studio-button studio-failed-only"
            aria-pressed={failedOnly}
            onClick={() => onFailedOnly(!failedOnly)}
          >
            Failed {failures.length}
            {failedOnly ? <span aria-hidden="true"> ×</span> : null}
          </button>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <p className="studio-none">
          No messages yet. They appear here as your participants call each other.
        </p>
      ) : (
        <ul
          ref={list}
          className={stacked ? 'studio-stacked' : undefined}
          aria-label="messages, newest first"
          onPointerEnter={hold}
          onPointerLeave={(event) => {
            if (!event.currentTarget.contains(document.activeElement)) setHeld(null);
          }}
          onFocus={hold}
        >
          {shown.map((message, index) => {
            const { edge, span } = message;
            const duration = exchangeDurationMs(span);
            return (
              <li
                key={messageId(span) ?? `${span.started_at ?? 'message'}-${shown.length - index}`}
                data-edge={`${edge.from}→${edge.to}`}
              >
                <button
                  type="button"
                  className="studio-message"
                  aria-pressed={isSameMessage(message, selected)}
                  onClick={() => select(message)}
                >
                  <span className="studio-message-ends">
                    <Name>{name(edge.from)}</Name>{' '}
                    <span className="studio-to">
                      → <Name>{name(edge.to)}</Name>
                    </span>
                  </span>{' '}
                  <span className="studio-number">
                    {duration === undefined ? '' : took(duration)}
                  </span>{' '}
                  <span className="studio-message-what">
                    <Outcome of={span} />
                    <span className="identity">
                      {span.capability?.name ?? span.verb ?? 'message'}
                    </span>
                  </span>{' '}
                  <span className="studio-time">{clockTime(span.started_at)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {selected ? (
        <MessageInspector
          message={selected}
          steps={wholeCall(selected, messages)}
          name={name}
          onSelect={select}
        />
      ) : null}
    </section>
  );
}
