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
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { correlationOf } from '../../console/src/kcs/exchange.ts';
import { useMessageAnimation } from './MessageViewer.tsx';
import { StatusIcon } from './StatusIcon.tsx';
import { labelOf } from './backbone.ts';
import type { ConnectionStatus } from './connection.ts';
import { counted, namesIn } from './format.ts';
import { connectionKey, type ConnectionRecord } from './history.ts';
import { layoutOf, pathOf, pointAlong, type Curve, type MapLayout } from './layout.ts';
import type { Topology, TopologyEdge, TopologyNode } from './topology.ts';

export interface TopologyGraphProps {
  /** The picture to draw. Whatever the last pass over discovery returned — never state. */
  topology: Topology;
  /** How each connection is doing, to colour its line and mark its far end. */
  connections?: readonly ConnectionRecord[];
  /** The exchanges to play along the lines. */
  spans?: readonly ExchangeRecord[] | null;
  /** The participant whose own connections are picked out. */
  selected?: string | null;
  onSelect?: (identity: string | null) => void;
}

/** The statuses worth drawing attention to, worst first. */
const WORST: readonly ConnectionStatus[] = ['down', 'degraded', 'up', 'unknown', 'unwatchable'];

/** What the marks on the map mean. */
const KEY: readonly [ConnectionStatus, string][] = [
  ['up', 'answers'],
  ['degraded', 'answers with an error'],
  ['down', 'does not answer'],
  ['unknown', 'not watched'],
];

export function TopologyGraph({
  topology,
  connections = [],
  spans = null,
  selected = null,
  onSelect,
}: TopologyGraphProps) {
  const { nodes, edges } = topology;
  const [canvas, room] = useRoom();
  const layout = useMemo(() => layoutOf(topology, room.width), [topology, room.width]);
  const { zoom, zoomed, by } = useZoom(canvas, room, layout);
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
  const near = new Set(
    edges.flatMap(({ from, to }) => (from === selected || to === selected ? [from, to] : [])),
  );
  const faded = (...ends: string[]) => chosen !== undefined && !ends.includes(chosen.identity);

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
          </div>
        ) : null}
      </div>

      <div className="studio-canvas" ref={canvas}>
        <div className="studio-drawing" style={{ width: layout.width, height: layout.height, zoom }}>
          <svg className="studio-lines" width={layout.width} height={layout.height} aria-hidden="true">
            <defs>
              {(['rest', 'near', 'degraded', 'down'] as const).map((status) => (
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
              const look = status === 'down' || status === 'degraded' ? status : 'rest';
              const isNear = chosen !== undefined && !faded(edge.from, edge.to);
              return (
                <path
                  key={key}
                  className={`studio-line studio-line-${look}`}
                  data-faded={faded(edge.from, edge.to)}
                  data-near={isNear}
                  d={pathOf(routes.get(key) ?? [])}
                  markerEnd={`url(#studio-arrow-${isNear && look === 'rest' ? 'near' : look})`}
                />
              );
            })}
            <Packets topology={topology} spans={spans} routes={routes} />
          </svg>

          {edges.map((edge) => {
            const { x, y } = pointAlong(routes.get(connectionKey(edge)) ?? [], 0.5);
            return edge.transport ? (
              <span
                key={connectionKey(edge)}
                className="studio-line-label"
                aria-hidden="true"
                data-faded={faded(edge.from, edge.to)}
                style={{ left: x, top: y }}
              >
                {edge.transport}
              </span>
            ) : null;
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
                  data-faded={faded(node.identity) && !near.has(node.identity)}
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
          {chosen ? (
            <Chosen node={chosen} topology={topology} onClose={() => onSelect(null)} />
          ) : (
            <>
              <p className="studio-note">
                Select a participant to see what it offers and who it talks to.
              </p>
              <ul className="studio-key" aria-label="key">
                {KEY.map(([status, meaning]) => (
                  <li key={status}>
                    <StatusIcon status={status} /> {meaning}
                  </li>
                ))}
                <li>
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <circle className="studio-packet" cx="6" cy="6" r="5" />
                  </svg>{' '}
                  a message on its way
                </li>
              </ul>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** The messages in flight, each a dot on the line it is travelling. */
function Packets({
  topology,
  spans,
  routes,
}: Pick<TopologyGraphProps, 'topology' | 'spans'> & {
  routes: ReadonlyMap<string, readonly Curve[]>;
}) {
  const animations = useMessageAnimation(spans, topology);
  return animations.map(({ message, progress }, index) => {
    const route = routes.get(connectionKey(message.edge));
    if (!route) return null;
    const { x, y } = pointAlong(route, progress);
    const failed = message.span.status === 'failed' || message.span.status === 'refused';
    return (
      <circle
        key={correlationOf(message.span) ?? `message-${index}`}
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
  const [room, setRoom] = useState({ width: 800, height: Infinity });
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const [width, height] = [Math.floor(entry.contentRect.width), entry.contentRect.height];
      setRoom((before) => (before.width === width && before.height === height ? before : { width, height }));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, room] as const;
}

/** How small the map may be drawn, and how small it starts: any smaller is hard to read. */
const ZOOM = { min: 0.2, start: 0.6 };

/**
 * A map too big for its room is drawn smaller, down to what can still be read. Past that it opens
 * on the callers, and the rest is there to scroll to or to zoom out to.
 */
function useZoom(
  canvas: RefObject<HTMLDivElement | null>,
  room: { width: number; height: number },
  { width, height }: MapLayout,
) {
  const [chosen, setChosen] = useState<number | null>(null);
  const fit = Math.min(1, room.width / width, room.height / height);
  const zoom = chosen ?? Math.max(ZOOM.start, fit);
  useLayoutEffect(() => {
    const element = canvas.current;
    if (element) element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
  }, [canvas, zoom, height]);
  const by = (step: number) =>
    setChosen(Math.round(Math.min(1, Math.max(ZOOM.min, zoom + step)) * 10) / 10);
  return { zoom, zoomed: fit < 0.9, by };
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
        <span className="label" title={label}>
          {label}
        </span>
        {status ? <span className="studio-hidden"> {status}</span> : null}
      </span>{' '}
      <span className="studio-card-more" title={node.identity}>
        {state ? <span className="state">{state}</span> : null}
        <span className={state ? 'studio-hidden' : 'identity'}>
          {node.identity === label ? '' : node.identity}
        </span>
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
        <span className="identity">{node.identity}</span>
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
