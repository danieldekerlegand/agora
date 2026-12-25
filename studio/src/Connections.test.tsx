/**
 * What the panel says a connection is doing — and what it refuses to say.
 *
 * The records under test come out of the real fold over real monitoring passes
 * (`monitorConnections` → `trackConnections`) against a probe the test answers for, because
 * the claim is that the panel shows what was *observed*: a healthy link shows how long it has
 * been up, a failing one shows the far end's own words, and a fabric with no connections
 * shows nothing at all rather than a reassuring row. The manifests and identities below are
 * sample data authored for this file (`.example` hostnames), known to no source in the shell.
 */
import { createRegistry } from '@agora/registry';
import type { ResolvedIdentity } from '@agora/resolver';
import { SPEC_VERSIONS, type CapabilityManifest } from '@agora/schemas';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from './App.tsx';
import { Connections } from './Connections.tsx';
import { Stage } from './Stage.tsx';
import { EMPTY_BACKBONE, type Backbone } from './backbone.ts';
import { STUDIO_CONFIG_FORMAT, readStudioConfig } from './config.ts';
import {
  httpProbe,
  monitorConnections,
  type ConnectionProbe,
  type Observation,
} from './connection.ts';
import { trackConnections, type ConnectionRecord } from './history.ts';
import {
  topologyOf,
  type IdentityResolver,
  type Topology,
  type TopologyNode,
} from './topology.ts';

const kcb_version = SPEC_VERSIONS.kcb;

const CALLER: TopologyNode = {
  identity: 'sample:agent:caller',
  address: { identity: 'sample:agent:caller', endpoints: { a2a: 'https://caller.example/card' } },
  reachable: true,
  discovered: true,
};

const PEER: TopologyNode = {
  identity: 'sample:agent:peer',
  address: { identity: 'sample:agent:peer', endpoints: { mcp: 'https://peer.example/mcp' } },
  reachable: true,
  discovered: true,
};

/** One link, watched: caller → peer over the transport the peer published. */
function fabric(): Topology {
  return topologyOf({
    nodes: [CALLER, PEER],
    observed: { connections: [{ from: CALLER.identity, to: PEER.identity }] },
  });
}

/** Two passes over that link, so there is a duration to report and not just a moment. */
async function watched(first: Observation, second: Observation): Promise<ConnectionRecord[]> {
  const graph = fabric();
  const one = trackConnections(null, await monitorConnections(graph, { probe: () => first }));
  return trackConnections(one, await monitorConnections(graph, { probe: () => second }));
}

/** The rows of the health panel, as text — it is text, so this is all there is to read. */
function rows(): string[] {
  const panel = screen.queryByRole('list', { name: 'connection health' });
  if (!panel) return [];
  return within(panel)
    .getAllByRole('listitem')
    .map((row) => row.textContent ?? '');
}

beforeEach(() => {
  window.location.hash = '#studio-connections';
});

afterEach(() => {
  cleanup();
});

describe('a connection that is working', () => {
  it('shows how long it has been up, and reports no failure it never had', async () => {
    const connections = await watched(
      { answered: true, status: 200, at: 1_000, latencyMs: 12 },
      { answered: true, status: 200, at: 121_000, latencyMs: 9 },
    );
    render(<Connections connections={connections} />);

    const [link] = rows();
    expect(link).toContain(PEER.identity);
    expect(link).toContain('mcp');
    // The far end is who was dialed, so `up` is said of it and never of the link.
    expect(link).toContain('far end up for 2m 0s');
    expect(screen.getByText(/does not say whether the calling side is running/)).toBeTruthy();
    expect(link).not.toContain('degraded');
    expect(screen.queryByText(/no answer/)).toBeNull();
  });
});

