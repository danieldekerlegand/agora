/**
 * @agora/service-http — the `node:http` plumbing every control-plane service in this tree
 * repeats, and nothing else.
 *
 * TRANSPORT ONLY. There is no route table here, no koine verb, no manifest shape and no error
 * vocabulary: each service owns those, because each one answers for a different contract. What
 * they share is how a port comes out of an environment variable and how a JSON body crosses a
 * socket, and sharing that is why `sendJson` can no longer mean two things depending on which
 * service you are reading (see this package's README).
 *
 * They also share one refusal, `refusePages`: a web page may only read.
 *
 * `private: true`. Only `@agora/sdk` and `@agora/schemas` leave this repo.
 */
export { parsePort } from './port.ts';
export { HttpError, readJson, requireObject, sendJson } from './json.ts';
export { refusePages } from './page.ts';
