/**
 * A captured session with the provider-router, replayed as a `fetch`.
 *
 * The console's gate must not open a socket, and a hand-written stub would only prove the
 * console agrees with itself. So `provider-router.session.json` is a *capture* of the real
 * zero-spend router — the agent card it publishes and the exact exchange this scenario
 * makes — and `provider-router/tests/test_conformance_fixture.py` asserts the capture is
 * still current. Same cross-language pin the registry's manifest fixture uses (US-AG4).
 *
 * {@link replaySession} is deliberately strict: a POST whose body differs from the
 * captured request by one field is refused with a 409, not answered. That is what makes
 * this a round-trip proof rather than a canned response — the console has to build the
 * request the router was actually asked, or the scenario goes red.
 */
import { agentCardUrl } from '@agora/registry';
import { canonicalJson, type Json } from '@agora/schemas';

import type { HttpFetch, HttpRequestInit, HttpResponse } from '../kcs/http.ts';

import session from './provider-router.session.json' with { type: 'json' };

/** Where the capture was taken from — the router's own default bind address. */
export const CAPTURED_FROM: string = session.captured_from;

/** The AgentCard the registry crawls in the replay. */
export const CAPTURED_CARD: unknown = session.card;

/** The one exchange the scenario makes. */
export const CAPTURED_EXCHANGE = session.exchange;

const CARD_URL = agentCardUrl(CAPTURED_FROM);
const EXCHANGE_URL = `${CAPTURED_FROM}${CAPTURED_EXCHANGE.path}`;

function respond(status: number, body: unknown): HttpResponse {
  return {
    ok: status < 400,
    status,
    headers: { get: () => null },
    json: () => Promise.resolve(body),
  };
}

/** Key-order-independent comparison — the router hashes a canonicalised body, so do we. */
function sameRequest(body: string | undefined): boolean {
  if (body === undefined) return false;
  try {
    return canonicalJson(JSON.parse(body) as Json) === canonicalJson(CAPTURED_EXCHANGE.request as Json);
  } catch {
    return false;
  }
}

/**
 * A `fetch` that answers exactly what the captured router answered, and nothing else.
 *
 * `dialed` records every URL it was handed — the same discipline as the router's
 * `recording_transport`: a zero-spend claim is about what was *contacted*, so a test
 * asserts the list, not just the winner.
 */
export function replaySession(dialed: string[] = []): HttpFetch {
  return (url: string, init?: HttpRequestInit): Promise<HttpResponse> => {
    dialed.push(url);
    if (url === CARD_URL) return Promise.resolve(respond(200, CAPTURED_CARD));
    if (url === EXCHANGE_URL) {
      if (!sameRequest(init?.body)) {
        return Promise.resolve(
          respond(409, { detail: `console sent a request the capture does not cover: ${init?.body ?? ''}` }),
        );
      }
      return Promise.resolve(respond(CAPTURED_EXCHANGE.status, CAPTURED_EXCHANGE.response));
    }
    return Promise.resolve(respond(404, { detail: `nothing captured at ${url}` }));
  };
}