describe('a connection that is not', () => {
  it('shows the far end’s own words for a refusal, and how long it has been refusing', async () => {
    const connections = await watched(
      { answered: true, status: 503, reason: 'upstream is busy', at: 1_000 },
      { answered: true, status: 503, reason: 'upstream is busy', at: 31_000 },
    );
    render(<Connections connections={connections} />);

    const [link] = rows();
    expect(link).toContain('degraded');
    expect(link).toContain('upstream is busy');
    // Two readings said the same thing: one row with a count, not two rows.
    expect(link).toContain('2 checks in a row');
    expect(link).toContain('for 30s');
    expect(link).not.toContain('up ');
  });

  it('shows a silent peer as down, saying what stopped the dial', async () => {
    const connections = await watched(
      { answered: true, status: 200, at: 1_000 },
      { answered: false, reason: 'connection refused', at: 2_000 },
    );
    render(<Connections connections={connections} />);

    const [link] = rows();
    expect(link).toContain('down');
    expect(link).toContain('connection refused');
  });

  it('is a readout and not a console: nothing on it can be pressed', async () => {
    const connections = await watched(
      { answered: false, reason: 'connection refused', at: 1_000 },
      { answered: false, reason: 'connection refused', at: 2_000 },
    );
    render(<Connections connections={connections} />);

    // Studio watches these links; it is not on them, so there is no retry (ADR-0001 3 and 7).
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('lists every outage once when the same two failures keep alternating', async () => {
    const lost = { ...PEER, address: { ...PEER.address, endpoints: {} }, reachable: false };
    const observed = { connections: [{ from: CALLER.identity, to: PEER.identity }] };
    const gone = topologyOf({ nodes: [CALLER, lost], observed });
    let log: ConnectionRecord[] | null = null;
    const pass = async (graph: Topology, answered: boolean) => {
      const reason = answered ? {} : { reason: 'fetch failed' };
      const probe = () => ({ answered, status: 200, ...reason });
      log = trackConnections(log, await monitorConnections(graph, { probe }));
      return log;
    };
    const { rerender } = render(<Connections connections={await pass(fabric(), true)} />);
    for (const round of [1, 2]) {
      rerender(<Connections connections={await pass(fabric(), false)} />);
      rerender(<Connections connections={await pass(gone, true)} />);
      rerender(<Connections connections={await pass(fabric(), true)} />);
      expect(document.querySelectorAll('.studio-errors li')).toHaveLength(round * 2);
    }
  });
});

describe('a connection nobody watched', () => {
  it('says so, rather than being drawn as healthy', () => {
    render(<Stage backbone={EMPTY_BACKBONE} topology={fabric()} />);

    const [link] = rows();
    expect(link).toContain('not watched');
    expect(screen.getByText(/nothing is checking these yet/i)).toBeTruthy();
    expect(link).not.toContain('up ');
  });
});

describe('a far end watched some other way, or not meant to be', () => {
  /** The panel after one pass over a link to `peer`. */
  async function panelFor(peer: Partial<TopologyNode>): Promise<string | undefined> {
    const graph = topologyOf({
      nodes: [CALLER, { ...PEER, ...peer }],
      observed: { connections: [{ from: CALLER.identity, to: PEER.identity }] },
    });
    const probe = () => ({ answered: true, status: 200 });
    const pass = await monitorConnections(graph, { probe });
    render(<Connections connections={trackConnections(null, pass)} />);
    return rows()[0];
  }

  it('names the address dialed when it was not one the connection runs over', async () => {
    const endpoints = { http: 'https://peer.example' };
    const link = await panelFor({ address: { identity: PEER.identity, endpoints } });
    expect(link).toContain('far end up asked at its http address');
  });

  it('says a peer is unwatchable by design, of nobody’s far end', async () => {
    const link = await panelFor({ expected: 'unwatchable' });
    expect(link).toContain('unwatchable by design');
    expect(link).not.toContain('not watched');
    expect(link).not.toContain('far end');
  });
});

describe('a table too long to read at once', () => {
  it('lists what is wrong first, and narrows to a status or a name', async () => {
    const peers = Array.from({ length: 10 }, (_, at) => ({ identity: `sample:agent:peer-${at}` }));
    const graph = topologyOf({
      observed: {
        participants: peers.map((peer) => ({ ...peer, endpoints: { a2a: 'https://peer.example' } })),
        connections: peers.slice(1).map(({ identity }) => ({ from: peers[0]!.identity, to: identity })),
      },
    });
    const pass = await monitorConnections(graph, {
      probe: ({ identity }) => ({ answered: !/[57]$/.test(identity), status: 200 }),
    });
    render(<Connections connections={trackConnections(null, pass)} />);
    const ends = () => rows().map((row) => /peer-0 → sample:agent:peer-(\d)/.exec(row)?.[1]).join('');
    expect(ends()).toMatch(/^57/);
    expect(ends()).toHaveLength(9);

    fireEvent.click(screen.getByRole('button', { name: 'down 2' }));
    expect(ends()).toBe('57');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'PEER-7' } });
    expect(ends()).toBe('7');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nobody' } });
    expect(screen.getByText(/no connection matches/i)).toBeTruthy();
  });
});

describe('an unconfigured fabric', () => {
  it('draws an empty panel rather than inventing a connection to reassure about', () => {
    render(<Connections connections={[]} />);

    expect(rows()).toEqual([]);
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(screen.getByText(/no connections to watch/)).toBeTruthy();
  });

  it('shows no panel at all on the empty stage, which has no fabric to report on', () => {
    render(<Stage backbone={EMPTY_BACKBONE} />);

    expect(screen.queryByRole('list', { name: 'connection health' })).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('0 participants · 0 connections');
  });
});

