/**
 * A **live** participant — the same peer a delta-N stand-in was standing in for, now
 * answering over a real socket.
 *
 * An encoded suite that only ever replays against bundled fixtures proves the encoding is
 * well-formed. It does not prove the fabric holds, because nothing in a replay ever opens a
 * connection: `kcs/scenarios/replay.ts` hands the runner a fixture loader and a `fetch` that
 * throws. This module is the other half — it takes a stand-in recording and **serves** it,
 * over the addresses a KCB manifest advertises, speaking the protocols KCB §4 maps the verbs
 * onto:
 *
 * * `invoke` → an **MCP** `initialize` → `tools/list` → `tools/call` handshake at
 *   {@link MCP_PATH}, and/or an **A2A** agent-card GET → `message/send` at {@link CARD_PATH}
 *   / {@link A2A_PATH}. Which one a scenario dials is `wireFor`'s decision, made from the
 *   manifest this peer publishes — exactly as it is for any other provider.
 * * `fetch` → a CAS GET under {@link CAS_PATH} (KCB §4 delta G).
 * * `subscribe` → a POST at {@link SUBSCRIBE_PATH} answering the world's delta frames.
 * * `emit` → a POST at {@link EMIT_PATH} answering the producer's receipt (KGP §2.1).
 *
 * **What makes this a promotion rather than a second fixture format.** The behaviour served
 * is the stand-in fixture, verbatim: the same canned bodies, the same `status ≥ 400`
 * refusals, the same recorded frames. Nothing about a scenario changes when a participant
 * moves from stood-in to live — the document is untouched, the fixture is untouched, and the
 * only difference is that the bytes now cross a socket and the report says `live` instead of
 * `standin`. That is delta N's promise ("the day the peer adopts the bus the scenario is
 * unchanged"), made executable rather than asserted.
 *
 * **What it is not.** It is not the participant's own implementation, and it does not pretend
 * to be: a peer that has not adopted the bus still has not adopted it. What is under test
 * here is the *fabric* — discovery over a real crawl, a real manifest, a real handshake, a
 * real refusal — not somebody's inference. The console cannot manufacture a peer's adoption;
 * it can only stop being the reason the transport was never exercised.
 *
 * Nothing in this file is imported by the console's UI or by the replay path. It exists so a
 * gate can stand a peer up, dial it the way a stranger would, and take the socket down again.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { embedManifest, SPEC_VERSIONS, type AgentCard } from '@agora/sdk';
import { parseManifestBody, type Capability, type CapabilityManifest } from '@agora/schemas';

import type { CannedResponse, StandinFixture } from '../kcs/standin.ts';

/** Where the bare manifest body is published, for the crawl that pulls it in (KCB §3). */
export const MANIFEST_PATH = '/.well-known/kcb-manifest.json';

/** Where A2A publishes an agent card — the address a peer discovers you at (KCB §2/§6). */
export const CARD_PATH = '/.well-known/agent-card.json';

/**
 * The A2A surface's base.
 *
 * `POST` it a `message/send`; `GET ${A2A_PATH}/<capability>` with {@link CARD_PATH} after it for
 * the card of one capability, which is what a manifest's `capabilities[].endpoint` points at (KCB §2.1:
 * "where this specific capability is invoked, when it differs from the provider's
 * endpoints"). Each card names its own `${…}/send` as the `url` a `message/send` goes to.
 *
 * Per-capability addressing rather than one card for the agent, because A2A has no tool name
 * on the wire: a `message/send` is addressed to the *agent*, so a peer publishing several
 * capabilities on one card could not tell which one a task was for. KCB already has the field
 * for this, and using it keeps the choice in the manifest — where a caller reads it — instead
 * of in a convention the console would have to invent and every peer would have to guess.
 */
export const A2A_PATH = '/a2a';

/** The suffix each A2A card names as the address its tasks are sent to. */
const A2A_SEND = 'send';

/** Where the MCP Streamable-HTTP surface answers, as KCB §4 maps `invoke` onto a tool call. */
export const MCP_PATH = '/mcp';

/** The CAS base a `fetch` is served under — the id is appended (KCB §4 delta G, KMI §7). */
const CAS_PATH = '/cas';

