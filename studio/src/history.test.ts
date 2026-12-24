/**
 * Uptime is a duration, so it has to be counted — and the counting is all this module does.
 *
 * The passes below run through the real `monitorConnections` over a real `topologyOf` graph
 * (the manifests are sample data authored here — the `.example` hostnames say so), with a
 * probe that answers whatever the test needs and a clock the test moves. That is what makes
 * the claims assertable: an `up` connection accrues uptime across passes, a status change
 * resets the clock, and a connection nobody watched accrues nothing at all.
 */
import { describe, expect, it } from 'vitest';

import { monitorConnections, unwatchedConnections, type Observation } from './connection.ts';
import { connectionKey, trackConnections, uptimeOf, type ConnectionRecord } from './history.ts';
import { topologyOf, type Topology, type TopologyEdge, type TopologyNode } from './topology.ts';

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

const OTHER: TopologyNode = {
  identity: 'sample:agent:other',
  address: { identity: 'sample:agent:other', endpoints: { mcp: 'https://other.example/mcp' } },
  reachable: true,
  discovered: true,
};

/** The graph the log is kept over: one link out to each peer named. */
function fabric(...peers: TopologyNode[]): Topology {
  return topologyOf({
    nodes: [CALLER, ...peers],
    observed: {
      connections: peers.map((peer) => ({ from: CALLER.identity, to: peer.identity })),
    },
  });
}

/** One monitoring pass, taken at `at`, with every connection answering the same way. */
async function pass(
  previous: ConnectionRecord[] | null,
  topology: Topology,
  at: number,
  answer: Omit<Observation, 'at'>,
): Promise<ConnectionRecord[]> {
  const monitored = await monitorConnections(topology, { probe: () => ({ ...answer, at }) });
  return trackConnections(previous, monitored);
}

/** The one record on a single-link graph. */
function only(records: readonly ConnectionRecord[]): ConnectionRecord {
  expect(records).toHaveLength(1);
  const [record] = records;
  if (!record) throw new Error('the pass recorded no connection');
  return record;
}

describe('a connection that keeps working accumulates uptime', () => {
  it('counts from the first reading that saw the status, across every pass since', async () => {
    const graph = fabric(PEER);
    const first = await pass(null, graph, 1_000, { answered: true, status: 200 });
    expect(only(first).health.status).toBe('up');
    expect(only(first).since).toBe(1_000);
    expect(uptimeOf(only(first))).toBe(0);

    const later = await pass(first, graph, 61_000, { answered: true, status: 200 });
    // Same status, so the clock is the one that started a minute ago — not this reading's.
    expect(only(later).since).toBe(1_000);
    expect(uptimeOf(only(later))).toBe(60_000);
    expect(only(later).errors).toEqual([]);
  });

  it('starts a new clock the moment the status changes, in either direction', async () => {
    const graph = fabric(PEER);
    const up = await pass(null, graph, 1_000, { answered: true, status: 200 });
    const down = await pass(up, graph, 31_000, { answered: false, reason: 'connection refused' });

    expect(only(down).health.status).toBe('down');
    expect(only(down).since).toBe(31_000);
    expect(only(down).heldMs).toBe(0);
    expect(uptimeOf(only(down))).toBeUndefined();

    const recovered = await pass(down, graph, 41_000, { answered: true, status: 200 });
    expect(only(recovered).since).toBe(41_000);
    expect(uptimeOf(only(recovered))).toBe(0);
  });
});

