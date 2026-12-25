/**
 * The stage — what the shell shows for a given fabric.
 *
 * Empty is the first thing anyone sees and a legitimate steady state, so it says so plainly:
 * zero participants, zero connections, and where a cast comes from. It is not a spinner and
 * not an error. Studio bundles no apps, no services and no connections, so an install nobody
 * has configured and nobody has pointed at a registry has genuinely nothing to draw.
 *
 * Anything else is three reads of one fabric: the topology graph — which connections exist —
 * the health panel beneath it — whether each far end answers, and for how long it has — and the spec
 * viewer under both — what each participant claims to be, in its own published words. A configured
 * cast and a discovered one are the same shape — a node is a participant, an edge is a
 * connection — so rather than two views competing to describe the fabric, a backbone with no
 * discovery behind it is projected into a graph of observed nodes and drawn by the same
 * component. Discovery's answer wins when there is one, because it is the live reading; the
 * configured cast is what Studio was *told*.
 *
 * Populated, it is still only a read: labels, identities, advertised capability names, and the
 * links the participants hold with each other. Nothing here dials anything — the capability
 * names are text on a page, not buttons, because Studio watches this fabric rather than
 * driving it (ADR-0001 decision 7). The controls on it choose what the page shows, and no more.
 */
import { useMemo, useState } from 'react';

import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { analyticsOf } from './analytics.ts';
import { Analytics, Capabilities } from './Analytics.tsx';
import { Connections } from './Connections.tsx';
import { CopyButton } from './CopyButton.tsx';
import { Json } from './Json.tsx';
import { MessageViewer } from './MessageViewer.tsx';
import { SpecViewer } from './SpecViewer.tsx';
import { TopologyGraph } from './TopologyGraph.tsx';
import type { Backbone } from './backbone.ts';
import { STUDIO_CONFIG_FORMAT } from './config.ts';
import { unwatchedConnections } from './connection.ts';
import { namesIn } from './format.ts';
import { connectionKey, trackConnections, type ConnectionRecord } from './history.ts';
import { hasFailed, messagesOnTopology, wholeCall, type TopologyMessage } from './messages.ts';
import { topologyOf, type Topology } from './topology.ts';

/** One view of the fabric, by the id of its main panel. */
export type View = 'studio-map' | 'studio-connections' | 'studio-participants';

export interface StageProps {
  /** The view to show. All of them, one under the other, where the host does not say. */
  view?: View;
  /** The picture to draw. Whatever was observed or configured — never anything from here. */
  backbone: Backbone;
  /**
   * Discovery's own answer, when the host has a registry to ask. Takes precedence over the
   * configured backbone: it is what is reachable *now*, re-read on every pass.
   */
  topology?: Topology;
  /**
   * How each connection is doing, as the last monitoring pass had it (`useConnections`). A
   * host that watches nothing passes none, and the panel reports every link as unwatched
   * rather than assuming it is up.
   */
  connections?: readonly ConnectionRecord[];
  /**
   * The AgentCards the host read from the participants themselves, by identity — what the spec
   * viewer reads alongside whatever discovery indexed. Studio reads none of its own.
   */
  cards?: Readonly<Record<string, unknown>>;
  /** Emitted KCS telemetry supplied by the host; Studio never opens a transport to obtain it. */
  spans?: readonly ExchangeRecord[] | null;
}