/** Where a `subscribe` registers for a world and collects its deltas (KCB §4, KGP §6). */
export const SUBSCRIBE_PATH = '/subscribe';

/** Where an `emit` writes a pack or a claim into the fabric (KGP §2, §6). */
const EMIT_PATH = '/emit';

/** The MCP revision this peer answers with when the client names none. */
export const MCP_PROTOCOL_VERSION = '2025-11-25';

/** The transport a live peer publishes its `invoke` on — KCB §4's two peer-to-peer names. */
export type LiveTransport = 'mcp' | 'a2a';

/** What a peer publishes when a caller names none. */
const DEFAULT_TRANSPORT: LiveTransport = 'mcp';

export interface LivePeerOptions {
  /** The KINP identity this peer answers as — the one the scenario names. */
  identity: string;
  /** The stand-in recording it now serves for real. */
  fixture: StandinFixture;
  /**
   * Which invoke transport to publish. Defaults to MCP.
   *
   * One, not a set: a manifest advertising both would have `wireFor` pick MCP while
   * `endpointFor` handed back an A2A capability address, and the console would dial one
   * protocol at the other's door. A peer publishes what it serves.
   */
  transport?: LiveTransport;
  host?: string;
  /** `0` (the default) binds an ephemeral port, so a gate can stand up a whole cast. */
  port?: number;
}

/** A bound, listening participant — what {@link startPeer} resolves to. */
export interface LivePeer {
  readonly identity: string;
  /** The base URL a peer dials. */
  readonly url: string;
  /** Where the crawl reads the manifest (KCB §3) — the address discovery starts at. */
  readonly manifestUrl: string;
  readonly transport: LiveTransport;
  /** What it publishes about itself, with the addresses it actually bound. */
  readonly manifest: CapabilityManifest;
  close(): Promise<void>;
}

/**
 * Thrown when a fixture cannot be served as the participant it was asked to stand up for —
 * a manifest naming somebody else, or a recording with nothing to answer.
 *
 * The same rule the runner applies when it indexes a stand-in's manifest (`kcs/runner.ts`):
 * a fixture may only speak for the participant that declared it. Serving one under another
 * identity would put a wrong address into a real registry, which is the one thing a lookup
 * index must never hand out (ADR-0001 decision 3).
 */
export class PeerFixtureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PeerFixtureError';
  }
}

/**
 * What this peer publishes about itself (KCB §2), with the addresses it actually bound.
 *
 * The capabilities are the fixture's own: whatever manifest it carries, plus an entry for
 * every `invoke` the recording covers that the manifest did not already declare. A peer
 * that answers a capability must advertise it — the manifest is authoritative (KCB §3), and
 * the console reads the capability off it before it dials (`link.ts`).
 *
 * The endpoints are **not** the fixture's: a stand-in's manifest carries whatever addresses
 * its peer had (usually none, because it has none). A live peer publishes where it is
 * listening right now, and only the verbs it can actually serve.
 */