describe('a connection remembers what it said when it broke', () => {
  it('keeps the far end’s own words, newest first', async () => {
    const graph = fabric(PEER);
    const refused = await pass(null, graph, 1_000, {
      answered: true,
      status: 503,
      reason: 'upstream is busy',
    });
    const silent = await pass(refused, graph, 2_000, {
      answered: false,
      reason: 'connection refused',
    });

    expect(only(silent).errors.map((error) => error.detail)).toEqual([
      'connection refused',
      'upstream is busy',
    ]);
    expect(only(silent).errors[0]?.status).toBe('down');
    expect(only(silent).errors[1]?.status).toBe('degraded');
  });

  it('collapses a repeated failure into one row with a count, not a log file', async () => {
    const graph = fabric(PEER);
    let records = await pass(null, graph, 1_000, { answered: false, reason: 'timed out' });
    for (const at of [2_000, 3_000, 4_000]) {
      records = await pass(records, graph, at, { answered: false, reason: 'timed out' });
    }

    expect(only(records).errors).toHaveLength(1);
    expect(only(records).errors[0]).toMatchObject({ detail: 'timed out', count: 4, at: 4_000 });
    // Still down all along: one outage, timed from the first reading that saw it.
    expect(only(records).heldMs).toBe(3_000);
  });

  it('keeps only the most recent failures, and keeps them through a recovery', async () => {
    const graph = fabric(PEER);
    let records: ConnectionRecord[] | null = null;
    for (let nth = 1; nth <= 4; nth += 1) {
      records = await pass(records, graph, nth * 1_000, {
        answered: false,
        reason: `failure ${nth}`,
      });
    }
    records = trackConnections(
      records,
      await monitorConnections(graph, {
        probe: () => ({ answered: true, status: 200, at: 9_000 }),
      }),
      { keep: 2 },
    );

    // A recovery does not erase what it recovered from — that is the most useful minute of
    // the panel's life. The bound applies as failures arrive; recovery adds none.
    expect(only(records).health.status).toBe('up');
    expect(only(records).errors.map((error) => error.detail)).toEqual([
      'failure 4',
      'failure 3',
      'failure 2',
      'failure 1',
    ]);
  });
});

describe('the log claims nothing it did not observe', () => {
  it('gives an unwatched connection no uptime and no failures', () => {
    const graph = fabric(PEER);
    const records = trackConnections(null, unwatchedConnections(graph), { now: () => 5_000 });

    expect(only(records).health.status).toBe('unknown');
    expect(only(records).heldMs).toBeUndefined();
    expect(uptimeOf(only(records))).toBeUndefined();
    expect(only(records).errors).toEqual([]);
  });

  it('drops the history of a connection that is no longer on the graph', async () => {
    const both = fabric(PEER, OTHER);
    const watched = await pass(null, both, 1_000, { answered: true, status: 200 });
    expect(watched).toHaveLength(2);

    const remaining = await pass(watched, fabric(PEER), 61_000, { answered: true, status: 200 });
    // Nothing to reap: the record is keyed off the pass that just landed.
    expect(remaining.map((record) => record.to)).toEqual([PEER.identity]);
    expect(uptimeOf(only(remaining))).toBe(60_000);
  });

  it('keys a connection the way the graph draws it, so the two are the same rows', () => {
    const [edge] = fabric(PEER).edges;
    if (!edge) throw new Error('the graph drew no connection');
    expect(connectionKey(edge)).toContain(PEER.identity);
    // Scope is not part of it: the same link re-typed by the index is the same link.
    const reScoped: TopologyEdge = { ...edge, scope: 'external' };
    expect(connectionKey(edge)).toBe(connectionKey(reScoped));
  });
});