export function Stage({ view, backbone, topology, connections, cards = {}, spans = [] }: StageProps) {
  const graph = useMemo(() => graphOf(backbone, topology), [backbone, topology]);
  // One thing at a time: a participant, or a message and the call it was part of.
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState<TopologyMessage | null>(null);
  const [failedOnly, setFailedOnly] = useState(false);
  const { messages } = messagesOnTopology(spans, graph);
  const call = message ? wholeCall(message, messages) : [];
  const failures = messages.filter(({ span }) => hasFailed(span));
  const showFailed = failedOnly && failures.length > 0;
  const failedOn = new Map<string, number>();
  for (const { edge } of failures) {
    failedOn.set(connectionKey(edge), (failedOn.get(connectionKey(edge)) ?? 0) + 1);
  }
  const selectFailed = (only: boolean) => {
    setFailedOnly(only);
    setSelected(null);
    setMessage(null);
  };
  const selectParticipant = (identity: string | null) => {
    setSelected(identity);
    setMessage(null);
  };
  const selectMessage = (next: TopologyMessage | null) => {
    setMessage(next);
    if (next) setSelected(null);
  };

  if (graph.nodes.length === 0 && graph.edges.length === 0) {
    return (
      <div className="studio-empty" role="status">
        <svg viewBox="0 0 160 72" aria-hidden="true">
          <path d="M52 36C76 36 84 14 108 14M52 36c24 0 32 22 56 22" />
          <rect x="4" y="24" width="48" height="24" rx="6" />
          <rect x="108" y="2" width="48" height="24" rx="6" />
          <rect x="108" y="46" width="48" height="24" rx="6" />
        </svg>
        <h2>Nothing to show yet</h2>
        <p className="studio-hidden">0 participants · 0 connections</p>
        <p>
          Tell Studio which participants you run and which of them call each other. Put this in
          the page that loads Studio, above its script, with your own names. Then reload.
        </p>
        <div className="studio-code studio-code-framed">
          <p>
            In your page <CopyButton text={SAMPLE_CONFIG} what="the sample config" />
          </p>
          <pre tabIndex={0}>
            <Json text={SAMPLE_CONFIG} />
          </pre>
        </div>
      </div>
    );
  }

  const watching = watched(graph, connections);
  const figures = analyticsOf(spans, graph);
  // The other views stay on the page, so that a search or a selection is still there on return.
  const away = (id: View) => view !== undefined && view !== id;
  return (
    <>
      <div className="studio-view" hidden={away('studio-map')}>
        <Analytics
          figures={figures}
          connections={watching}
          spans={spans}
          failed={failures.length}
          onFailed={() => selectFailed(true)}
        />
        <div className={graph.nodes.length > MANY ? 'studio-live studio-live-tall' : 'studio-live'}>
          <TopologyGraph
            topology={graph}
            connections={watching}
            spans={spans}
            call={call}
            message={message}
            {...(showFailed ? { failures: failedOn } : {})}
            selected={selected}
            onSelect={selectParticipant}
          />
          <MessageViewer
            topology={graph}
            spans={spans}
            selected={message}
            onSelect={selectMessage}
            failedOnly={showFailed}
            onFailedOnly={selectFailed}
          />
        </div>
      </div>
      <div className="studio-view" hidden={away('studio-connections')}>
        <Connections connections={watching} traffic={figures.edges} name={namesIn(graph)} />
        <Capabilities usage={figures.capabilities} calls={figures.traffic.count} />
      </div>
      <div className="studio-view" hidden={away('studio-participants')}>
        <SpecViewer topology={graph} cards={cards} selected={selected} onSelect={selectParticipant} />
      </div>
    </>
  );
}

/** Past this many participants the map is given more of the page. */
const MANY = 12;

/** The smallest config that draws something. */
const SAMPLE_CONFIG = `<script type="application/json" id="studio-config">
{
  "format": "${STUDIO_CONFIG_FORMAT}",
  "participants": [
    { "identity": "mine:first", "label": "My first agent" },
    { "identity": "mine:second", "label": "My second agent" }
  ],
  "connections": [
    { "from": "mine:first", "to": "mine:second" }
  ]
}
</script>`;

/**
 * The health to report: what was watched, else the graph's own connections as unwatched.
 *
 * A host that handed in no readings has not told Studio its fabric is healthy — it has told it
 * nothing, and the panel says exactly that, one row per link the graph draws.
 */
function watched(
  graph: Topology,
  connections?: readonly ConnectionRecord[],
): readonly ConnectionRecord[] {
  if (connections?.length) return connections;
  return trackConnections(null, unwatchedConnections(graph));
}

/**
 * The graph to draw: discovery's answer when it found anything, else the configured cast.
 *
 * A discovery pass that answered with nobody falls back rather than blanking a cast the user
 * described — it emptied the *discovered* fabric, and it has no standing to erase what the
 * host says it is watching.
 */
function graphOf(backbone: Backbone, topology?: Topology): Topology {
  if (topology && (topology.nodes.length > 0 || topology.edges.length > 0)) return topology;
  return topologyOf({ observed: backbone });
}
