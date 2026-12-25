/**
 * The service as an operator starts it: from environment variables, against a server that holds
 * what koine publishes and answers 404 for everything else. `koine-fixture-drift.test.ts` in
 * `schemas/` is what keeps these files the ones koine has today.
 */
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { KOINE_VOCABULARY } from '@agora/schemas/fixtures';
import { afterEach, describe, expect, it } from 'vitest';

import { startKnowledgeSync, type StartedKnowledgeSync } from './main.ts';
import type { GroundingPack } from './pack.ts';
import type { SyncReceipt } from './sync.ts';

const servers: Server[] = [];
let bridge: StartedKnowledgeSync | undefined;

async function serve(listener: RequestListener): Promise<string> {
  const server = createServer(listener);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

afterEach(async () => {
  await bridge?.service.close();
  bridge = undefined;
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

describe('startKnowledgeSync', () => {
  it('starts against koine and delivers a pack', async () => {
    const missing: string[] = [];
    const koine = await serve((req, res) => {
      const file = KOINE_VOCABULARY.find(({ path }) => req.url === `/${path}`);
      if (file === undefined) missing.push(req.url ?? '');
      res.writeHead(file === undefined ? 404 : 200).end(file?.text);
    });
    const received: GroundingPack[] = [];
    const consumer = await serve((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        received.push(JSON.parse(body) as GroundingPack);
        res.writeHead(202).end();
      });
    });

    bridge = await startKnowledgeSync({
      AGORA_KNOWLEDGE_CONSUMER: `${consumer}/kgp/packs`,
      AGORA_KNOWLEDGE_CONSUMER_IDENTITY: 'archive:agent:authority',
      AGORA_KNOWLEDGE_REGISTRY: koine,
      AGORA_KNOWLEDGE_PORT: '0',
    });
    const response = await fetch(`http://${bridge.host}:${String(bridge.port)}/claims`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        producer: 'herbarium',
        claims: [
          {
            world: 'herbarium:world:consensus-reality',
            relation: 'eval:evaluated_by',
            args: ['herbarium:ent:specimen-14821', 'herbarium:agent:curator'],
            confidence: 0.9,
            license: 'CC-BY-4.0',
            prov: { source: 'herbarium', confidence: 0.9 },
          },
        ],
      }),
    });

    expect(missing).toEqual([]);
    expect(response.status).toBe(200);
    expect((await response.json()) as SyncReceipt).toMatchObject({
      delivered: true,
      rejected: [],
    });
    expect(received).toHaveLength(1);
    expect(received[0]?.assertions).toHaveLength(1);
  });

  it('does not start when the address serves no vocabulary', async () => {
    const empty = await serve((_req, res) => res.writeHead(404).end());
    await expect(
      startKnowledgeSync({
        AGORA_KNOWLEDGE_CONSUMER: `${empty}/kgp/packs`,
        AGORA_KNOWLEDGE_CONSUMER_IDENTITY: 'archive:agent:authority',
        AGORA_KNOWLEDGE_REGISTRY: empty,
        AGORA_KNOWLEDGE_PORT: '0',
      }),
    ).rejects.toThrow(/relations\.tsv/);
  });
});