describe('a far end whose address goes away', () => {
  /** The same peer after the host re-read its card and got nothing: no address left to dial. */
  const GONE: TopologyNode = {
    ...PEER,
    address: { identity: PEER.identity, endpoints: {} },
    reachable: false,
  };
  const up = { answered: true, status: 200 };

  it('reads down and keeps the history the connection had, rather than turning unknown', async () => {
    const before = await pass(null, fabric(PEER), 1_000, up);
    const clocked = { now: () => 61_000 };
    const lost = only(
      trackConnections(before, await monitorConnections(fabric(GONE), { probe: () => up }), clocked),
    );

    expect(lost.key).toBe(only(before).key);
    expect(lost.transport).toBe('mcp');
    expect(lost.health.status).toBe('down');
    expect(lost.errors[0]?.detail).toMatch(/no longer publishes the address/);

    const later = only(
      trackConnections([lost], await monitorConnections(fabric(GONE), { probe: () => up }), {
        now: () => 91_000,
      }),
    );
    expect(later.heldMs).toBe(30_000);
    expect(later.errors).toHaveLength(1);
    expect(later.errors[0]?.count).toBe(2);

    // It comes back under the name it always had, with what went wrong still on the row.
    const back = only(await pass([later], fabric(PEER), 121_000, up));
    expect(back.health.status).toBe('up');
    expect(back.errors).toHaveLength(1);
  });

  it('stays unknown for a peer that never published one', async () => {
    const once = trackConnections(null, await monitorConnections(fabric(GONE), { probe: () => up }));
    const twice = trackConnections(once, await monitorConnections(fabric(GONE), { probe: () => up }));
    expect(only(twice).health.status).toBe('unknown');
    expect(only(twice).heldMs).toBeUndefined();
  });

  /** The peer as it is found on one pass: at these addresses, or not read for this reason. */
  const found = (endpoints: Record<string, string>, problem?: string): TopologyNode => ({
    ...GONE,
    address: { identity: PEER.identity, endpoints },
    ...(problem && { problem }),
  });
  const mcp = 'https://peer.example/mcp';
  const refused = { answered: false, reason: 'refused' };

  it('keeps one history while the far end’s addresses come, change and go', async () => {
    let log = await pass(null, fabric(found({ mcp })), 1_000, refused);
    log = await pass(log, fabric(found({ manifest: 'https://peer.example/m' })), 2_000, refused);
    log = await pass(log, fabric(found({ a2a: 'https://peer.example/card' })), 3_000, refused);

    expect(only(log).heldMs).toBe(2_000);
    expect(only(log).errors).toEqual([{ detail: 'refused', status: 'down', at: 3_000, count: 3 }]);
  });

  it('still shows what the host could not read, once the peer is back', async () => {
    const lost = await pass(null, fabric(found({}, 'fetch failed')), 1_000, up);
    expect(only(lost).health.status).toBe('down');

    const back = only(await pass(lost, fabric(found({ mcp })), 2_000, up));
    expect(back.health.status).toBe('up');
    expect(back.errors[0]?.detail).toBe('fetch failed');
  });

  it('follows two links that were one row while the far end’s address said they were', async () => {
    const graph = (node: TopologyNode): Topology =>
      topologyOf({
        nodes: [CALLER, node],
        observed: {
          connections: [
            { from: CALLER.identity, to: PEER.identity, transport: 'mcp' },
            { from: CALLER.identity, to: PEER.identity },
          ],
        },
      });
    const before = await pass(null, graph(PEER), 1_000, up);
    expect(before).toHaveLength(1);

    const apart = trackConnections(
      before,
      await monitorConnections(graph(GONE), { probe: () => up }),
    );
    expect(apart.map((record) => record.health.status)).toEqual(['down', 'down']);
  });

  it('is still declared when a neighbour publishes the same address', async () => {
    const beside = { ...OTHER, address: { identity: OTHER.identity, endpoints: { mcp } } };
    const graph = (peer: TopologyNode): Topology =>
      topologyOf({
        nodes: [CALLER, peer, beside],
        observed: { connections: [{ from: CALLER.identity, to: PEER.identity }] },
      });
    const before = await pass(null, graph(PEER), 1_000, refused);
    const after = trackConnections(
      before,
      await monitorConnections(graph(GONE), { probe: () => up }),
      { now: () => 61_000 },
    );
    expect(only(after).health.status).toBe('down');
    expect(only(after).heldMs).toBe(60_000);
  });

  it('is not declared of a peer that still publishes one studio cannot dial', async () => {
    const before = await pass(null, fabric(PEER), 1_000, refused);
    const moved = { ...found({ events: 'wss://peer.example' }), reachable: true };
    const after = only(await pass(before, fabric(moved), 2_000, up));
    expect(after.health.status).toBe('unknown');
    expect(after.errors.map((error) => error.detail)).toEqual(['refused']);
  });

  it('keeps the watched history when an unwatched row merges into it', async () => {
    const never = { ...GONE, identity: 'sample:agent:never' };
    const links = {
      connections: [never, PEER].map((peer) => ({ from: CALLER.identity, to: peer.identity })),
    };
    const apart = topologyOf({ nodes: [CALLER, never, PEER], observed: links });
    const before = await pass(null, apart, 1_000, refused);
    expect(before.map((record) => record.health.status)).toEqual(['unknown', 'down']);

    const one = { ...GONE, aliases: [never.identity] };
    const merged = topologyOf({ nodes: [CALLER, one], observed: links });
    const record = only(await pass(before, merged, 2_000, up));
    expect(record.health.status).toBe('down');
    expect(record.errors.map((error) => error.detail)).toContain('refused');
  });

  it('keeps the history of a link restated under its far end’s new name', async () => {
    // The peer re-registered; the resolver keeps the old identity as the entity's own.
    const renamed = { ...PEER, aliases: ['sample:agent:peer-new'] };
    const restated = topologyOf({
      nodes: [CALLER, renamed],
      observed: { connections: [{ from: CALLER.identity, to: 'sample:agent:peer-new' }] },
    });
    const before = await pass(null, fabric(PEER), 1_000, refused);
    const after = only(await pass(before, restated, 61_000, refused));
    expect(after.heldMs).toBe(60_000);
    expect(after.errors[0]?.count).toBe(2);
  });
});
