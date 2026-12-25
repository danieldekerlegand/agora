/**
 * Per-connection monitoring — does its far end answer, and when it does not, what was said.
 *
 * The graph (`topology.ts`) says which MCP/A2A connections exist. This module says how each
 * one is *doing*, and it learns that the only way an observer is entitled to: by dialing the
 * far end at the address the far end itself published, directly, exactly as a peer on that
 * link would. Nothing is relayed. Studio never sits between two participants, never carries a
 * byte from one to the other, and has no verb here that could — a probe's request goes to one
 * address and its answer comes back to the prober, which is a *second* direct connection
 * beside the one being reported on, not a tap on it (ADR-0001 decisions 3 and 7).
 *
 * Four things follow, and they are the whole file:
 *
 * 1. **The dial is an argument.** {@link httpProbe} is handed the fetch, the way `topology.ts`
 *    is handed the discovery surface and `config.ts` is handed text. This area still opens no
 *    transport of its own; the host owns every socket, and a host that supplies no probe gets
 *    a graph whose connections are honestly reported as unobserved.
 * 2. **The opening leg is the protocol's, not a lookalike.** What "dial it" means per
 *    transport is the console's, by reference: `console/src/kcs/a2a-wire.ts` opens A2A with a
 *    GET of the peer's Agent Card, and `console/src/kcs/mcp-wire.ts` opens MCP with a JSON-RPC
 *    `initialize` carrying the official SDK's pinned {@link LATEST_PROTOCOL_VERSION}. Those
 *    first legs are what a probe replays — the same request production makes, so a green
 *    reading means the far end answers what production would ask it. {@link ProbeFetch} is
 *    likewise the console's `HttpFetch` seam (`console/src/kcs/http.ts`) narrowed to what a probe
 *    needs: structural, so the platform `fetch` satisfies it and a test satisfies it in ten lines.
 *    It is restated rather than imported for the reason `topology.ts` restates `Discovery` —
 *    the console is a private leaf app, not a library, and the shape is the contract.
 * 3. **Unobserved is a status, not a default.** A connection nobody probed reads `unknown`,
 *    never `up`. A monitor that reported silence as health would be the one thing worse than
 *    no monitor: the empty stage is honest, and so is an unprobed edge.
 * 4. **A reading is about the far end.** The probe dials `to`, from here. It cannot say whether
 *    `from` is running, so nothing in this area may present `up` as "this link carries traffic".
 */
import { endpointFor, transportOf, type ProviderAddress } from '@agora/sdk';
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';

import type { Topology, TopologyEdge, TopologyNode } from './topology.ts';

/**
 * How one connection is doing.
 *
 * `up` — the far end answered its own opening leg cleanly. `degraded` — it answered, but with
 * a refusal, an error status or a protocol-level error: somebody is there, and unwell. `down` — nothing came back at all.
 * `unknown` — nobody looked, or there was no address to look at. `unwatchable` — the operator said
 * it cannot be watched from here, so nobody was meant to look.
 */
export type ConnectionStatus = 'up' | 'degraded' | 'down' | 'unknown' | 'unwatchable';

/** Why there is no reading. Kept apart from the prose, because the log treats them differently. */
export type Unwatched =
  | 'not-probed'
  | 'no-address'
  | 'undialable'
  | 'no-reading'
  | 'by-design';

/** What one direct dial of a peer's own published address returned. */
export interface Observation {
  /** True when the far end answered at all, however unhappily. */
  answered: boolean;
  /** The status it answered with, when it answered one. */
  status?: number;
  /** Its own words: the refusal it gave, or the transport error that stopped the dial. */
  reason?: string;
  /** How long the round trip took, in milliseconds. */
  latencyMs?: number;
  /** When the dial started, on the host's clock (epoch ms). */
  at?: number;
}