export function peerManifest(
  options: Pick<LivePeerOptions, 'identity' | 'fixture'> & { transport: LiveTransport },
  baseUrl: string,
): CapabilityManifest {
  const { identity, fixture, transport } = options;
  const declared = fixture.manifest === undefined ? undefined : parseManifestBody(fixture.manifest);
  if (declared !== undefined && declared.identity !== identity) {
    throw new PeerFixtureError(
      `the fixture for ${identity} publishes a manifest for ${declared.identity}`,
    );
  }
  if (fixture.identity !== undefined && fixture.identity !== identity) {
    throw new PeerFixtureError(
      `the fixture claims to be ${fixture.identity}, not ${identity}`,
    );
  }

  const endpoints: Record<string, string> = { manifest: `${baseUrl}${MANIFEST_PATH}` };
  if (transport === 'mcp') endpoints.mcp = `${baseUrl}${MCP_PATH}`;
  if (transport === 'a2a') endpoints.a2a = `${baseUrl}${A2A_PATH}`;
  if (fixture.fetch !== undefined) endpoints.cas = `${baseUrl}${CAS_PATH}`;
  if (fixture.subscribe !== undefined) endpoints.subscribe = `${baseUrl}${SUBSCRIBE_PATH}`;
  if (fixture.emit !== undefined) endpoints.emit = `${baseUrl}${EMIT_PATH}`;

  const declaredCapabilities: Capability[] = [...(declared?.capabilities ?? [])];
  for (const name of Object.keys(fixture.invoke ?? {})) {
    if (!declaredCapabilities.some((capability) => capability.name === name)) {
      declaredCapabilities.push({ name });
    }
  }
  // Over A2A each capability publishes its own card address (KCB §2.1 `endpoint`), because a
  // `message/send` names no tool. Over MCP the tool name carries it, so the provider's one
  // address serves every capability and there is nothing to disambiguate.
  const capabilities: Capability[] =
    transport === 'a2a'
      ? declaredCapabilities.map((capability) => ({
          ...capability,
          endpoint: capabilityCardUrl(baseUrl, capability.name),
        }))
      : declaredCapabilities;

  const manifest: CapabilityManifest = {
    kcb_version: declared?.kcb_version ?? SPEC_VERSIONS.kcb,
    identity,
    endpoints,
    capabilities,
  };
  // Carried through rather than dropped: the ceiling header a scenario's `budget_units` rides
  // is advertised here (KCB §5), and a peer that stopped advertising it on promotion would
  // silently stop being refusable.
  if (declared?.auth !== undefined) manifest.auth = declared.auth;
  return manifest;
}

/** Where one capability's A2A card is published — what its manifest entry points at. */
export function capabilityCardUrl(baseUrl: string, capability: string): string {
  return `${capabilityBase(baseUrl, capability)}${CARD_PATH}`;
}

function capabilityBase(baseUrl: string, capability: string): string {
  return `${baseUrl}${A2A_PATH}/${encodeURIComponent(capability)}`;
}

/**
 * An AgentCard — the peer's manifest riding as the card's single extension (KCB §2/§6),
 * naming the address its `message/send` goes to.
 *
 * `capability` scopes the card to one of them: its `url` is that capability's own send
 * address, so the task the console posts is unambiguous without the console having to invent
 * a way to name a capability on a wire that has no field for one.
 */
export function peerCard(
  manifest: CapabilityManifest,
  baseUrl: string,
  capability?: string,
): AgentCard {
  const send =
    capability === undefined
      ? `${baseUrl}${A2A_PATH}`
      : `${capabilityBase(baseUrl, capability)}/${A2A_SEND}`;
  return embedManifest(
    {
      name: manifest.identity,
      description:
        capability === undefined
          ? `${manifest.identity} — a KCS stand-in recording served over a live link.`
          : `${manifest.identity} — ${capability}, served over a live link.`,
      url: send,
    },
    manifest,
  );
}

/**
 * Stand one participant up and start answering.
 *
 * The bound URL is what the manifest advertises, rather than whatever `Host` a request
 * arrives with: a scenario's report records the address the run actually dialed, and an
 * address that varied by request header would not be one.
 */
export async function startPeer(options: LivePeerOptions): Promise<LivePeer> {
  const host = options.host ?? '127.0.0.1';
  const transport = options.transport ?? DEFAULT_TRANSPORT;
  const state: PeerState = { identity: options.identity, fixture: options.fixture, transport };
  const server = createServer((req, res) => {
    void handle(state, req, res).catch((error: unknown) => {
      send(res, 400, { detail: message(error) });
    });
  });

  const bound = await listen(server, options.port ?? 0, host);
  const url = `http://${host}:${bound}`;
  state.manifest = peerManifest({ ...options, transport }, url);
  state.baseUrl = url;

  return {
    identity: options.identity,
    url,
    manifestUrl: `${url}${MANIFEST_PATH}`,
    transport,
    manifest: state.manifest,
    close: () =>
      new Promise<void>((done, fail) => {
        server.close((error) => (error ? fail(error) : done()));
      }),
  };
}

interface PeerState {
  identity: string;
  fixture: StandinFixture;
  transport: LiveTransport;
  manifest?: CapabilityManifest;
  baseUrl?: string;
}

