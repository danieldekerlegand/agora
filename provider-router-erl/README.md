# provider-router-erl

The **Erlang/OTP re-implementation** of the agora provider-router (`chief/80-erlang-provider-router`,
ratified in **ADR-0004**). It supersedes the Python router in `../provider-router/`
(`chief/50-provider-router-extract`) while preserving its external contract byte-for-byte — the OpenAI-compatible HTTP
surface, the KCB capability manifest, the `budget_units` spend ceilings (KCB §5), and the
always-completes / ZERO-SPEND invariant.

Language is internal (ADR-0001): this is a service over the wire, never shared as
cross-language source — which is why a third toolchain costs nothing to any caller.

> **Correction (2026-09-03) — this paragraph cited ADR-0004 as `../../koine/decisions/ADR-0004`.**
> koine holds no such file: its `decisions/` runs ADR-0001 and then ADR-0005 onward, because
> ADR-0002/0003/0004 are **deployment** records moved to the operator's private integration
> repository, which continues koine's numbering. `README.md` and `DESIGN.md` both already said
> so; this line was the one that still pointed at a path outside the repo that resolves nowhere.
>
> The tasklist ids were also ambiguous. Chief's numbering has been **reused**: `chief/80` names
> both `80-erlang-provider-router` (this app, merged `915c07f`) and `80-autonomy-posture-enforcement`
> (the only `80-` under `tasks/chief/completed/`), and `chief/50` and `chief/10` are each two
> tasklists the same way. Bare `agora:80` / `agora:50` are therefore spelled out in full here.

**This is now the canonical provider-router.** `../provider-router/` stays in the tree as the
executable specification: `test/apr_conformance_SUITE.erl` replays a corpus captured from it
and asserts every answer is the same bytes (see "Conformance" below). The cutover path is in
the root `README.md` under "The provider-router supersession".

## Layout (grows per story)

```
src/
  apr.erl                       constants — version, kcb_version, identity (mirrors __init__.py)
  apr_json.erl                  JSON codec — ORDERED objects for responses, sorted for digests
  apr_config.erl                AGORA_PROVIDER_* settings; secrets never reach describe/1
  apr_ladder.erl                the sacred ladder — tier order, AGORA_<MODALITY>_LADDER
  apr_backends.erl              tier -> a dialable backend, or why not
  apr_cost.erl                  the agora:50 price table + the budget_units ceiling (KCB §5)
  apr_placeholder.erl           the deterministic terminal tier
  apr_manifest.erl              the KCB capability manifest / A2A AgentCard (KCB §2, §6)
  apr_invoke.erl                one invocation, three transports — the shared translation
  apr_mcp.erl                   the MCP server surface: `invoke` as a tool call (KCB §4)
  apr_a2a.erl                   the A2A server surface: `invoke` as a task (KCB §4)
  apr_router.erl                resolution, the ladder walk, and the routing report
  apr_ladder_sup.erl            one modality subtree per modality
  apr_modality_sup.erl          a modality's rung workers + its permanent placeholder worker
  apr_rung_worker.erl           one gen_server per (modality, tier) — prices, then dials
  apr_placeholder_worker.erl    the terminal worker: offline, free, never refusable
  apr_grant.erl                 capability grants — verb + scope + spend ceiling (KCB §5)
  apr_bus.erl                   the subscribe registry and the fan-out (KCB §4)
  apr_subscriber.erl            one process per consumer — seen set, ledger, delivery
  apr_subscriber_sup.erl        the dynamic (temporary) tree of live subscriptions
  apr_events.erl                what a completed generation announces on the bus
  apr_assets.erl                the content-addressed store behind the fetch verb
  apr_translate.erl             the supervised port program over the Rust translator (agora:60)
  apr_transport.erl             the live dial — one TLS-verified POST, and nothing else
  apr_cors.erl                  AGORA_ALLOWED_ORIGINS — which web pages may use this router
  apr_health.erl                the byte-identical /health body
  apr_*_handler.erl             cowboy handlers: health, doctor, models, providers, manifest,
                                redirect, generate, jsonrpc (MCP + A2A), subscribe (SSE), fetch
  agora_provider_router_app.erl OTP application — boots the cowboy listener
  agora_provider_router_sup.erl top supervisor, over the ladder tree and the bus
test/
  apr_routes_tests.erl          eunit: route table == app.py surface; /health byte-identical
  apr_ladder_tests.erl          eunit: the ladder, ported from test_ladder.py
  apr_cost_tests.erl            eunit: the price table + the two safety rules (test_cost.py)
  apr_config_tests.erl          eunit: the env file — env beats file, and a key on disk is 0600
  apr_grant_tests.erl           eunit: grants, topics, event identity, asset ids (KCB §4/§5)
  apr_http_SUITE.erl            common_test: boots the app over HTTP and drives the surface
  apr_zero_spend_SUITE.erl      common_test: ZERO-SPEND / always-completes (test_zero_spend.py)
  apr_budget_SUITE.erl          common_test: the ceiling, the routing report, the manifest
  apr_subscribe_SUITE.erl       common_test: the subscribe fan-out, grants, fetch, isolation
  apr_translate_tests.erl       eunit: which vendors this node can dial, resolved not dialed
  apr_translate_SUITE.erl       common_test: a native vendor dialed through the translator
  apr_conformance_SUITE.erl     common_test: the whole surface, byte-identical to the Python
                                router; the console's session capture; the KCB version pin;
                                no key on any surface
  apr_testpaths.erl             finding console/ and schemas/ from a test run (skip if absent)
```