/** A connection's health, as the last observation of it had it. */
export interface ConnectionHealth {
  status: ConnectionStatus;
  /** Why it reads that way — the far end's own words wherever there are any. */
  detail?: string;
  /** The round trip that produced this reading. */
  latencyMs?: number;
  /** When the reading was taken (epoch ms). */
  at?: number;
  /** Set when nobody looked, and says why not. */
  unwatched?: Unwatched;
}

/** An edge, plus how the connection it describes is doing. */
export interface MonitoredEdge extends TopologyEdge {
  health: ConnectionHealth;
  /** Where the far end was dialed for this reading. Absent when it was not dialed. */
  link?: DirectLink;
}

/** The graph with every connection's health attached. Same nodes, same edge order. */
export interface MonitoredTopology {
  nodes: TopologyNode[];
  edges: MonitoredEdge[];
}

/**
 * Where a peer dials for one connection — the far end's own URL, and what it is spoken over.
 *
 * Always the *far* end's published address, never a route through Studio and never anything
 * derived from the near end. The transport is the SDK's projection (`transportOf`), so the
 * naming is the one the whole tree shares.
 */
export interface DirectLink {
  /** The far end's identity, so an observation is attributable. */
  identity: string;
  /** The address it published for this transport. Verbatim; nothing is invented. */
  endpoint: string;
  /** The name it was published under — `mcp`, `a2a`, or whatever else the provider serves. */
  transport?: string;
  /** The identity that address was published under, where the resolver has since renamed it. */
  publishedAs?: string;
}

/**
 * The seam that observes one link: given where a peer would dial, say what came back.
 *
 * A probe that returns `undefined` observed nothing, which reads `unknown` — that is how a
 * host says "I do not watch this one" without having to lie about it.
 */
export type ConnectionProbe = (
  link: DirectLink,
  edge: TopologyEdge,
) => Promise<Observation | undefined> | Observation | undefined;

/** How the graph's connections are watched: with what, and against whose clock. */
export interface MonitorOptions {
  /** The probe to run per connection. Without one, every connection reads `unknown`. */
  probe?: ConnectionProbe | null;
}

/** What a monitor says when it had no reading, and why it had none. */
const UNPROBED = 'not probed';
const NO_ADDRESS = 'it publishes no address, so nothing can check it';
const UNDIALABLE = 'the far end publishes no address studio can dial';
const NO_READING = 'the probe returned no reading';
const BY_DESIGN = 'by design';

/**
 * The status one observation implies.
 *
 * The split that matters is *answered* versus *not*: a far end that
 * answered at all is there, however unhappy the answer, so a refusal or a 5xx is `degraded` and only
 * silence is `down`. A protocol-level error at HTTP 200 — a JSON-RPC `error` envelope, which is
 * how MCP refuses — counts as unhappy too, or every MCP refusal would read as health.
 */
export function statusOf(observation?: Observation | null): ConnectionStatus {
  if (!observation) return 'unknown';
  if (!observation.answered) return 'down';
  if (observation.reason !== undefined && observation.reason !== '') return 'degraded';
  const status = observation.status;
  if (status !== undefined && (status < 200 || status >= 400)) return 'degraded';
  return 'up';
}

/** One observation as a health reading — the status it implies, plus what it reported. */
export function healthOf(observation?: Observation | null): ConnectionHealth {
  if (!observation) return { status: 'unknown', detail: UNPROBED, unwatched: 'not-probed' };

  const health: ConnectionHealth = { status: statusOf(observation) };
  const detail = detailOf(observation);
  if (detail !== undefined) health.detail = detail;
  if (observation.latencyMs !== undefined) health.latencyMs = observation.latencyMs;
  if (observation.at !== undefined) health.at = observation.at;
  return health;
}