/** The card for the peer, or for one of its capabilities — built from the bound address. */
function card(state: PeerState, capability?: string): AgentCard | null {
  const { manifest, baseUrl } = state;
  if (manifest === undefined || baseUrl === undefined) return null;
  return capability === undefined
    ? peerCard(manifest, baseUrl)
    : peerCard(manifest, baseUrl, capability);
}

function listen(server: Server, port: number, host: string): Promise<number> {
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve((server.address() as AddressInfo).port));
  });
}

/** Route one request onto the verb it addresses, or 404 — never a route it does not serve. */
async function handle(state: PeerState, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = (req.url ?? '/').split('?')[0] ?? '/';
  const method = req.method ?? 'GET';
  const a2aServed = state.transport === 'a2a';

  if (method === 'GET' && path === MANIFEST_PATH) return send(res, 200, state.manifest ?? null);
  if (method === 'POST' && path === MCP_PATH && state.transport === 'mcp') {
    return mcp(state, res, await readJson(req));
  }
  if (a2aServed && path === CARD_PATH && method === 'GET') {
    return send(res, 200, card(state));
  }
  if (a2aServed && path === A2A_PATH && method === 'POST') {
    return a2a(state, res, undefined, await readJson(req));
  }
  if (a2aServed && path.startsWith(`${A2A_PATH}/`)) {
    const rest = path.slice(A2A_PATH.length + 1);
    if (method === 'POST' && rest.endsWith(`/${A2A_SEND}`)) {
      const capability = decodeURIComponent(rest.slice(0, -(A2A_SEND.length + 1)));
      return a2a(state, res, capability, await readJson(req));
    }
    if (method === 'GET' && rest.endsWith(CARD_PATH)) {
      return send(res, 200, card(state, decodeURIComponent(rest.slice(0, -CARD_PATH.length))));
    }
  }
  if (method === 'GET' && path.startsWith(`${CAS_PATH}/`)) {
    const asset = decodeURIComponent(path.slice(CAS_PATH.length + 1));
    return canned(res, state.fixture.fetch?.[asset], `no bytes for ${asset}`);
  }
  if (method === 'POST' && path === SUBSCRIBE_PATH) return subscribe(state, res, await readJson(req));
  if (method === 'POST' && path === EMIT_PATH) {
    return canned(res, state.fixture.emit, `${state.identity} accepts no emit`);
  }
  send(res, 404, { detail: `${state.identity} serves no route for ${method} ${path}` });
}

// ─────────────────── A2A: one message/send, one completed Task ───────────────────

/**
 * One A2A `message/send` → one completed Task carrying what the recording answered.
 *
 * The payload rides twice: as a `text` part (the serialized body, which is what an agent
 * answering structured data actually sends) and as a `data` part beside it. A refusal is
 * the transport's own — the recorded status on the wire, so the console's seam raises it as
 * a `RefusedError` with the peer's own reason and `expect: reject` means something.
 */
function a2a(
  state: PeerState,
  res: ServerResponse,
  addressed: string | undefined,
  request: unknown,
): void {
  const call = asObject(request);
  const method = typeof call.method === 'string' ? call.method : '';
  if (method !== 'message/send') {
    return send(res, 200, {
      jsonrpc: '2.0',
      id: call.id ?? null,
      error: { code: -32601, message: `${state.identity} does not serve \`${method}\`` },
    });
  }
  const capability = addressed ?? Object.keys(state.fixture.invoke ?? {})[0] ?? '';
  const entry = state.fixture.invoke?.[capability];
  if (entry === undefined) {
    return send(res, 404, {
      detail: `${state.identity} serves no capability \`${capability}\``,
    });
  }
  const status = entry.status ?? 200;
  if (status >= 400) return send(res, status, { detail: reasonOf(entry) });
  const body = entry.body ?? null;
  send(res, 200, {
    jsonrpc: '2.0',
    id: call.id ?? null,
    result: {
      id: crypto.randomUUID(),
      status: {
        state: 'completed',
        message: {
          role: 'agent',
          parts: [
            { kind: 'text', text: JSON.stringify(body) },
            { kind: 'data', data: body },
          ],
          messageId: crypto.randomUUID(),
        },
      },
    },
  });
}

// ────────── MCP: initialize → tools/list → tools/call, the capability as the tool ──────────