The router refuses to generate for a web page until `AGORA_ALLOWED_ORIGINS` lists its origin. The
format is in the Python router's
[settings table](../provider-router/README.md#deploy-contract--the-standalone-config-surface).

## Conformance

The supersession gate. `apr_conformance_SUITE` drives a request corpus over real HTTP against
the running application and asserts the answers are **the same bytes** the Python router
returns — not merely equivalent JSON. Key order, float spelling and separators are contract: a
relayed upstream body must survive the round trip unchanged, and a digest is taken over bytes.

- `test/apr_conformance_SUITE_data/python-surface.json` is the corpus, captured from the Python
  app by `capture_python_surface.py` in the same directory (which carries its own regenerate
  command). Three environments — **bare**, where every modality falls to the placeholder;
  **keyed**, where a ceiling of zero refuses the paid rung without dialing it; and **browser**,
  where one web origin may use the router. Between them they cover the five generation routes,
  the five reads, the 308 off the legacy manifest path and the refusal of an unreadable ceiling.
  Nothing in the capture opens a socket to a vendor, so it is reproducible and free.
- `console/src/fixtures/provider-router.session.json` is pinned separately: it is a *third*
  party's copy of the same exchange, replayed by the conformance console instead of opening a
  socket. The Erlang router has to satisfy the identical fixture, or the console's scenario has
  stopped being a capture of the router it claims to describe.
- `schemas/src/versions.ts` pins `kcb_version`, exactly as `test_skeleton.py` pins the Python
  constant — a spec bump turns this gate red too.
- No secret reaches any surface: keys are redacted from `/doctor`, `/health`, the model and
  vendor lists, the manifest, and from a failed rung's `reason` (`router.py::_reason`).

Both cross-area files are optional — this directory must stay extractable on its own, so an
absent `console/` or `schemas/` **skips** its case (reporting the skip) rather than failing it.

## The capability bus (KCB §4)

`subscribe` and `fetch` are verbs the spec defines for every KCB provider; the Python router
surfaced neither, so they arrive here as **additions beside** the mirrored contract, never as
edits to it (`apr_routes:contract_paths/0` vs `bus_paths/0` — the first set is what US-6's
conformance fixture pins byte-for-byte, and the AgentCard is left exactly as it was).

- `POST /v1/subscribe` opens a `text/event-stream` for a `world/<world>` or
  `capability/<name>` topic. Registration needs a grant covering `subscribe` on the topic's
  scope (§5), and the grant's `budget_units` ceiling is checked twice — once against what one
  event on a capability topic is projected to cost, so a grant that could never afford a
  delivery is refused outright, and then event by event on the stream. A grant that carries
  `expires_at` is refused once that instant has come, and an open stream ends then, with a
  `closed` event whose reason is `grant-ended`.
  There are two exceptions. An HTTP/2 client that has stopped reading may still get one event per
  stream after the end, once it reads again. And a second subscription asked for over an HTTP/1.1
  connection whose first is still open arrives only when the first closes, with what was sent by
  then. While nothing happens, a comment every 15 seconds keeps the stream open. An HTTP/2
  stream is ended, with no `closed` event, when an event has waited 60 seconds for the client to finish
  reading the one before it, unless the one waiting is `closed` itself. Many streams ended at once end
  their whole connection. A client that has stopped reading while no events come looks the same as
  one that is listening, and its stream may stay open.
- `GET /v1/assets/<digest>` is the `fetch` verb, gated by a `fetch:asset` grant in `X-Agora-Grant`:
  the token, or the whole grant as JSON, whose `expires_at` is then honoured. An asset that
  has not propagated yet is a `404` carrying `"pending": true` — "not yet" and "never" are
  different answers, and delta L says a reference is *allowed* to outrun its bytes.

Each subscription is its own process under a `temporary` `simple_one_for_one` tree, so a
consumer that cannot keep up costs only itself: publishing is a cast per subscriber and never
blocks the ladder. Events carry content-addressed ids, which is what lets the fan-out be
at-least-once — a redelivery is dropped by the subscriber, and nothing anywhere inspects
arrival order.

## Native-wire vendors and the Rust translator (agora:60)

Seven paid vendors do not speak OpenAI's wire format — `backends.py` marks them
`wire = "native"`: anthropic, gemini, replicate, elevenlabs, runway, luma, minimax. The Python
router recognises them and resolves them to `pending-adapter`: reported, never dialed. Here
they are dialable, through `translation/crates/wire` — the OpenAI ↔ vendor codec in the
translation engine — reached as an **external port program**, `apr_translate`.

A port, not a NIF, and that is the whole argument. The ladder's invariant is that no rung can
take down the node; a NIF would put third-party wire-format handling inside the BEAM's address
space, where "fail-safe" would be a claim about the Rust rather than a property of the design.
An OS process cannot do that. The worst case costs one pipe: the port dies, the next
conversion reopens it, and in the meantime the rung is an attempt like any other.

Everything about the binding is optional, and absent is a supported deployment:

- `build-translator.sh` builds the binary into `priv/` as a rebar3 compile hook, **best-effort**
  — no cargo, or no sibling `translation/`, and the gate is still green.
- With no binary, `apr_translate:enabled()` is `false`, every native vendor stays
  `pending-adapter`, and the router behaves exactly as the Python one it mirrors. Note what that
  does and does not cost: the *coverage* count is unchanged (`apr_router:dispatch_state/0` still
  reports 16 pairs) and the OpenAI-wire vendors are dialed as usual — only the native pairs go
  unreachable.
- `AGORA_TRANSLATOR=off` says the same thing deliberately; `AGORA_TRANSLATOR_BIN` names a
  specific build.
- A refused conversion is an attempt with `dialed: false` (nothing was contacted, so nothing
  could have been billed); an unreadable *response* is `dialed: true` (the vendor answered and
  may well have charged for it). ZERO-SPEND and always-completes hold in every case.

The translator owns the vendor's **path** as well as its body — where a request goes is as much
a part of a wire format as what it looks like — so a converted request carries that path back on
the backend it is dispatched with (`apr_backends:backend_url/1`).

## The transport — how a rung is actually dialed

`apr_transport.erl` is the shipped `apr_router:default_transport/0`: one POST to the address
`apr_backends:dispatch_url/1` names, with the headers `apr_backends:dispatch_headers/1` builds,
over OTP's own `httpc`. It was inert until agora:73 US-1 — the router rendered requests and sent
none, which is why "reaches seven vendors" was true of **wire coverage** and false of **dispatch**.

**Coverage and dispatch are separate questions, and `apr_router:dispatch_state/0` reports both.**
`renders` is the 16 `(vendor,modality)` pairs the codec can put into a vendor's own wire format
(`apr_backends:native_wire_coverage/0` — derived from the ladder, and asserted against the Rust
codec's own `COVERAGE` table by `apr_translate_tests`, so the two trees cannot drift apart);
`sender` is the shipped transport's `{Module, Function,
Arity}`, or `inert` for an anonymous one — the shape the pre-agora:73 default had. A
`pending-adapter` rung and an attempt with `dialed: false` are this router **reporting honestly
that it did not dial**, never evidence that it could: a test asserting only that a response came
back passes identically against a router with a live transport and a router with none, which is
how the gap sat unnoticed for two tasklists. `apr_dispatch_state_tests.erl` asserts the state
itself, so "can it dial" is answerable from the suite rather than by reading source
([the decision record](../docs/explanation/canonical-router-transport-decision.md) §6 tabulates
the two).

The transport answers exactly one question — *did the dial succeed, and what came back* — and
that is what keeps it a one-module swap. It reads no ladder, prices nothing, and knows no
ceiling; every decision about **whether** to dial stays above it, which is why a rung over budget
is still refused `dialed: false` with the vendor's socket untouched. `httpc` rather than `gun` or
`agentjido/req_llm`, for reasons recorded in
[`docs/explanation/canonical-router-transport-decision.md`](../docs/explanation/canonical-router-transport-decision.md) §5.

- Failure is never the request's problem: no address, a refused connection, a TLS rejection, a
  non-2xx answer, a body that is not JSON — each comes back `{error, _}`, which to the rung worker
  is one more rung that did not answer. Always-completes is exactly as true with a live transport
  as it was with the refusal (`apr_transport_SUITE`).
- The certificate is verified, hostname included. A node with no usable trust store fails its
  paid rungs rather than dialing them unverified — and still completes, at the free rung.
- `AGORA_HTTP_TIMEOUT_MS` (default 25000) and `AGORA_HTTP_CONNECT_TIMEOUT_MS` (default 5000) are
  the deadlines. The request deadline sits inside `apr_router`'s 30s per-rung one on purpose, so
  the worker names the failure — provider and projected cost — instead of the router recording an
  anonymous timeout.
- Reasons name the status and the address, never the vendor's response body: an attempt's
  `reason` is relayed to the caller, and the rung's own key is redacted out of it.

A gateway a deployment already runs (LiteLLM, or any other OpenAI-format proxy) is reached as an
ordinary backend through this same path — `AGORA_PROVIDER_<NAME>_BASE_URL`, no agora code.

**Which modalities that adds up to is written down, per (modality, vendor) pair**, in
[`docs/reference/live-modalities.md`](../docs/reference/live-modalities.md) — what is dialed at
which route, which pairs need the translator, which have been dialed over a real socket
(`apr_transport_SUITE` for text, `apr_media_SUITE` for image and speech) and which so far only
render. It also records the limits loopback cannot see: a translated request carries a path and a
body and **no headers**, which is what a vendor wanting its credential under another header name,
or a per-request control header, would need. A consumer repo replacing its own ladder with this
router should check that page rather than assume the matrix is full.

## The manifest paths

`app.py` serves the A2A AgentCard — the KCB manifest folded onto it as a named extension
(capability-bus.md §2/§6) — at `/.well-known/agent-card.json`, and answers the pre-0.3.0
`/.well-known/kcb-manifest.json` with a **308** onto it. Both are registered here, with the
same statuses and the same bodies: a 0.2.0 crawler must land on the authoritative document
rather than a dead address, and byte-for-byte conformance (US-6) is judged against the card.

## The invoke transports

KCB §4 maps `invoke` onto an MCP tool call (`/mcp`) and an A2A task (`/a2a`), and both are
served here exactly as `mcp.py`/`a2a.py` serve them: JSON-RPC 2.0 over one POST, ending in the
same `apr_router:complete/3` the OpenAI routes call, so a peer gets the same ladder, the same
ceiling and the same always-completes guarantee whichever way it dials. `apr_invoke` holds the
translation both share, so the two cannot disagree about what `generate.image` takes.

They are **advertised and served together**: `endpoints.mcp`, `endpoints.a2a` and the card's
own `url` are built from `apr_mcp:path/0` and `apr_a2a:path/0`, so the advertisement cannot
drift off the surface it describes. Neither relays — an MCP tool that named a peer address or
an A2A message addressed to one is refused, never forwarded (ADR-0001 decisions 3/7).

## Gate

`make check-router-erl` from the repo root runs `rebar3 compile`, `rebar3 dialyzer`,
`rebar3 eunit`, and `rebar3 ct`. It is wired into `make check` and is **the router's gate**
(`make check-provider-router` gates the superseded Python one). Following agora's
native-optional convention (`check-path-index`, `check-translation`), the gate **skips
cleanly** on a host without the Erlang toolchain (`rebar3` not on `PATH`) so a Rust/TS-only
checkout still passes `make check`; install Erlang/OTP (≥26) + rebar3 to run it for real.

A clean skip is the convenient failure mode, so say plainly what it costs: while the gate is
skipping, **nothing** is checking the byte-for-byte equality from the Erlang side — a change
to a constant this router shares with the Python one (agora:72 moved the KCB manifest
extension URI in both) compiles, passes every other gate, and is unverified until some host
with rebar3 runs `ct`. Do not take the skip as a pass. No package manager is needed to end it:
Erlang builds unprivileged from source into a user prefix in ~10 minutes, and rebar3 is a
single self-contained escript.

```sh
curl -fsSLO https://github.com/erlang/otp/releases/download/OTP-27.2/otp_src_27.2.tar.gz
tar xzf otp_src_27.2.tar.gz && cd otp_src_27.2
./configure --prefix="$HOME/.local/otp" --with-ssl=/opt/homebrew/opt/openssl@3 \
  --without-javac --without-wx --without-odbc --without-debugger --without-observer
make -j"$(sysctl -n hw.ncpu 2>/dev/null || nproc)" && make install
curl -fsSL -o "$HOME/.local/bin/rebar3" \
  https://github.com/erlang/rebar3/releases/download/3.24.0/rebar3 && chmod +x "$HOME/.local/bin/rebar3"
export PATH="$HOME/.local/otp/bin:$HOME/.local/bin:$PATH"
```

`--with-ssl` points at whatever OpenSSL the host has (`crypto` needs it, and so does rebar3);
drop the flag where the system one is already discoverable. The rest of the `--without-*` list
just skips build inputs this app never loads.
