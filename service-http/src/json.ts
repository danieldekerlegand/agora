/**
 * JSON in, JSON out — the request/response half of the shared plumbing.
 *
 * Nothing here knows a route or a verb. It reads a body, writes a body, and raises the one
 * error a *transport* can raise on its own authority: the request was not well-formed enough
 * to hand to a service at all.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * A 4xx the transport raises for a malformed request — distinct from every service's own
 * domain error (`ManifestError`, `GrantError`, `SyncError`), which says a well-formed request
 * was refused. Handlers catch the two separately and answer with different bodies.
 *
 * The field is assigned in the constructor body rather than declared as a parameter property:
 * the services run as `node src/main.ts` under Node's strip-only loader, which rejects
 * parameter properties outright (CLAUDE.md).
 */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** The body as an object, or a 400. An array is not an object here — a route that wants a list
 * says so, and `Array.isArray` passing a `typeof === 'object'` test is the classic way it does
 * not notice. */
export function requireObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'expected a JSON object body');
  }
  return body as Record<string, unknown>;
}

/**
 * The request body, parsed. An EMPTY body resolves `undefined` rather than rejecting: several
 * routes take an optional filter object, and "you sent nothing" is a legitimate request there,
 * not a malformed one.
 *
 * `malformed` is the error a body that is present but unparseable rejects with, and it is a
 * parameter because the status is the SERVICE's decision: the registry answers 400, the grant
 * issuer 422, and the knowledge bridge raises its own `SyncError` so its handler can treat a
 * bad body exactly like every other admission refusal. Defaulting it here would quietly make
 * one of those three wrong.
 */
export function readJson(
  req: IncomingMessage,
  malformed: () => Error = () => new HttpError(400, 'request body is not valid JSON'),
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (raw === '') return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(malformed());
      }
    });
    req.on('error', reject);
  });
}

/**
 * A JSON response. `undefined` sends an EMPTY body, not the four bytes `"null"` — a 204-shaped
 * answer and a JSON `null` are different claims, and `JSON.stringify(undefined)` returns
 * `undefined` rather than a string, so the guard is what keeps `res.end` off its own
 * `undefined` overload. Two of the four services guarded and two did not; the guarded spelling
 * is the one that is right for a reason rather than by accident.
 */
export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(payload);
}
