# @agora/service-http

The `node:http` plumbing the control-plane services repeat — **transport only**. No protocol,
no koine spec, no vocabulary: a port out of an environment string, a JSON body in, a JSON body
out, the 4xx a malformed request raises, and the 403 a web page gets.

It exists because four services had each hand-rolled the same four helpers.
`docs/reference/dead-code-inventory.md` §D found `parsePort` four times byte-identical,
`readJson` four times identical but for the error type, `requireObject` and `HttpError` twice
byte-identical, and `sendJson` in **two spellings** — one that guarded `undefined` into `''`
before `res.end` and one that did not. Node ends with an empty body either way today, so that
divergence was invisible, which is exactly how two implementations of one behaviour drift apart
unnoticed.

`private: true`, and it stays that way. `@agora/sdk` and `@agora/schemas` are the only packages
that leave this repo; this one is an internal convenience for the services in this tree and
publishes no surface anyone could depend on.

**What does NOT belong here.** Anything a caller could observe as protocol — a route table,
a KCB verb, an error *vocabulary*, a manifest shape. Each service owns its own routes, its
own domain errors (`GrantError`, `SyncError`, `ManifestError`) and what it refuses on their
account. This package only knows how to put bytes on a socket, with one refusal of its own
(below). `readJson` takes the error to reject with as an argument for that reason: the
status a malformed body earns is the service's decision, not the transport's, and the grant
issuer's 422 differs from the registry's 400 on purpose.

`refusePages` is that one refusal, here because it is the same for all four. A browser lets
any open page send a request to a service on the same machine, and marks every one that is
more than a read with an `Origin` header, so those are refused before a route sees them.

The examples under `examples/` deliberately do **not** use it. They depend on the published SDK
only and must stay copy-and-runnable under Node's strip-only loader, so their own `send`/
`readJson` copies are a stated rule rather than a duplication finding — see `CLAUDE.md`.
