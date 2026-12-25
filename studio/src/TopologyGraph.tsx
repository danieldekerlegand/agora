/**
 * The graph — discovery's answer, drawn.
 *
 * Everything on screen here came out of {@link Topology}: nodes the KCB registry answered
 * with (plus whatever the host watched but discovery has never heard of), and edges typed by
 * what somebody else already decided — the internal/external split off the discovery index,
 * the capability and plane off the registry's path-finding, the transport off the address the
 * far end published. This component computes no classification of its own. It is a projection
 * of a value into elements, and re-rendering it with the next answer is the whole update path.
 *
 * Nothing here acts on the fabric: an advertised capability name is a label, and an address is
 * where a *peer* would dial (ADR-0001 decisions 3 and 7). Selecting a participant only changes
 * what this page shows, and a host that does not ask for that gets no control at all.
 *
 * The vocabulary stays the shell's — participants and connections — because a node *is* a
 * participant and an edge *is* a connection, only with what discovery knows attached. The lines
 * are drawn for the eye, and listed in words for anyone who cannot see them.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { useMessageAnimation } from './MessageViewer.tsx';
import { StatusIcon } from './StatusIcon.tsx';
import { labelOf } from './backbone.ts';
import type { ConnectionStatus } from './connection.ts';
import { counted, namesIn, STATUS_WORDS } from './format.ts';
import { CallTimeline, Replay } from './CallTimeline.tsx';
import { Identity, Name } from './Identity.tsx';
import { connectionKey, type ConnectionRecord } from './history.ts';
import { layoutOf, pathOf, pointAlong, type Curve, type MapLayout } from './layout.ts';
import { hasFailed, messageId, scheduleOf, type TopologyMessage } from './messages.ts';
import type { Topology, TopologyEdge, TopologyNode } from './topology.ts';

export interface TopologyGraphProps {
  /** The picture to draw. Whatever the last pass over discovery returned — never state. */
  topology: Topology;
  /** How each connection is doing, to colour its line and mark its far end. */
  connections?: readonly ConnectionRecord[];
  /** The exchanges to play along the lines. */
  spans?: readonly ExchangeRecord[] | null;
  /** One whole call, step by step, to pick out and replay. */
  call?: readonly TopologyMessage[];
  /** The step of that call being read. */
  message?: TopologyMessage | null;
  /** How many calls failed on each connection, by `connectionKey`, to mark while nothing is selected. */
  failures?: ReadonlyMap<string, number>;
  /** The participant whose own connections are picked out. */
  selected?: string | null;
  onSelect?: (identity: string | null) => void;
}

/** The statuses worth drawing attention to, worst first. */
const WORST: readonly ConnectionStatus[] = ['down', 'degraded', 'up', 'unknown', 'unwatchable'];

/** What the marks on the map mean. */
/** Past this many connections, what is on the lines is kept for the ones picked out. */
const CROWDED = 12;

const KEY: readonly ConnectionStatus[] = ['up', 'degraded', 'down', 'unknown'];

