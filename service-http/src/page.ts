/**
 * Refusing requests a web page makes.
 *
 * A browser runs whatever page its user opens, and lets that page send a request to any address
 * the browser can reach, these services included. It hides the answer but not the request, so
 * without a check any page could change what a service holds. Every request a page makes that is
 * more than a read carries an `Origin` header. A caller that is not a page sends none.
 *
 * There is no list of pages to let through, because no service here lets a page read its answers.
 */
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';

import { sendJson } from './json.ts';

/** What a page may still send. The most one does is cache what the resolver's authority answered. */
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** `handler`, with a 403 in front of it for any request from a web page that is not a read. */
export function refusePages(handler: RequestListener): RequestListener {
  return (req: IncomingMessage, res: ServerResponse) => {
    if (req.headers.origin === undefined || READS.has(req.method ?? '')) return handler(req, res);
    sendJson(res, 403, { error: 'Forbidden', message: 'this service does not serve web pages' });
  };
}