describe('the panel follows the statuses as they change', () => {
  const SERVER: CapabilityManifest = {
    kcb_version,
    identity: 'sample:agent:server',
    endpoints: { mcp: 'https://server.example/mcp' },
    capabilities: [{ name: 'observe' }],
  };

  const CLIENT: CapabilityManifest = {
    kcb_version,
    identity: 'sample:agent:client',
    endpoints: { a2a: 'https://client.example/.well-known/agent-card.json' },
    capabilities: [{ name: 'summarize.text' }],
  };

  function indexed() {
    const registry = createRegistry();
    registry.register(CLIENT);
    registry.register(SERVER);
    return registry;
  }

  /** A probe that answers the same way for every link — the host's seam, in ten lines. */
  function answering(observation: Observation): ConnectionProbe {
    return () => observation;
  }

  it('redraws a link that fell over, with what it said, inside the mounted tree', async () => {
    const discovery = {
      discovery: indexed(),
      observed: { connections: [{ from: CLIENT.identity, to: SERVER.identity }] },
    };
    const { rerender } = render(
      <App
        discovery={discovery}
        monitor={{ probe: answering({ answered: true, status: 200, at: 1_000 }) }}
      />,
    );
    await waitFor(() => expect(rows()[0]).toContain('up'));
    const stage = screen.getByRole('main', { name: 'studio stage' });

    rerender(
      <App
        discovery={discovery}
        monitor={{
          probe: answering({ answered: false, reason: 'connection refused', at: 61_000 }),
        }}
      />,
    );

    await waitFor(() => expect(rows()[0]).toContain('connection refused'));
    expect(rows()[0]).toContain('down');
    // Same element, not a fresh document: the status moved inside the tree that was mounted.
    expect(screen.getByRole('main', { name: 'studio stage' })).toBe(stage);
  });

  it('keeps an outage on screen when discovery loses the peer, merged identity and all', async () => {
    const twin: CapabilityManifest = { ...SERVER, identity: 'sample:agent:server-twin' };
    const resolver: IdentityResolver = {
      resolve: ({ id }) =>
        ({
          id: id === twin.identity ? SERVER.identity : id,
          sameAs: [],
        }) as unknown as ResolvedIdentity,
    };
    // Described under the twin's name; discovery and the resolver make it the server.
    const observed = {
      participants: [{ identity: twin.identity }],
      connections: [{ from: CLIENT.identity, to: twin.identity }],
    };
    const before = createRegistry();
    for (const manifest of [CLIENT, SERVER, twin]) before.register(manifest);
    const after = createRegistry();
    after.register(CLIENT);
    const monitor = { probe: answering({ answered: true, status: 200 }) };

    const { rerender } = render(
      <App discovery={{ discovery: before, resolver, observed }} monitor={monitor} />,
    );
    await waitFor(() => expect(rows()[0]).toContain('far end up'));

    rerender(<App discovery={{ discovery: after, resolver, observed }} monitor={monitor} />);
    await waitFor(() => expect(rows()[0]).toContain('far end down'));
    expect(rows()[0]).toContain('no longer publishes the address it was dialed at');
  });

  it('follows a service that re-registered under a name only the old one resolves to', async () => {
    const old = 'sample:agent:server-old';
    const resolver: IdentityResolver = {
      resolve: ({ id }) =>
        ({ id: id === old ? SERVER.identity : id, sameAs: [] }) as unknown as ResolvedIdentity,
    };
    const observed = { connections: [{ from: CLIENT.identity, to: old }] };
    render(
      <App
        discovery={{ discovery: indexed(), resolver, observed }}
        monitor={{ probe: answering({ answered: true, status: 200 }) }}
      />,
    );
    await waitFor(() => expect(rows()[0]).toContain('far end up'));
  });

  // The entity's own id may be the indexed one, the one the host states, or a third.
  const old = 'sample:agent:server-old';
  it.each([
    SERVER.identity,
    old,
    'sample:agent:server-canonical',
  ])('does not call a peer down because the resolver could not answer (%s)', async (canonical) => {
    const knowing: IdentityResolver = {
      resolve: ({ id }) =>
        ({
          id: id === old || id === SERVER.identity ? canonical : id,
          sameAs: [],
        }) as unknown as ResolvedIdentity,
    };
    const failing: IdentityResolver = {
      resolve: () => {
        throw new Error('authority unreachable');
      },
    };
    const discovery = indexed();
    const observed = {
      participants: [{ identity: old }],
      connections: [{ from: CLIENT.identity, to: old }],
    };
    const monitor = { probe: answering({ answered: true, status: 200 }) };
    const app = (resolver: IdentityResolver) => (
      <App discovery={{ discovery, resolver, observed }} monitor={monitor} />
    );
    const { rerender } = render(app(knowing));
    await waitFor(() => expect(rows()[0]).toContain('far end up'));
    rerender(app(failing));
    await waitFor(() => expect(rows()[0]).toContain('far end not watched'));
    expect(document.querySelectorAll('.studio-errors li')).toHaveLength(0);
  });

  it('applies a mark made under an old name to the peer that name resolves to', async () => {
    const old = 'sample:agent:server-old';
    const resolver: IdentityResolver = {
      resolve: ({ id }) =>
        ({ id: id === old ? SERVER.identity : id, sameAs: [] }) as unknown as ResolvedIdentity,
    };
    const observed: Backbone = {
      participants: [{ identity: old, expected: 'unwatchable' }],
      connections: [{ from: CLIENT.identity, to: SERVER.identity }],
    };
    const dialed: string[] = [];
    const probe: ConnectionProbe = (link) => {
      dialed.push(link.endpoint);
      return { answered: true, status: 200 };
    };
    render(<App discovery={{ discovery: indexed(), resolver, observed }} monitor={{ probe }} />);
    await waitFor(() => expect(rows()[0]).toContain('unwatchable by design'));
    expect(dialed).toEqual([]);
  });

  it('watches a described cast that says where its peers are, with no discovery at all', async () => {
    const backbone: Backbone = {
      participants: [
        { identity: CLIENT.identity },
        { identity: SERVER.identity, endpoints: { mcp: 'https://server.example/mcp' } },
      ],
      connections: [{ from: CLIENT.identity, to: SERVER.identity }],
    };
    const monitor = { probe: answering({ answered: true, status: 200 }) };
    render(<App backbone={backbone} monitor={monitor} />);
    await waitFor(() => expect(rows()[0]).toContain('mcp far end up'));
  });

  /** The row, and what was dialed, for a planned hop to a capability at an address of its own. */
  async function planned(endpoints: Record<string, string>) {
    const own = 'https://server.example/api/say';
    const media = { plane: 'media' as const, media_types: ['audio/wav'] };
    const registry = createRegistry();
    registry.register({
      ...CLIENT,
      capabilities: [
        { name: 'render', inputs: [{ plane: 'media', media_types: ['audio/midi'] }], outputs: [media] },
      ],
    });
    registry.register({
      ...SERVER,
      endpoints,
      capabilities: [
        { name: 'say', endpoint: own, inputs: [media], outputs: [{ plane: 'knowledge' }] },
      ],
    });
    const dialed: string[] = [];
    const probe = httpProbe((url, init) => {
      dialed.push(`${init?.method ?? 'GET'} ${url}`);
      return Promise.resolve({ ok: true, status: 200 });
    });
    const from = { plane: 'media' as const, mediaType: 'audio/midi' };
    const routes = [{ from, to: { plane: 'knowledge' as const } }];
    render(<App discovery={{ discovery: registry, routes }} monitor={{ probe }} />);
    await waitFor(() => expect(rows()[0]).toContain('far end up'));
    return { row: rows()[0], dialed };
  }

  it('asks a provider at its own address, never by a handshake at a capability’s', async () => {
    const http = 'https://server.example/api';
    const { row, dialed } = await planned({ mcp: 'https://server.example/mcp', http });
    expect(dialed).toEqual(['POST https://server.example/mcp']);
    expect(row).toContain('far end up asked at its mcp address');
  });

  it('says so when a capability’s own address is the only one there is', async () => {
    const { row, dialed } = await planned({});
    expect(dialed).toEqual(['GET https://server.example/api/say']);
    expect(row).toContain('far end up asked at the capability’s own address');
  });
});