/**
 * Where to dial for one connection, or nothing when there is nowhere.
 *
 * The edge's own transport wins when it is one Studio speaks and the far end published an address
 * for it — that is the link the two participants actually hold. Otherwise the SDK's preference
 * order decides, and every address the KINP resolver folded into this node is tried before giving up.
 *
 * Last comes any other address the provider published. `endpointFor` rightly ignores
 * those, because it answers where to *invoke* and KCB's verbs run over MCP or A2A. Watching asks
 * less: a provider serving only `http` is one GET away from saying it is there. `manifest` is
 * tried first, being a document that a plain GET is meant to fetch. A planned hop's own capability
 * endpoint is left for when the provider publishes nothing else: the question is whether the
 * provider is there, and that address is for invoking.
 *
 * Only `http(s)` addresses are candidates, at every step. A web request cannot reach any other
 * scheme, and a dial that could never work must not be blamed on the peer.
 *
 * Returning `undefined` is the honest answer for a peer that published nothing dialable: the
 * monitor reports `unknown` for it rather than inventing a URL to fail against.
 */
export function directLink(
  edge: TopologyEdge,
  nodes: readonly TopologyNode[],
): DirectLink | undefined {
  const node = nodes.find((candidate) => candidate.identity === edge.to);
  if (!node) return undefined;

  const spoken = edge.transport;
  const addresses: readonly ProviderAddress[] = [node.address, ...(node.alsoAt ?? [])].map(
    (address) => ({
      ...address,
      endpoints: Object.fromEntries(
        Object.entries(address.endpoints).filter(([, url]) => url !== undefined && isWeb(url)),
      ),
    }),
  );
  const at = (address: ProviderAddress, endpoint: string, transport?: string): DirectLink => ({
    identity: node.identity,
    endpoint,
    ...(transport !== undefined && { transport }),
    ...(address.identity !== node.identity && { publishedAs: address.identity }),
  });
  if (isSpoken(spoken)) {
    for (const address of addresses) {
      const named = address.endpoints[spoken];
      if (named) return at(address, named, spoken);
    }
  }
  for (const address of addresses) {
    const endpoint = endpointFor(address);
    if (endpoint !== undefined) return at(address, endpoint, transportOf(address));
  }
  for (const address of addresses) {
    const published = Object.entries(address.endpoints);
    const [transport, endpoint] =
      published.find(([name]) => name === 'manifest') ??
      published.find(([name]) => name === spoken) ??
      published[0] ??
      [];
    if (transport && endpoint) return at(address, endpoint, transport);
  }
  if (edge.endpoint !== undefined && isWeb(edge.endpoint)) {
    return { identity: node.identity, endpoint: edge.endpoint };
  }
  return undefined;
}

/** Whether Studio knows this transport's own opening leg, and so what its answer means. */
function isSpoken(transport: string | undefined): transport is 'mcp' | 'a2a' {
  return transport === 'mcp' || transport === 'a2a';
}

/** Whether a web request can be made of this address at all. */
function isWeb(url: string): boolean {
  return /^https?:/i.test(url);
}

/** The reading for an edge that is not dialed at all, or `undefined` when it should be. */
function undialed(
  edge: TopologyEdge,
  link: DirectLink | undefined,
  node: TopologyNode | undefined,
): ConnectionHealth | undefined {
  if ((edge.expected ?? node?.expected) === 'unwatchable') {
    return { status: 'unwatchable', detail: BY_DESIGN, unwatched: 'by-design' };
  }
  if (link) return undefined;
  return node?.reachable || edge.endpoint !== undefined
    ? unread(node, UNDIALABLE, 'undialable')
    : unread(node, NO_ADDRESS, 'no-address');
}

/** The reading where no dial told us anything: the host's own failure to read it, or `unknown`. */
function unread(
  node: TopologyNode | undefined,
  detail: string,
  unwatched: Unwatched,
): ConnectionHealth {
  if (node?.problem) return { status: 'down', detail: node.problem };
  return { status: 'unknown', detail, unwatched };
}

/**
 * Attach a health reading to every connection on the graph.
 *
 * One pass, like `discoverTopology`: nothing is remembered between calls, so a connection that
 * left the graph leaves the reading with it and there is no stale row to reap. Probes run
 * concurrently — they are independent direct dials to different peers, and serialising them
 * would make a monitor's latency the sum of the fabric's.
 *
 * A probe that throws is an observation, not a crash: the dial failed, which is precisely what
 * `down` means, and the thrown reason is what the UI shows. One unreachable peer must never be
 * able to take the reading of every other connection with it.
 */
