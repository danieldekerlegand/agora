# Which provider-router behaviours must remain hand-built

> **Status:** Archived · **Updated:** 2026-12-24 · **Owner:** agora

**Status:** the US-3 record for the LiteLLM leaf-gateway tasklist. **Decision: NO-GO on
retiring or repointing the dual Erlang/Python router.** Nothing was retired, nothing was
repointed, and the conformance corpus stays **live** — it keeps asserting code paths that
still run, and this story added the guard that keeps that true.

**Reads with:** [the US-1 spike](../explanation/spike-litellm-leaf.md) (the evidence), [the LiteLLM dispatch
adapter](litellm-dispatch-adapter.md) (what US-2 actually borrowed), and
`../koine/decisions/ADR-0004` (why the Erlang router is canonical).

> **One comparison in here has gone stale, and is marked where it appears (2026-08-11).** Every
> "LiteLLM does not do X" below is a reading of `litellm==1.95.0` on **2026-08-02**. One of them
> — that no caller-supplied ceiling refuses a rung before dialing it — no longer holds:
> LiteLLM ships **dollar-denominated pre-call budgets with `fail_closed_budget_enforcement`**, so
> a hard budget ceiling is a commodity and not an agora differentiator. **This changes nothing on
> the keep-list.** Every row below is still hand-built, still asserted by the tests named in its
> row, and the reasons in §1 (Erlang canonical, byte-identical corpus, more than a model gateway)
> are untouched — what changed is a claim about the field, not a claim about this code. The
> narrower claims that *do* survive are in [`prior-art.md`](../explanation/prior-art.md). Re-checking
> every dated comparison in here is a standing item in the *Ongoing* block of
> [ROADMAP.md](../../ROADMAP.md) — **every 90 days, and before any tasklist that cites one**, next
> due **2027-03-24** — which is the discipline this document went without for nine days.

> **Corrected 2026-12-24.** The paragraph above misread `fail_closed_budget_enforcement`: it covers an
> unreachable spend store, not a request's ceiling, and was already in 1.95.0. LiteLLM's pre-call
> budgets are cumulative, so N4 stands for a caller's ceiling on one request. The `(0, 0)` answer in
> §2.2 is what `cost_per_token` gives for an Ollama model; most other unmapped models raise. Nothing
> on the keep-list changes. Precondition 3 in §5 does: see the note there.

US-3's own gate is conditional:

> GATED ON US-1 and US-2: proceed only if the spike confirmed LiteLLM covers the behaviours
> the byte-identical Erlang/Python dual router encodes; **otherwise this story documents
> precisely which router behaviours must remain hand-built and stops there.**

The spike did not confirm it, so this document is the story. It is deliberately a *list of
what stays*, at the granularity of a module and its assertions, rather than a restatement of
the spike's argument — the argument is §4 there; the inventory is here, so that a future
iteration considering the same swap can check its ambitions against a concrete surface
instead of a summary.

---

## 1. Why NO-GO, in one paragraph each

**The canonical router is Erlang; LiteLLM is a Python library.** ADR-0004 made
`provider-router-erl/` the router of record and `provider-router/` the executable
specification it is judged against. `apr_conformance_SUITE` demands the two answer with
*identical bytes* — key order, float spelling and separators included (`apr_json` keeps
objects ordered precisely so a body is reproducible). A Python-only dependency cannot be
adopted on the canonical side at all, and adopting it on the specification side alone breaks
the equality the suite exists to assert. This is why US-2's adapter is off by default behind
`AGORA_LITELLM=1`: the *default* Python surface has to remain byte-for-byte what it was.

**The corpus pins agora's own semantics, whether or not anyone else has something like
them.** `python-surface.json` records two environments: **bare**, where every one of the five
modalities falls to the placeholder, and **keyed**, where a ceiling of zero refuses the paid rung
*without dialing it*. Those are needs N1 and N4 from the spike. N1 was NOT COVERED and still is.
N4 was NOT COVERED on 2026-08-02 and is **superseded as of 2026-08-11** — LiteLLM's pre-call
budgets with `fail_closed_budget_enforcement` mean a hard ceiling is no longer a gap in the
field. The argument here is unaffected, because it was never "only we can do this": a
LiteLLM-backed path would still have to reproduce *these exact* semantics — the caller's
`budget_units`, the fall-through rather than the abort, `Attempt.dialed` — from agora code, so the
corpus would be asserting agora's logic either way. Retiring the internals would not shrink the
contract; it would only move it.