/**
 * Answer one MCP JSON-RPC request. Three methods is the whole of it, because a stateless
 * tool server needs no more (KCB §4 maps `invoke` onto a tool call).
 *
 * A recorded refusal is answered as its **HTTP** status rather than a JSON-RPC error: the
 * fixture states one (`402`, `403`), the console's seam turns a non-ok answer into a
 * `RefusedError` carrying it, and `refused(step)` then reports the same status a stand-in
 * reported. A JSON-RPC error would flatten every refusal to 400 and lose that.
 */
function mcp(state: PeerState, res: ServerResponse, request: unknown): void {
  const call = asObject(request);
  const id = call.id;
  const method = typeof call.method === 'string' ? call.method : '';
  const params = asObject(call.params);
  // A JSON-RPC notification takes no answer — `notifications/initialized` is the one every
  // SDK client sends.
  if (id === undefined || id === null) return accept(res);

  if (method === 'initialize') {
    const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : undefined;
    return send(res, 200, {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: asked ?? MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: state.identity, version: '0.0.0' },
      },
    });
  }
  if (method === 'tools/list') {
    const tools = Object.keys(state.fixture.invoke ?? {}).map((name) => ({
      name,
      description: `${state.identity} — ${name}`,
      inputSchema: { type: 'object', properties: {} },
    }));
    return send(res, 200, { jsonrpc: '2.0', id, result: { tools } });
  }
  if (method === 'tools/call') {
    const name = typeof params.name === 'string' ? params.name : '';
    const entry = state.fixture.invoke?.[name];
    if (entry === undefined) {
      return send(res, 404, { detail: `${state.identity} serves no tool \`${name}\`` });
    }
    const status = entry.status ?? 200;
    if (status >= 400) return send(res, status, { detail: reasonOf(entry) });
    const body = entry.body ?? null;
    return send(res, 200, {
      jsonrpc: '2.0',
      id,
      result: {
        // Both, as an MCP tool serving structured data does: the text block is what a client
        // that reads only `content` sees, `structuredContent` is the payload itself — and the
        // console's fact extraction walks the latter, so a live invoke states the same
        // KGP/KMI records on the log that the stand-in stated.
        content: [{ type: 'text', text: JSON.stringify(body) }],
        structuredContent: body,
        isError: false,
      },
    });
  }
  send(res, 200, {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `${state.identity} does not serve \`${method}\`` },
  });
}

// ───────────────────────────── the data-plane verbs ─────────────────────────────

/** `subscribe`: the recorded delta frames for the world (or capability) asked for. */
function subscribe(state: PeerState, res: ServerResponse, request: unknown): void {
  const body = asObject(request);
  const key = stringOr(body.world, stringOr(body.capability, ''));
  const entry = state.fixture.subscribe?.[key];
  if (entry === undefined) {
    return send(res, 404, { detail: `${state.identity} publishes no stream for ${key}` });
  }
  const status = entry.status ?? 200;
  if (status >= 400) return send(res, status, { detail: reasonOf(entry) });
  send(res, 200, { frames: entry.frames ?? [] });
}

/** A recorded exchange onto the wire: its body, or its refusal as the status it recorded. */
function canned(res: ServerResponse, entry: CannedResponse | undefined, missing: string): void {
  if (entry === undefined) return send(res, 404, { detail: missing });
  const status = entry.status ?? 200;
  if (status >= 400) return send(res, status, { detail: reasonOf(entry) });
  send(res, 200, entry.body ?? null);
}

function reasonOf(entry: CannedResponse): string {
  return entry.reason ?? 'the recording declared a refusal';
}

// ──────────────────────────────── HTTP/JSON handling ───────────────────────────────

/** A string field, or the fallback — a peer never guesses at a shape it was not sent. */
function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Read a request body as JSON; an empty body is an empty object. */
async function readJson(req: IncomingMessage): Promise<unknown> {
  req.setEncoding('utf8');
  let raw = '';
  for await (const chunk of req) raw += String(chunk);
  return raw === '' ? {} : (JSON.parse(raw) as unknown);
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function accept(res: ServerResponse): void {
  res.writeHead(202);
  res.end();
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