export async function monitorConnections(
  topology: Topology,
  options: MonitorOptions = {},
): Promise<MonitoredTopology> {
  const { probe } = options;
  const nodes = topology.nodes;

  if (!probe) return unwatchedConnections(topology);

  const edges = await Promise.all(
    topology.edges.map(async (edge): Promise<MonitoredEdge> => {
      const link = directLink(edge, nodes);
      const node = nodes.find((candidate) => candidate.identity === edge.to);
      const unlooked = undialed(edge, link, node);
      if (unlooked || !link) return { ...edge, health: unlooked ?? healthOf() };

      let observation: Observation | undefined;
      try {
        observation = await probe(link, edge);
      } catch (error) {
        observation = { answered: false, reason: reasonOf(error) };
      }
      if (!observation) {
        return { ...edge, health: unread(node, NO_READING, 'no-reading') };
      }
      return { ...edge, link, health: healthOf(observation) };
    }),
  );

  return { nodes: [...nodes], edges };
}

/**
 * The graph with nothing observed about it — every connection reported as unwatched.
 *
 * What a host with no probe sees, said synchronously so a view can draw it without a pass:
 * the connections are real (discovery and the host's own observation put them there), and what
 * is unknown about them is their health. Same rule as everywhere else in this file — nobody
 * looked, so nobody may claim they are up. What the host itself stated still stands: a peer it
 * could not read, or one the operator marked unwatchable, needs no probe to say so.
 */
export function unwatchedConnections(topology: Topology): MonitoredTopology {
  const { nodes, edges } = topology;
  return {
    nodes: [...nodes],
    edges: edges.map((edge) => {
      const node = nodes.find((candidate) => candidate.identity === edge.to);
      const stated = undialed(edge, undefined, node);
      const health = stated?.status === 'unknown' ? undefined : stated;
      return { ...edge, health: health ?? healthOf() };
    }),
  };
}

/** The slice of a `fetch` answer a probe reads — the console's `HttpResponse`, narrowed. */
export interface ProbeResponse {
  ok: boolean;
  status: number;
  /** Optional: a peer that answered nothing readable still answered, which is the reading. */
  text?(): Promise<string>;
}

/** The slice of `fetch`'s init a probe sends — the console's `HttpRequestInit`, narrowed. */
export interface ProbeRequestInit {
  method?: string | undefined;
  headers?: Record<string, string> | undefined;
  body?: string | undefined;
  signal?: AbortSignal | undefined;
}

/** The console's `HttpFetch` seam (`console/src/kcs/http.ts`), stated structurally. */
export type ProbeFetch = (url: string, init?: ProbeRequestInit) => Promise<ProbeResponse>;

/** How {@link httpProbe} dials and times. Every knob is the host's, including the clock. */
export interface HttpProbeOptions {
  /** The clock latency and timestamps are read from. Injected so a gate can pin it. */
  now?: () => number;
  /** Abort in flight — a pass the host has moved on from should not keep a socket open. */
  signal?: AbortSignal;
  /** How long one dial may take, in ms. One silent peer must not hold up every other reading. */
  timeoutMs?: number;
}

/** Long enough for a peer that is slow, short enough that a pass still ends. */
const TIMEOUT_MS = 10_000;

/** How Studio names itself to a peer it is dialing. Capability, never caller. */
const CLIENT_INFO = { name: 'agora-studio', version: '0.0.0' } as const;

/** The Streamable-HTTP client MUST accept both answer content types (MCP transport spec). */
const MCP_ACCEPT = 'application/json, text/event-stream';

