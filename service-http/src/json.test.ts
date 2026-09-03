import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { HttpError, readJson, requireObject, sendJson } from './json.ts';

/** One throwaway service that round-trips whatever a test posts, over a real socket. */
let server: Server;
let base: string;

class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      try {
        if (url.pathname === '/echo') return sendJson(res, 200, await readJson(req));
        if (url.pathname === '/object') return sendJson(res, 200, requireObject(await readJson(req)));
        if (url.pathname === '/own-error') {
          return sendJson(res, 200, await readJson(req, () => new DomainError('not my JSON')));
        }
        if (url.pathname === '/nothing') return sendJson(res, 204, undefined);
        sendJson(res, 404, { error: 'NotFound' });
      } catch (err) {
        if (err instanceof HttpError) return sendJson(res, err.status, { error: err.name });
        sendJson(res, 500, { error: err instanceof Error ? err.name : 'Unknown' });
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const post = (path: string, body: string): Promise<Response> =>
  fetch(`${base}${path}`, { method: 'POST', body });

describe('a JSON body across a socket', () => {
  it('round-trips an object', async () => {
    const res = await post('/echo', JSON.stringify({ a: 1 }));
    expect(await res.json()).toEqual({ a: 1 });
  });

  it('reads an EMPTY body as undefined rather than refusing it', async () => {
    // Several routes take an optional filter; "you sent nothing" is a request, not a defect.
    const res = await post('/echo', '');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
  });

  it('rejects a body that is present but unparseable', async () => {
    const res = await post('/echo', '{ not json');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'HttpError' });
  });

  it("rejects with the SERVICE's own error when it names one", async () => {
    // The status a malformed body earns belongs to the service — the grant issuer answers 422
    // and the knowledge bridge raises its own admission error — so the transport never decides it.
    const res = await post('/own-error', '{ not json');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'DomainError' });
  });

  it('sends an empty body for undefined, not the four bytes "null"', async () => {
    const res = await fetch(`${base}/nothing`);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });

  it('always says it is JSON', async () => {
    const res = await post('/echo', JSON.stringify([1, 2]));
    expect(res.headers.get('content-type')).toBe('application/json');
  });
});

describe('requireObject', () => {
  it('passes an object through', () => {
    expect(requireObject({ a: 1 })).toEqual({ a: 1 });
  });

  it('refuses an array, a null and a scalar — each of which passes a naive typeof test', () => {
    for (const bad of [[1, 2], null, 'text', 7]) {
      expect(() => requireObject(bad)).toThrow(HttpError);
    }
  });

  it('carries the status the handler answers with', () => {
    try {
      requireObject(null);
      expect.unreachable('requireObject accepted null');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
    }
  });
});