describe('a peer the config marks unwatchable', () => {
  const backbone: Backbone = {
    participants: [
      { identity: 'sample:agent:a' },
      { identity: 'sample:agent:b', expected: 'unwatchable' },
    ],
    connections: [{ from: 'sample:agent:a', to: 'sample:agent:b' }],
  };

  it('reads so on the page a config alone draws, with nothing watching anything', () => {
    render(<App backbone={backbone} />);
    expect(rows()[0]).toContain('unwatchable by design');
    // On the participant's own row too, which is the only place a peer with no links has.
    expect(screen.getAllByText('unwatchable by design')).toHaveLength(1);
  });

  it('reads so beside discovery whose host supplied no probe', async () => {
    const registry = createRegistry();
    render(<App backbone={backbone} discovery={{ discovery: registry }} monitor={{}} />);
    await waitFor(() => expect(rows()[0]).toContain('unwatchable by design'));
  });

  it('reads so from the text of a config, the way the shipped page gets one', () => {
    const config = readStudioConfig(
      JSON.stringify({ format: STUDIO_CONFIG_FORMAT, ...backbone }),
    );
    expect(config.problems).toEqual([]);
    render(<App backbone={config.backbone} cards={config.cards} problems={config.problems} />);
    expect(rows()[0]).toContain('unwatchable by design');
  });
});