/**
 * The default probe: open each transport's own first leg against the far end, and time it.
 *
 * A2A opens with a GET of the peer's Agent Card and MCP with a JSON-RPC `initialize` — the
 * opening legs of `console/src/kcs/a2a-wire.ts` and `mcp-wire.ts`, so a probe asks exactly
 * what a real client asks and a peer that answers this answers production. Anything else
 * published is dialed with a plain GET of the address it published, which is the most a
 * monitor can honestly say about a transport it does not speak. A happy answer to that GET is
 * judged by its status and its body is left unread, because it may be a stream that never ends.
 *
 * No capability is invoked and no payload of anybody's is sent, here or anywhere else in this
 * file: the request bodies are a handshake this prober is a party to.
 */
export function httpProbe(fetch: ProbeFetch, options: HttpProbeOptions = {}): ConnectionProbe {
  const now = options.now ?? (() => Date.now());
  const { signal, timeoutMs = TIMEOUT_MS } = options;

  return async (link: DirectLink): Promise<Observation> => {
    const dial = new AbortController();
    const hangUp = () => dial.abort();
    if (signal?.aborted) hangUp();
    signal?.addEventListener('abort', hangUp);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs}ms`)), timeoutMs);
    });

    const leg = openingLeg(link, dial.signal);
    const at = now();
    try {
      let response: ProbeResponse;
      try {
        response = await Promise.race([fetch(leg.url, leg.init), late]);
      } catch (error) {
        return { answered: false, reason: reasonOf(error), latencyMs: now() - at, at };
      }

      const latencyMs = now() - at;
      const observation: Observation = { answered: true, status: response.status, latencyMs, at };
      if (response.ok && !isSpoken(link.transport)) return observation;
      const unfinished = () => `answered ${response.status}, then never finished its answer`;
      const reason = await Promise.race([refusalOf(response), late]).catch(unfinished);
      return reason === undefined ? observation : { ...observation, reason };
    } finally {
      // Whatever is still open is not worth keeping: the reading is already taken.
      clearTimeout(timer);
      signal?.removeEventListener('abort', hangUp);
      hangUp();
    }
  };
}

/** The first request the far end's transport expects, aimed at the address it published. */
function openingLeg(
  link: DirectLink,
  signal: AbortSignal | undefined,
): { url: string; init: ProbeRequestInit } {
  if (link.transport === 'mcp') {
    return {
      url: link.endpoint,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: MCP_ACCEPT },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: LATEST_PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { ...CLIENT_INFO },
          },
        }),
        signal,
      },
    };
  }
  return {
    url: link.endpoint,
    init: { method: 'GET', headers: { accept: 'application/json' }, signal },
  };
}

/**
 * The far end's own words for an unhappy answer, or `undefined` when it was happy.
 *
 * A non-ok status is always unhappy; an ok status carrying a JSON-RPC `error` envelope is too,
 * because that is how MCP refuses (HTTP 200, error inside). Mirrors the console's
 * `refusalReason`, on the same two shapes: FastAPI's `detail` and JSON-RPC's `error.message`.
 */
async function refusalOf(response: ProbeResponse): Promise<string | undefined> {
  let body: unknown;
  if (response.text !== undefined) {
    try {
      body = JSON.parse(await response.text());
    } catch {
      body = undefined;
    }
  }
  const stated = reasonIn(body);
  if (response.ok) return stated;
  return stated ?? `answered ${response.status}`;
}

/** A refusal as either of the two shapes this fabric's peers state one in. */
function reasonIn(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const record = body as Record<string, unknown>;
  if (typeof record.detail === 'string' && record.detail !== '') return record.detail;
  const error = record.error;
  if (typeof error === 'object' && error !== null) {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === 'string' && message !== '') return message;
  }
  return undefined;
}

/** What to show for a reading, in the far end's words where it gave any. */
function detailOf(observation: Observation): string | undefined {
  if (observation.reason !== undefined && observation.reason !== '') return observation.reason;
  if (!observation.answered) return 'no answer';
  return undefined;
}

/** What stopped a dial, whatever the transport threw. */
function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