export function TopologyGraph({
  topology,
  connections = [],
  spans = null,
  call = [],
  message = null,
  failures,
  selected = null,
  onSelect,
}: TopologyGraphProps) {
  const { nodes, edges } = topology;
  const [canvas, room] = useRoom();
  const layout = useMemo(() => layoutOf(topology, room.width, room.height), [topology, room]);
  const { zoom, zoomed, by, fit } = useZoom(room, layout);
  const routes = useMemo(
    () => new Map(edges.map((edge, at) => [connectionKey(edge), layout.routes[at]!])),
    [edges, layout],
  );
  const statuses = new Map(connections.map(({ key, health }) => [key, health.status]));
  const statusOf = (identity: string): ConnectionStatus | undefined => {
    const seen = connections.filter(({ to }) => to === identity).map(({ health }) => health.status);
    return WORST.find((status) => seen.includes(status));
  };
  const chosen = nodes.find(({ identity }) => identity === selected);
  const steps = new Map<string, { at: number[]; failed: boolean }>();
  call.forEach(({ edge, span }, at) => {
    const before = steps.get(connectionKey(edge)) ?? { at: [], failed: false };
    steps.set(connectionKey(edge), {
      at: [...before.at, at + 1],
      failed: before.failed || hasFailed(span),
    });
  });
  // The map's marks are how things are now, and a call is how they were.
  const failingSince = [
    ...new Set(
      call
        .filter(({ edge, span }) => span.status === 'ok' && statuses.get(connectionKey(edge)) === 'down')
        .map(({ edge }) => namesIn(topology)(edge.to)),
    ),
  ];
  const callKey = call.map(({ span }) => messageId(span)).join();
  const schedule = scheduleOf(call);
  const began = useMemo(() => performance.now(), [callKey]);
  const [only, setOnly] = useState<ConnectionStatus | null>(null);
  const countOf = (status: ConnectionStatus) =>
    [...statuses.values()].filter((each) => each === status).length;
  // A status is picked out only while nothing else is, and while there is any of it.
  const idle = !chosen && call.length === 0;
  const marked = idle ? failures : undefined;
  const wanted = !idle || marked || !only || countOf(only) === 0 ? null : only;
  const focused = chosen !== undefined || call.length > 0 || wanted !== null || marked !== undefined;
  const isNear = (edge: TopologyEdge): boolean =>
    steps.has(connectionKey(edge)) ||
    marked?.has(connectionKey(edge)) ||
    (wanted !== null && statuses.get(connectionKey(edge)) === wanted) ||
    (chosen !== undefined && (edge.from === chosen.identity || edge.to === chosen.identity));
  const near = new Set([chosen?.identity, ...edges.filter(isNear).flatMap(({ from, to }) => [from, to])]);
  const calls = (identity: string, end: 'from' | 'to') =>
    edges.filter((edge) => edge[end] === identity).length;

  return (
    <section className="studio-panel studio-graph" id="studio-map" aria-labelledby="studio-map-title">
      <div className="studio-panel-head">
        <h2 id="studio-map-title">Map</h2>
        <p className="studio-counts">
          {counted(nodes.length, 'participant')} · {counted(edges.length, 'connection')}
        </p>
        {onSelect && zoomed ? (
          <div className="studio-zoom" role="group" aria-label="map zoom">
            <button type="button" aria-label="Zoom out" disabled={zoom <= ZOOM.min} onClick={() => by(-0.2)}>
              −
            </button>
            <button type="button" aria-label="Zoom in" disabled={zoom >= 1} onClick={() => by(0.2)}>
              +
            </button>
            <button type="button" className="studio-fit" onClick={fit}>
              Fit
            </button>
          </div>
        ) : null}
      </div>

      <div className="studio-canvas" ref={canvas}>
        <div
          className={[
            'studio-drawing',
            layout.compact ? 'studio-compact' : '',
            layout.narrow ? 'studio-narrow' : '',
            edges.length > CROWDED ? 'studio-crowded' : '',
          ].join(' ')}
          style={{ width: layout.width, height: layout.height, zoom }}
        >
          <svg className="studio-lines" width={layout.width} height={layout.height} aria-hidden="true">
            <defs>
              {(['rest', 'near', 'degraded', 'down', 'failed'] as const).map((status) => (
                <marker
                  key={status}
                  id={`studio-arrow-${status}`}
                  className={`studio-line-${status}`}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="8"
                  markerHeight="8"
                  markerUnits="userSpaceOnUse"
                  orient="auto"
                >
                  <path d="M0 0 8 4 0 8z" />
                </marker>
              ))}
            </defs>
            {edges.map((edge) => {
              const key = connectionKey(edge);
              const status = statuses.get(key);
              const unwell = status === 'down' || status === 'degraded' ? status : 'rest';
              const look = marked?.has(key) ? 'failed' : unwell;
              const picked = isNear(edge);
              return (
                <path
                  key={key}
                  className={`studio-line studio-line-${look}`}
                  data-faded={focused && !picked}
                  data-near={picked}
                  d={pathOf(routes.get(key) ?? [])}
                  markerEnd={`url(#studio-arrow-${picked && look === 'rest' ? 'near' : look})`}
                />
              );
            })}
            {call.length > 0 ? (
              <Replay
                call={call}
                schedule={schedule}
                began={began}
                routes={call.map(({ edge }) => routes.get(connectionKey(edge)) ?? [])}
              />
            ) : null}
            <Packets
              topology={topology}
              spans={spans}
              routes={routes}
              hidden={call.length > 0 || marked !== undefined}
            />
          </svg>

          {edges.map((edge) => {
            const key = connectionKey(edge);
            const step = steps.get(key);
            const failed = marked?.get(key);
            const plain = layout.narrow || (edges.length > CROWDED && !isNear(edge)) ? undefined : edge.transport;
            const text = step ? step.at.join(', ') : failed !== undefined ? String(failed) : plain;
            if (!text) return null;
            // Nearer the end that has fewer lines, where it is clear which one it is on.
            const share = calls(edge.from, 'from') >= calls(edge.to, 'to') ? 0.66 : 0.34;
            const { x, y } = pointAlong(routes.get(key) ?? [], share);
            return (
              <span
                key={key}
                className={step || failed !== undefined ? 'studio-line-label studio-line-step' : 'studio-line-label'}
                aria-hidden="true"
                data-failed={step ? step.failed : failed !== undefined}
                data-faded={focused && !isNear(edge)}
                style={{ left: x, top: y }}
              >
                {text}
              </span>
            );
          })}

          <ul aria-label="participants">
            {nodes.map((node) => {
              const { x, y } = layout.cards.get(node.identity)!;
              const card = <NodeCard node={node} status={statusOf(node.identity)} />;
              const picked = node.identity === selected;
              return (
                <li
                  key={node.identity}
                  className="studio-node"
                  data-faded={focused && !near.has(node.identity)}
                  style={{ left: x, top: y, ...layout.card }}
                >
                  {onSelect ? (
                    <button
                      type="button"
                      className="studio-card"
                      aria-pressed={picked}
                      onClick={() => onSelect(picked ? null : node.identity)}
                    >
                      {card}
                    </button>
                  ) : (
                    <div className="studio-card">{card}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {edges.length === 0 ? (
        <p className="studio-hidden">none observed</p>
      ) : (
        <ul className="studio-hidden" aria-label="connections">
          {edges.map((edge) => (
            <li key={connectionKey(edge)}>
              <EdgeWords edge={edge} />
            </li>
          ))}
        </ul>
      )}

      {onSelect ? (
        <div className="studio-strip">
          {call.length > 0 ? (
            <>
              <CallTimeline call={call} schedule={schedule} began={began} selected={message} />
              {failingSince.length > 0 ? (
                <p className="studio-note">
                  This call was answered by {failingSince.join(' and ')}, which has gone down since.
                </p>
              ) : null}
            </>
          ) : chosen ? (
            <Chosen node={chosen} topology={topology} onClose={() => onSelect(null)} />
          ) : (
            <>
              <p className="studio-note">
                {marked
                  ? 'Each number is how many calls failed or were refused on that connection.'
                  : 'Select a participant to see what it offers and who it talks to.'}
                {edges.length > 0 && statuses.size > 0 && countOf('unknown') === statuses.size ? (
                  <>
                    {' '}
                    Nothing is checking the connections yet: <MonitorHelp />.
                  </>
                ) : null}
              </p>
              <ul className="studio-key" aria-label="key">
                {KEY.map((status) => (
                  <li key={status}>
                    {(status === 'down' || status === 'degraded') && countOf(status) > 0 ? (
                      <button
                        type="button"
                        aria-pressed={wanted === status}
                        onClick={() => setOnly(only === status ? null : status)}
                      >
                        <StatusIcon status={status} /> {STATUS_WORDS[status]} {countOf(status)}{' '}
                        <span className="studio-hidden">on the map</span>
                      </button>
                    ) : (
                      <>
                        <StatusIcon status={status} /> {STATUS_WORDS[status]}
                      </>
                    )}
                  </li>
                ))}
                <li>
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <circle className="studio-packet" cx="6" cy="6" r="5" />
                  </svg>{' '}
                  a message
                </li>
                <li>no mark: never called</li>
              </ul>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Where to read how a host has the connections checked. */
export function MonitorHelp() {
  return (
    <a href="https://github.com/danieldekerlegand/agora/tree/main/studio#readme">
      how to have them checked
    </a>
  );
}

/**
 * The messages in flight, each a dot on the line it is travelling. It stays on the page while hidden:
 * put back, it would take every message it is given for one that has just arrived.
 */
function Packets({
  topology,
  spans,
  routes,
  hidden,
}: Pick<TopologyGraphProps, 'topology' | 'spans'> & {
  routes: ReadonlyMap<string, readonly Curve[]>;
  hidden: boolean;
}) {
  const animations = useMessageAnimation(spans, topology);
  if (hidden) return null;
  return animations.map(({ message, progress }, index) => {
    const route = routes.get(connectionKey(message.edge));
    if (!route) return null;
    const { x, y } = pointAlong(route, progress);
    const failed = hasFailed(message.span);
    return (
      <circle
        key={messageId(message.span) ?? `message-${index}`}
        className={failed ? 'studio-packet studio-packet-failed' : 'studio-packet'}
        data-progress={progress}
        cx={x}
        cy={y}
        r={5}
      />
    );
  });
}

/** The room there is to draw in, followed as the page is resized. */
function useRoom() {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 800, height: 0 });
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      // Out of sight it has no size, and keeps the one it had.
      if (!entry || entry.contentRect.width === 0) return;
      const [width, height] = [Math.floor(entry.contentRect.width), entry.contentRect.height];
      setRoom((before) => (before.width === width && before.height === height ? before : { width, height }));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, room] as const;
}

/** How small the map may be drawn: any smaller and no name on it can be read. */
const ZOOM = { min: 0.4 };

/** A map too big for its room opens drawn smaller, so that all of it is in view. */
function useZoom(room: { width: number; height: number }, { width, height }: MapLayout) {
  const [chosen, setChosen] = useState<number | null>(null);
  const whole = Math.max(ZOOM.min, Math.min(1, room.width / width, (room.height || Infinity) / height));
  const zoom = chosen ?? whole;
  const by = (step: number) => setChosen(Math.min(1, Math.max(ZOOM.min, zoom + step)));
  return { zoom, zoomed: whole < 0.95, by, fit: () => setChosen(null) };
}

/**
 * One participant: what to call it, who it is, and what discovery could say about it.
 *
 * `discovered` versus `observed` is the honest difference between a manifest the registry
 * indexed and a peer the host merely saw traffic with, and `unreachable` reports a provider
 * that is indexed but published no endpoint — indexed and undialable is a real state, not an
 * error to hide. The operator's own `unwatchable` replaces it: that peer was never meant to be
 * reachable from here. Aliases are the identities the KINP resolver folded into this one; showing
 * them is what keeps a merge legible instead of looking like a participant went missing.
 */
function NodeCard({ node, status }: { node: TopologyNode; status: ConnectionStatus | undefined }) {
  const label = labelOf(node);
  const state = stateOf(node);
  return (
    <>
      <span className="studio-card-name">
        {status ? <StatusIcon status={status} /> : null}
        <Name>{label}</Name>
        {status ? <span className="studio-hidden">, {STATUS_WORDS[status]}</span> : null}
      </span>{' '}
      <span className="studio-card-more">
        {state ? (
          <>
            <span className="state">{state}</span>
            <span className="studio-hidden"> {node.identity}</span>
          </>
        ) : node.identity === label ? null : (
          <Identity>{node.identity}</Identity>
        )}
      </span>
      <span className="studio-hidden">
        {' '}
        {node.discovered ? 'discovered' : 'observed'}
        {node.capabilities?.length ? ` ${node.capabilities.join(' · ')}` : ''}
        {node.aliases?.length ? ` also ${node.aliases.join(' · ')}` : ''}
      </span>
    </>
  );
}

function stateOf(node: TopologyNode): string | undefined {
  if (node.expected === 'unwatchable') return 'unwatchable by design';
  return node.discovered && !node.reachable ? 'unreachable' : undefined;
}

/** What is known about the selected participant, under the map it was selected on. */
function Chosen({
  node,
  topology,
  onClose,
}: {
  node: TopologyNode;
  topology: Topology;
  onClose: () => void;
}) {
  const name = namesIn(topology);
  const listed = (identities: string[]) => [...new Set(identities)].map(name).join(', ');
  const callers = topology.edges.filter(({ to }) => to === node.identity).map(({ from }) => from);
  const called = topology.edges.filter(({ from }) => from === node.identity).map(({ to }) => to);
  const addresses = Object.values(node.address.endpoints ?? {});
  return (
    <section className="studio-chosen" aria-label="selected participant">
      <div className="studio-chosen-head">
        <h3>{labelOf(node)}</h3>
        <Identity>{node.identity}</Identity>
        <a href="#studio-participants">Read its documents</a>
        <button type="button" className="studio-close" aria-label="Clear selection" onClick={onClose}>
          ×
        </button>
      </div>
      <dl>
        <Fact name="Offers">{node.capabilities?.join(', ') || 'nothing stated'}</Fact>
        <Fact name="Called by">{listed(callers) || 'nobody seen'}</Fact>
        <Fact name="Calls">{listed(called) || 'nobody seen'}</Fact>
        <Fact name="Address">{addresses[0] ?? 'none published'}</Fact>
        <Fact name="Known from">
          {node.discovered ? 'the discovery registry' : 'your own configuration'}
          {node.aliases?.length ? `, with ${counted(node.aliases.length, 'other name')}` : ''}
        </Fact>
      </dl>
    </section>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * One MCP/A2A connection in words: which transport the pair speaks, whether it stays inside the
 * discovered fabric, the capability the far end serves for this hop, and the plane they hand off
 * on — the last two present only when the link came out of the registry's own path-finding.
 */
function EdgeWords({ edge }: { edge: TopologyEdge }) {
  const { from, to, transport, scope, capability, plane, crossPlane } = edge;
  const typing = [transport, scope, capability, plane, crossPlane ? 'cross-plane' : undefined];
  return `${from} → ${to} ${typing.filter(Boolean).join(' ')}`;
}