**The Erlang router is more than a model gateway.** Beyond the shared OpenAI surface it
carries the KCB bus half — `apr_bus` (subscribe/fan-out), `apr_events` (a published event per
generation), `apr_assets` (the content-addressed `fetch` store), `apr_grant` (capability
tokens with their own `budget_units` ceiling) and `apr_translate` (the port program to the
Rust translation engine). LiteLLM is not in that category and does not claim to be.

---

## 2. The keep-list

Every row is a behaviour the swap would have had to preserve, the reason it cannot be
delegated, and where it lives and is asserted on both sides. "Need" cites the spike's verdict
table.

### 2.1 The behaviours the tasklist named as must-survive

*(The tasklist called these "differentiators". Two rows no longer earn that word — see the
supersession note in each; they remain must-survive **behaviours** of this router either way.)*

| Behaviour | Need | Python | Erlang | Asserted by |
|---|---|---|---|---|
| The **terminal placeholder rung** — deterministic, offline, free, appended to every modality and not a configurable ladder token | N1 **NOT COVERED** | `placeholder.py`, `ladder.py` (`PLACEHOLDER`) | `apr_placeholder`, `apr_placeholder_worker` | `tests/test_zero_spend.py`, `apr_zero_spend_SUITE`, the corpus' bare environment |
| **`complete` never raises on runtime state** — a keyless install answers every request | N1 **NOT COVERED** (LiteLLM's chain terminates only because agora's last entry cannot fail) | `router.py` | `apr_router`, `apr_ladder_sup` | `tests/test_zero_spend.py`, `tests/test_fallthrough.py`, `apr_zero_spend_SUITE` |
| The **per-request ceiling** (`budget_units` in the body, `X-Agora-Budget-Units` in a header) supplied by the caller, not the deployment | N4 **NOT COVERED (2026-08-02) — SUPERSEDED 2026-08-11**: LiteLLM's four budget primitives *were* cumulative and aborting; it now ships dollar-denominated pre-call budgets with `fail_closed_budget_enforcement`. **Not a differentiator** — kept because it is this router's wire contract, in the caller's `budget_units`, not because nobody else has one | `cost.py`, `app.py` | `apr_cost`, `apr_generate_handler` | `tests/test_budget.py`, `apr_budget_SUITE`, the corpus' keyed + ceiling exchanges |
| **Skip without dialing** — an over-ceiling rung is refused before it is contacted, and `Attempt.dialed` makes that auditable | N4 **NOT COVERED (2026-08-02) — SUPERSEDED 2026-08-11** alongside the row above. What is still load-bearing is *where* the refusal sits: above the injected transport boundary, so the caller's unit and an `unpriced` rung are both still visible to it, and the fall-through reaches a cheaper rung instead of aborting | `router.py`, `cost.py` | `apr_router`, `apr_rung_worker` | `tests/test_budget.py`, `apr_budget_SUITE`, `tests/test_conformance_fixture.py` |
| **KCB exposure** — the AgentCard, the KCB manifest extension, the resolved-tier `cost` block the registry prefers zero-cost routes by | N6 **NOT COVERED** (LiteLLM's A2A support is a client; it publishes nothing about itself) | `manifest.py` | `apr_manifest`, `apr_manifest_handler`, `apr_redirect_handler` | `tests/test_manifest.py`, `schemas/`, the corpus' two well-known reads |
| **The `invoke` verb on its own transports** — an MCP tool call and an A2A task at the addresses the manifest advertises, each landing on the same ladder as `/v1` | N6 **NOT COVERED** (a client resolves other agents' cards; it serves neither surface) | `invoke.py`, `mcp.py`, `a2a.py` | `apr_invoke`, `apr_mcp`, `apr_a2a`, `apr_jsonrpc_handler` | `tests/test_mcp.py`, `tests/test_a2a.py`, `apr_invoke_SUITE`, the corpus' invoke exchanges |

### 2.2 The cost model

Each "LiteLLM does X" in the right-hand column was read from `litellm==1.95.0` on **2026-08-02**
and re-checked **2026-08-11**, when the budget finding above went stale; all three still held on
that re-check.

| Behaviour | Need | Why it cannot be delegated |
|---|---|---|
| **`unpriced` never passes a ceiling** | N5 **NOT COVERED** | `litellm.cost_per_token` returns `(0, 0)` for an unmapped model — *free* where it means *unknown*. Inheriting that makes an unknown vendor the cheapest route in the ladder. |
| **Denomination in KCB `budget_units`**, anchored at 1 unit = US$0.00001 | N5 **NOT COVERED** | A ceiling travels between projects with no shared billing account, so it cannot be USD. A conversion is trivial; a *silent* one is a mispriced ceiling. |
| **Non-text `measure()`** — seconds of video, characters of speech, `n` images, each erring high on purpose | N5 **NOT COVERED** | LiteLLM prices tokens. |
| **`AGORA_PRICE_TABLE` / `AGORA_PRICE_<MODALITY>_<PROVIDER>` overrides** over the shipped `prices.toml` | — | The sheet is data with a documented anchor; LiteLLM's map is a *source* of rates layered underneath (below), never a replacement for the rules above. |

Sites: `cost.py` + `prices.toml` / `apr_cost`; asserted by `tests/test_cost.py`,
`apr_cost_tests`.

**The map landed as a source, under all three (agora:53).** `litellm_prices.py` fills in
model-exact rates behind `AGORA_PRICE_LITELLM=1`, between a deployer's `AGORA_PRICE_TABLE`
and the shipped sheet — and the three rows above are what it may not move, so each is
asserted a second time with the source switched on
(`tests/test_cost.py::TestTheKeptRulesUnderARateSource`):

* It reads `litellm.model_cost` and **never** `cost_per_token`, so a model the map misses is a
  missing key rather than a rate of zero — it falls through and ends `unpriced`, which is
  refusable. The test's stand-in `litellm` raises from `cost_per_token`, so taking that route
  fails the test that took it.
* The source answers in **US dollars** and the cost model applies the anchor
  (`cost.BUDGET_UNITS_PER_USD` / `apr_cost:from_usd/1`). A source that could name its own
  denomination would be a cost model wearing a source's name.
* `measure()` takes neither env nor model: a source may move the rate and nothing else.

The canonical router has no LiteLLM (see [the scope correction](litellm-dispatch-adapter.md)),
so the lockstep is the rules, not the source — and the anchor both cost models denominate a
ceiling with is now pinned across the language boundary in both directions
(`apr_conformance_SUITE::the_budget_unit_anchor_is_pinned_to_the_python_cost_model`, and
`test_cost.py` reading `apr_cost.erl`, which is the half that runs on a rebar3-less host).

### 2.3 The routing surface

| Behaviour | Python | Erlang | Asserted by |
|---|---|---|---|
| The four-tier ladder `paid → mlx → local → placeholder`, per modality, ordered by `AGORA_<MODALITY>_LADDER` with `AGORA_PREFER_LOCAL=1` fronting the zero-spend tiers | `ladder.py` | `apr_ladder` | `tests/test_ladder.py`, `apr_ladder_tests` |
| `resolve_all` never raises, so `/doctor` always answers | `ladder.py`, `app.py` | `apr_ladder`, `apr_doctor_handler` | `tests/test_app.py`, `apr_http_SUITE` |
| A rung's answer must be a JSON **object** — anything else is a rung that did not answer, recorded `dialed=true` and walked past, never settled and relayed | `router.py` (`_malformed`) | `apr_rung_worker` (`malformed/1`) | `tests/test_local_failure_modes.py`, `test/apr_local_failure_SUITE.erl` |
| An unadaptable vendor resolves to **`pending-adapter`** — a named, reported refusal rather than a fake tier that fails on every real request | `backends.py` | `apr_backends` | `tests/test_ladder.py`, `tests/test_litellm_dispatch.py` |
| No read endpoint echoes a configured key, and a failed rung redacts it from its reason | `app.py`, `router.py` | `apr_doctor_handler`, `apr_router` | `apr_conformance_SUITE` (two dedicated cases) |
| `/v1/audio/music-generations` — agora's own route over its own vendors | `app.py` | `apr_routes`, `apr_generate_handler` | both routers' route tables, the corpus' music generation |

### 2.4 The bus half — Erlang only, no Python or LiteLLM counterpart

`/v1/subscribe` and `/v1/assets/:id`, over `apr_bus`, `apr_events`, `apr_assets`, `apr_grant`
and `apr_translate`; asserted by `apr_subscribe_SUITE`, `apr_grant_tests`,
`apr_translate_SUITE` and `apr_translate_tests`. Out of scope for any model-gateway swap by
definition — it implements `capability-bus.md` §4–§5, not a completion API.

### 2.5 What *is* delegated, for contrast

One thing, below the transport boundary, and **in the Python router only**: dispatch for the
`wire="native"` paid vendors LiteLLM covers *in the modality agora routes them for* — Anthropic
and Gemini for text, and Runway for video (`chief/51` US-1, 2026-08-18) — off by default behind
`AGORA_LITELLM=1`. See [the adapter record](litellm-dispatch-adapter.md). Every row above sits
above that boundary, which is why turning the adapter on cannot reach any of them.

**And every rung added down there re-proves the rows up here** (`chief/51` US-2, 2026-08-18).
`tests/test_litellm_dispatch.py` derives its guards from `NATIVE_ADAPTERS` rather than listing
them, so each `(vendor, modality)` pair the adapter covers is separately asserted to be refused
*before* the transport under a zero ceiling — in-process and over its own HTTP route — to fall
through to a cheaper rung undialed, to stay `unpriced` and refusable where no layer prices it,
and to leave the terminal placeholder and the never-raising `resolve_all` where they were. A
borrowed adapter is only a transport while somebody keeps checking that the guarantees above it
still bite on the newest thing below it.

**And none of it is on unless somebody asks** (`chief/51` US-3, 2026-08-18). The same derived
table holds the other half: per rung, unswitched, the vendor stays `pending-adapter` and is
absent from `/v1/models`; installing the optional extra without setting the variable moves the
surface by zero bytes; and with the variable unset the library is never *imported* at all — so
the corpus below cannot be reached by an import side effect either. `capture_python_surface.py`
is re-run twice by `tests/test_python_surface_corpus.py`, once under an ambient `AGORA_LITELLM=1`
and a covered vendor's key, and both runs are diffed against `python-surface.json` byte for byte.
The default surface is the contract; the adapter is an operator's opt-in on top of it.

The canonical Erlang router delegates nothing here: it **renders** for all seven native-wire
vendors — 8 `(vendor,modality)` pairs — through agora's **own** Rust codec
`translation/crates/wire`, run as a supervised OS port by `apr_translate` (a port, not a NIF, so
a fault in wire-format code cannot take the node down; that module's own doc is the record), and
it **sends** them over its own `apr_transport` (`chief/73` US-1, 2026-08-18). Delegation is
therefore the *superseded* side's story, and the canonical side is ahead of it 8 pairs to 3
(counted 2026-08-11, restated 2026-08-18 when the Runway rung landed).

Those are two claims, not one. Wire coverage was 8 for two tasklists while dispatch was zero —
the router rendered every pair and sent nothing, degrading honestly through `pending-adapter` and
an undialed attempt the whole time. Read the counts as coverage unless the sentence says
*dispatch*; the two are tabulated in
[the transport decision record §6](../explanation/canonical-router-transport-decision.md#6-coverage-is-not-dispatch--how-to-read-the-two-numbers).

---

## 3. The corpus is live, not frozen

US-3's gate allows the conformance corpus to be *either* frozen as a historical record *or*
updated to assert a new implementation's contract, and forbids the third state: left asserting
a code path that no longer runs. Since nothing was retired, the corpus is in neither of the
first two states — it is simply **current**, and the honest way to say so is to check it
rather than assert it.

`provider-router-erl/test/apr_conformance_SUITE_data/python-surface.json` is a capture of the
Python router taken by `capture_python_surface.py` beside it. Both halves of that equality are
now checked:

* **Erlang side** — `apr_conformance_SUITE` replays the corpus and demands identical bytes.
  It runs under `make check-router-erl`, which **skips** on a host without rebar3.
* **Python side** — `provider-router/tests/test_python_surface_corpus.py` (added by this
  story) re-runs the capture in a subprocess and compares the exact bytes to the committed
  file. It runs under `make check-provider-router`, i.e. everywhere.

That second check is the gap this story closes. Before it, a change to the Python router on a
rebar3-less host could silently invalidate the corpus, and the first symptom would have been
the canonical Erlang router being held to a surface no code produced any more. The failure
message carries the regenerate command; a difference is either an intended contract change
(regenerate, and change the Erlang router to match) or an accidental one (revert it).

Two related pins, unchanged by this story and worth naming in the same breath, because
together the three are what "the corpus asserts a live path" means:
`provider-router/tests/test_conformance_fixture.py` (the console's captured session is still
what this router answers) and `apr_conformance_SUITE`'s
`the_console_captured_session_is_still_a_capture_of_this_router` (…and what the Erlang one
answers).

---

## 4. The external wire contract, unchanged

No caller-visible behaviour changed on this tasklist. The full surface, and what holds each
part of it:

| Surface | Held by |
|---|---|
| `GET /health`, `GET /doctor`, `GET /v1/models`, `GET /v1/providers` | the corpus' `READS`, in both environments |
| `GET /.well-known/agent-card.json`, and the 308 from the pre-0.3.0 `/.well-known/kcb-manifest.json` onto it | the corpus' reads (which capture `location`) + `tests/test_manifest.py` |
| `POST /v1/chat/completions`, `/v1/images/generations`, `/v1/audio/speech`, `/v1/audio/music-generations`, `/v1/video/generations` | the corpus' `GENERATIONS` (one per modality) |
| The ceiling in both spellings, and the refusal of an unreadable or negative one | the corpus' `CEILINGS` (four exchanges) |
| The reported routing headers `x-agora-tier`, `x-agora-provider`, `x-agora-model`, `x-agora-cost-units`, `location` | captured with every exchange in the corpus |
| `AGORA_*` configuration — `AGORA_ENV_FILE`, `AGORA_HOST`/`AGORA_PORT`, `AGORA_PUBLIC_BASE_URL`, `AGORA_ROUTER_IDENTITY`, `AGORA_PREFER_LOCAL`, `AGORA_<MODALITY>_LADDER`, `AGORA_PROVIDER_<NAME>_<FIELD>`, `AGORA_PRICE_TABLE`, `AGORA_PRICE_<MODALITY>_<PROVIDER>` | `tests/test_config.py`, `apr_config_tests`; the corpus fixes two of them per environment |
| `AGORA_LITELLM` — the one variable this tasklist added, **unset by default**, which is what keeps the corpus reproducible | `tests/test_litellm_dispatch.py` (`TestOffByDefault`, per rung: unswitched it is `pending-adapter`, absent from `/v1/models`, and the library is never imported); `tests/test_python_surface_corpus.py` re-runs the capture under an ambient `AGORA_LITELLM=1` and still demands the corpus bytes, and reads `SCRUBBED_PREFIXES` out of `apr_conformance_SUITE` to check the suite really does clear it |

The `kcs:provider-router-roundtrip` scenario — discover through the registry, dial the
returned address, ask with a ceiling of zero, assert the placeholder served it for nothing —
still passes end to end: `console/src/kcs/runner.test.ts` and `console/src/App.test.tsx`
replay it against `console/src/fixtures/provider-router.session.json`, and that fixture is
pinned to the live router by `test_conformance_fixture.py` (Python) and
`apr_conformance_SUITE` (Erlang). The console replays rather than opens a socket by design —
the capture is what makes the scenario reproducible in a gate.

---

## 5. What would have to change for this decision to be revisited

Not a plan, a set of preconditions — so that a future iteration can tell a real change of
facts from a change of mood:

1. **The bottom rung.** An upstream mechanism for a *terminal* rung that cannot fail, not a
   fallback chain that happens to end in one. **Unmet as of the 2026-09-10 re-check.** LiteLLM
   now ships Budget Fallbacks, and they are NOT this: its documented behaviour is that when every
   fallback in the chain is over budget, the original `BudgetExceededError` is raised. That is a
   chain that ends, which is the thing this precondition excludes by name. N1 stands as the spike
   found it.
2. **The ceiling.** A per-request, caller-supplied ceiling that causes a fall-through to a
   cheaper rung rather than an abort, and that refuses a rung **before** contacting it. **Advanced
   as of the 2026-09-10 re-check, still unmet — and this is the only one of the four that moved.**
   The pre-dial half was already met by `fail_closed_budget_enforcement`. The **fall-through half
   is now met too**: Budget Fallbacks reroute to the first fallback still within budget instead of
   failing the request. What remains unmet is the denomination — the caps are money, not the
   caller's `budget_units`.
3. **Unknown ≠ free.** An unmapped model must be refusable rather than priced at zero. **Unmet
   as of the 2026-09-10 re-check**, and now with an upstream tracking issue rather than only our
   observation: `get_model_info()` / `_get_model_info_helper()` still default a missing
   input/output cost to `0`, so *price unknown* and *free* share one representation.
   [`BerriAI/litellm#30198`](https://github.com/BerriAI/litellm/issues/30198) reports that this
   silently disables budget enforcement for an entire model group; PR `#24949` is the attempt at
   it. **This is the concrete watch item** — when it lands, re-run the gate.
   **Partly met, read from source 2026-12-24 and not re-run:** the proxy refuses unpriced models with
   a 403 before the call when `block_requests_for_models_without_pricing` is set. That shipped in
   1.99.0, so it was already in the 1.100.1 measured above, off by default and not tried. The issue is
   closed and `#24949` was merged on 2026-04-02. The spike's wire test should be re-run with the flag
   on before this is called met.
4. **The canonical side.** Something reachable from Erlang — a sidecar over the wire, not a
   library import — or a reversal of ADR-0004. **MET (first branch) — MEASURED 2026-09-10 against
   `litellm[proxy]==1.100.1`**, by `chief/86-the-proxy-question`. The standing grounds, *"LiteLLM
   is still a Python library"* (recorded 2026-08-13), is **retired as an answer**: it is true, and
   it was never the question. LiteLLM also ships an OpenAI-compatible **proxy server**, and the
   spike stood it up and asked it: an OpenAI-shaped `POST /v1/chat/completions` over loopback HTTP
   was answered `HTTP 200`, so an Erlang caller needs no library import and ADR-0004 is untouched
   by saying so. The question behind the question — *are preconditions 1-3's behaviours exposed
   THROUGH that proxy, or only to a library caller?* — is answered too, and the answer is **no
   behaviour 1-3 asks for is available to a library caller and withheld from the wire**: what 1
   and 3 want is absent on both sides, and what 2 wants is absent per-request on both sides. The
   library/wire distinction is not what blocks any of them. Twelve verbatim exchanges, the version
   pin, and what was deliberately *not* measured are in
   [`spike-litellm-proxy-wire.md`](../explanation/spike-litellm-proxy-wire.md), re-runnable
   against a newer `LITELLM_VERSION` via
   [`run.sh`](../reference/spikes/litellm-proxy-wire/run.sh). The untried Elixir alternative
   (`req_llm`) is recorded in [`prior-art.md`](../explanation/prior-art.md), unevaluated.

   **This is necessary, not sufficient, and it unparks nothing.** As of the same 2026-09-10
   re-check, **#1 is unmet** (an exhausted chain raises — the proxy answered `HTTP 500`, and the
   never-fails rung that *did* answer was agora's own ~20 lines mounted in the sidecar) and **#3
   is unmet** (an unmapped model cost `0.0`, with `/model/info` publishing
   `input_cost_per_token: 0`), with **#2 advanced but unmet** in its denomination. A YES on 4 is
   one of four, not a green gate: the retirement still waits on 1, 2 and 3. And #4's own second
   branch — reversing ADR-0004 — is **not** what was measured and is an operator decision, out of
   `86`'s scope; the Erlang router stays canonical.

Until all four hold, the equality `apr_conformance_SUITE` asserts is the cheaper guarantee,
and the swap would trade a verified contract for a dependency.

**This section is the single home of record for these four preconditions.** It was previously
restated in `ROADMAP.md`'s Phase E row and a third time inside `chief/57-python-router-retirement`,
which meant three copies drifting apart — the 2026-09-10 sweep found the tasklist's copy a month
stale. `57` was retired on 2026-09-10 for that reason: its US-1 was a *re-check*, not work, and a
re-check belongs in the document it checks. The ROADMAP's Phase E row and the *Cutover readiness
watch* row now point here rather than restating. Amend this list; do not copy it — and where a
precondition's state comes from a measurement rather than a reading, the measurement lives in its
own dated spike under `docs/explanation/` and this list carries the verdict (as #4 now does).

---

## 6. Verification record

What was actually run for this story, on 2026-08-02:

* `capture_python_surface.py` regenerated and diffed against the committed corpus — **no
  difference**, which is what licenses §3's claim that it is live.
* The new `test_python_surface_corpus.py` was checked in both directions: green on the
  committed corpus, and red (with the byte-level diff) against a one-character mutation of it.
* `make check` — every area's gate, exit 0. `check-router-erl` reports its skip on this host
  (no rebar3), which is exactly the hole §3's new test fills.
