// @vitest-environment node
//
// Real sockets, so: the Node environment rather than the console's default jsdom. Nothing in
// here is a double — the servers bind ephemeral ports on the loopback interface, the console
// dials them with the platform `fetch`, and the bytes cross the kernel.
/**
 * The suite over **live links** — the property this whole area exists for.
 *
 * `kcs/scenarios/*.test.ts` replay the encoded documents against bundled fixtures with the
 * network nailed shut. That proves the encoding is well-formed. These tests take the **same**
 * documents, unedited, and run them against a participant that is actually listening: a real
 * `/.well-known/agent-card.json` crawl, a real MCP `initialize` → `tools/list` →
 * `tools/call` handshake (and a real A2A agent-card → `message/send` one), a real refusal at
 * a real HTTP status.
 *
 * Three things are held to account here, and all three are the same worry from different
 * sides: **a suite that was never run must never be able to look green.**
 */
import { parseManifest } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { FORMAT_STRESS, ANALYZER, MEDIASTORE } from '../kcs/scenarios/format-stress.ts';
import { FORMAT_STRESS_ANALYZER } from '../fixtures/koine.ts';
import {
  closePeers,
  guardedFixtures,
  promoteStandins,
  runLiveScenario,
  UnreachableParticipantError,
  type LiveScenarioResult,
} from './run.ts';
import { startPeer, type LiveTransport } from './peer.ts';
import { bundledStandins } from '../fixtures/standins.ts';
import { parseFixture, type StandinFixture } from '../kcs/standin.ts';

/** One bundled recording, or a loud failure — a test that ran on an empty fixture proves nothing. */
function fixtureAt(path: string): StandinFixture {
  const document = bundledStandins()[path];
  if (document === undefined) throw new Error(`no bundled fixture at ${path}`);
  return parseFixture(document, path);
}

/** Promote `analyzer` and run `kcs:format-stress` over the transport named. */
async function liveRun(transport: LiveTransport): Promise<LiveScenarioResult> {
  const peers = await promoteStandins(FORMAT_STRESS, [ANALYZER], { transport });
  try {
    return await runLiveScenario({ scenario: FORMAT_STRESS, peers });
  } finally {
    await closePeers(peers);
  }
}

/** The exchange legs one participant's traffic recorded, in order — `initialize`, `tools/call`, … */
function legs(result: LiveScenarioResult, identity: string): string[] {
  return result.report.observations
    .filter((entry) => entry.participant === identity)
    .map((entry) => entry.detail.step)
    .filter((step): step is string => typeof step === 'string');
}

describe('an encoded scenario over a real MCP connection', () => {
  it('completes end to end with zero transport-level failures', async () => {
    const result = await liveRun('mcp');

    expect(result.transportFailures).toEqual([]);
    expect(
      result.green,
      `kcs:format-stress went red over live links: ${JSON.stringify(
        result.report.steps.filter((step) => step.status !== 'passed'),
      )}`,
    ).toBe(true);
    // Real elapsed time, not an injected counter: a live run's cost is a fact about the run.
    expect(result.durationMs).toBeGreaterThan(0);
  });

  it('dials the peer over MCP itself — the handshake is on the log, leg by leg', async () => {
    const result = await liveRun('mcp');

    // What a peer would actually dial: the console's own MCP wire, three legs of the
    // Streamable-HTTP handshake, against the address the crawled manifest advertised.
    expect(legs(result, ANALYZER)).toEqual(
      expect.arrayContaining(['initialize', 'tools/list', 'tools/call']),
    );
    const analyzer = result.participants.find((entry) => entry.identity === ANALYZER);
    expect(analyzer?.transport).toBe('mcp');
    expect(analyzer?.endpoint).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  });

  it('records the participant, the endpoint and the duration beside the result', async () => {
    const result = await liveRun('mcp');
    const analyzer = result.participants.find((entry) => entry.identity === ANALYZER);

    expect(analyzer?.mode).toBe('live');
    expect(analyzer?.endpoint).toBeDefined();
    expect(analyzer?.dialMs).toBeGreaterThanOrEqual(0);
    expect(analyzer?.exchanges).toBeGreaterThan(0);
  });

  it('refuses the over-ceiling invoke at the status the peer served, not a synthesised one', async () => {
    const result = await liveRun('mcp');
    const refused = result.report.steps.find((step) => step.id === 'over-ceiling-invoke');

    // KCS delta O over a real socket: the fixture's 402 travelled as an HTTP 402 and came
    // back as the refusal `refused(step)` asserts on. A gate that has never refused anything
    // is a number in a manifest.
    expect(refused?.status).toBe('passed');
    expect(refused?.refused?.status).toBe(402);
    expect(refused?.refused?.reason).toContain('budget_units');
  });
});

