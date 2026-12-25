import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { refusePages, sendJson } from './index.ts';

let server: Server;
let port: number;
let reached: string[];

beforeAll(async () => {
  server = createServer(
    refusePages((req, res) => {
      reached.push(req.method ?? '');
      sendJson(res, 200, {});
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  reached = [];
});

/** `node:http` rather than `fetch`, which leaves an empty or repeated header out. */
const send = (method: string, headers: Record<string, string | string[]>): Promise<number> =>
  new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, headers }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode ?? 0));
    });
    req.on('error', reject);
    req.end(method === 'GET' || method === 'HEAD' ? undefined : '{}');
  });

describe('a request from a web page', () => {
  it.each([
    ['http://127.0.0.1:5173'],
    ['null'],
    [''],
    [['http://a.example', 'http://b.example']],
  ])('is refused before the service sees it, whatever its origin: %j', async (origin) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(await send(method, { origin, 'content-type': 'text/plain' })).toBe(403);
    }
    expect(reached).toEqual([]);
  });

  it('is let through when it only reads', async () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      expect(await send(method, { origin: 'http://a.example' })).toBe(200);
    }
  });

  it('is told apart by its Origin header alone, so other callers are served', async () => {
    expect(await send('POST', { 'content-type': 'text/plain' })).toBe(200);
    expect(reached).toEqual(['POST']);
  });
});