describe('the same document over a real A2A connection', () => {
  it('completes end to end when the peer publishes A2A instead of MCP', async () => {
    const result = await liveRun('a2a');

    expect(result.transportFailures).toEqual([]);
    expect(result.green).toBe(true);
    // The agent card is fetched and the task is sent to the address the card named — the
    // transport is chosen from the manifest, never from the scenario.
    expect(legs(result, ANALYZER)).toEqual(
      expect.arrayContaining(['agent-card', 'message/send']),
    );
    expect(result.participants.find((entry) => entry.identity === ANALYZER)?.transport).toBe('a2a');
  });
});

it('names no A2A address on the card of a peer that answers only MCP', async () => {
  const peer = await startPeer({ identity: ANALYZER, fixture: fixtureAt(FORMAT_STRESS_ANALYZER) });
  try {
    const card = (await (await fetch(peer.cardUrl)).json()) as { url?: string };
    expect(card.url).toBeUndefined();
    expect(Object.keys(parseManifest(card).endpoints)).toContain('mcp');
    expect(parseManifest(card).endpoints.a2a).toBeUndefined();
  } finally {
    await peer.close();
  }
});

it('answers a task sent to the address its card states', async () => {
  const peer = await startPeer({
    identity: ANALYZER, fixture: fixtureAt(FORMAT_STRESS_ANALYZER), transport: 'a2a',
  });
  try {
    const card = parseManifest(await (await fetch(peer.cardUrl)).json());
    const params = { message: { role: 'user', parts: [{ kind: 'text', text: 'x' }], messageId: 'm' } };
    const response = await fetch(card.endpoints.a2a ?? '', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params }),
    });
    expect(await response.json()).toMatchObject({ jsonrpc: '2.0', id: 1 });
  } finally {
    await peer.close();
  }
});

describe('what was live and what was stood in for', () => {
  it('says so per participant, in one place', async () => {
    const result = await liveRun('mcp');
    const modes = Object.fromEntries(
      result.participants.map((entry) => [entry.identity, entry.mode]),
    );

    expect(modes).toEqual({ [ANALYZER]: 'live', [MEDIASTORE]: 'standin' });
    const mediastore = result.participants.find((entry) => entry.identity === MEDIASTORE);
    expect(mediastore?.fixtures).toBe('fixtures/koine/format-stress/mediastore.json');
    expect(mediastore?.endpoint).toBeUndefined();
  });
});

describe('a live run that cannot reach a participant', () => {
  it('fails loudly and names it, rather than replaying its recording', async () => {
    // A peer that was listening and is not any more — the ordinary way a live run breaks.
    const peer = await startPeer({ identity: ANALYZER, fixture: fixtureAt(FORMAT_STRESS_ANALYZER) });
    await peer.close();

    const failure = await runLiveScenario({ scenario: FORMAT_STRESS, peers: [peer] }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(UnreachableParticipantError);
    expect((failure as UnreachableParticipantError).identity).toBe(ANALYZER);
    expect((failure as Error).message).toContain(ANALYZER);
    expect((failure as Error).message).toContain(peer.cardUrl);
  });

  it('will not fall back to the recording even if something asks for it', async () => {
    const load = guardedFixtures(FORMAT_STRESS, new Set([ANALYZER]), () =>
      Promise.resolve({ invoke: {} }),
    );

    await expect(load(FORMAT_STRESS_ANALYZER)).rejects.toThrow(ANALYZER);
    // A participant that is genuinely stood in for is loaded as usual — the guard closes one
    // door, not the delta-N mechanism itself.
    await expect(load('fixtures/koine/format-stress/mediastore.json')).resolves.toBeDefined();
  });

  it('refuses an address serving a manifest for somebody else', async () => {
    const peer = await startPeer({ identity: ANALYZER, fixture: fixtureAt(FORMAT_STRESS_ANALYZER) });
    try {
      // The address is dialed as `mediastore`, and the manifest served there says `analyzer`.
      // Indexing it would publish a wrong address to every peer that later looked mediastore
      // up — the one thing a lookup index must never do (ADR-0001 decision 3).
      await expect(
        runLiveScenario({
          scenario: FORMAT_STRESS,
          peers: [{ ...peer, identity: MEDIASTORE }],
        }),
      ).rejects.toBeInstanceOf(UnreachableParticipantError);
    } finally {
      await peer.close();
    }
  });
});
