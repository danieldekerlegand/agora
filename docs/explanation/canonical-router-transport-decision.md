# The canonical router's transport — the LiteLLM-fronting question, closed

> **Status:** Current · **Updated:** 2026-09-11 · **Owner:** agora

**Decision:** the canonical Erlang router **dials for itself**. LiteLLM is **declined as the
router's dispatch path** and **adopted as an optional backend** a deployment may point a rung at.
The transport work stands, and as of `chief/73` US-1 it is **built**: `apr_transport.erl` is the
shipped default, over OTP's own `httpc` — §5 records that client choice, which was the second half
of the same question.

This document exists so the 53K-star question is asked once. It records *why the router is
Erlang* (recovered from the sources, since ADR-0004 itself is private), what a fronted LiteLLM
would and would not cost, what LiteLLM looks like **as a dependency** rather than as a feature
list, and where the boundary between a gateway and agora's governance sits. The re-opening
conditions are named at the end — this is closed, not forbidden.

## The question

A 2026-08-13 portfolio scan proposed inverting `chief/73`: rather than *implement a live
transport*, **front LiteLLM** — self-hosted, one OpenAI-format endpoint over 100+ providers, with
virtual keys, budgets, rate limits, fallback and logging already built — and keep only the layer
above it. The principle behind the proposal is sound and is not in dispute here: *a competitor at
your layer is a threat; a competitor at an adjacent layer is a socket.* Transport is adjacent.

The blocking defect it responded to was real. `provider-router-erl/src/apr_router.erl` shipped

```erlang
default_transport() ->
    fun(_Backend, _Payload) -> {error, <<"no live transport configured">>} end.
```

there was no HTTP client anywhere in `provider-router-erl/src/`, and nothing injected a live
transport. The router **rendered** a vendor's native request (the Rust codec in
`translation/crates/wire`, driven by `apr_translate.erl`) and then sent nothing. `chief/73` US-1
closed it — `apr_transport.erl`, §5 — which is what makes the paragraphs below a decision rather
than a plan.

## 1. Why the canonical router is Erlang — recovered

ADR-0004 is one of the deployment-history ADRs held in the operator's private integration repo
(`DESIGN.md` §"Decision records"; `README.md` §Layout), so the reasoning is recovered from the
public sources that carry it and from the code that encodes it.

| Source | What it gives |
|---|---|
| [`DESIGN.md`](../../DESIGN.md) §"Erlang is the canonical implementation" | The reasoning of record. |
| [`provider-router-erl/README.md`](../../provider-router-erl/README.md) | The canonical-status statement. |
| `provider-router-erl/src/apr_translate.erl` module doc | Why third-party code runs as a **port, not a NIF**. |
| `apr_ladder_sup.erl` / `apr_modality_sup.erl` / `apr_rung_worker.erl` / `apr_subscriber_sup.erl` | The decision as built. |

`DESIGN.md` states it in two sentences: the router's whole promise is **"always completes"**, and
*"that shape is a supervision tree with a permanent terminal child (the placeholder tier), and the
KCB subscribe fan-out to many soft-realtime consumers is one cheap process each — Erlang/OTP's
home ground."*

So the recovered reason is **supervision and per-consumer fan-out**, and the code matches it:
`apr_ladder_sup` is one subtree per modality, `apr_modality_sup` is `one_for_one` over that
modality's rung workers plus a `permanent` placeholder worker, and `apr_subscriber_sup` is a
`simple_one_for_one` of `temporary` subscriber processes.

**Two things that reason is *not*, and this matters for the assessment below.** It is not
per-request throughput: `apr_rung_worker` dials inside `handle_call/3`, so concurrent requests to
the same `(modality, tier)` pair serialize on that one worker by design. And it is not latency
under fan-out in the streaming sense: the fan-out that motivated the choice is the KCB
`subscribe` consumer tree, which is not on the dispatch path at all.

### Does fronting a Python gateway forfeit it?

Answered property by property, and answered honestly — the conditional in this story's acceptance
criteria says a forfeiture makes the re-frame an automatic decline, so the reasoning has to be
worth more than the verdict it produces.

| Recovered property | Forfeited by a fronted gateway? |
|---|---|
| The terminal placeholder rung that cannot fail | **No.** A gateway reached over HTTP sits *below* the injected transport boundary. Its death is one failed rung, and the walk continues to the zero-cost rung exactly as it does for an unreachable vendor. This is the NIF argument (`apr_translate.erl`), and it does not apply out of process. |
| Supervision — a crashing rung takes down one worker, not the node | **No.** Same boundary, same reason. |
| KCB subscribe fan-out, one process per consumer | **No.** Not on the dispatch path. |
| Per-rung failure *independence* across the five ladders | **Partly.** Today each `(modality, tier)` rung fails on its own. Behind one gateway, every paid rung of every modality shares one external failure domain and one queue: a gateway that hangs converts five independent failures into one correlated one. The BEAM's isolation survives inside the node; the thing being isolated moves outside it. |

That is a narrow finding, and on its own it would not settle the question. **Three findings
independent of the recovered reason do.**

1. **Fronting LiteLLM does not remove the deliverable.** `default_transport()` is inert because
   nothing in the BEAM can make an HTTP request. A self-hosted LiteLLM proxy is reached by
   making an HTTP request. The re-frame saves **none** of US-1's work; it only changes the URL
   the transport dials. What a gateway could genuinely save is *vendor breadth* — and that half
   is already built and is ahead: the Rust codec covers **16 `(vendor,modality)` pairs across all
   seven native-wire vendors**, against the 6 the Python-side LiteLLM borrow makes dialable
   ([`prior-art.md`](prior-art.md)).
2. **It reverses a cutover that is mid-flight.** ADR-0004 moved the canonical router *off*
   Python; `provider-router/` is retained as the byte-for-byte executable specification, not as a
   runtime dependency. Making a Python process mandatory on the canonical request path undoes
   that direction while the tree is still carrying the cost of it.
3. **A gateway's cost model is fail-open where agora's is fail-closed.** LiteLLM's
   `cost_per_token` answers `(0, 0)` for an unmapped Ollama model — *free* where agora means *unknown*
   (spike experiment 6, [`spike-litellm-leaf.md`](spike-litellm-leaf.md)). Agora's rule is that an
   unpriced model never passes a ceiling. That rule survives only while the refusal stays above
   the transport boundary, which is precisely where a gateway would sit below.

**Verdict: the re-frame is DECLINED as the router's dispatch path, and the original
build-a-transport scope stands.** Note (1) is the decisive one — it is a cost argument, not a
principle: the proposal's premise is that the transport need not be built, and the transport must
be built either way.

## 2. LiteLLM as a dependency

Popularity is not a maintenance guarantee, so these are the maintenance figures, observed
**2026-08-18** from the PyPI JSON API (`pypi.org/pypi/litellm/json`) and the GitHub API
(`api.github.com/repos/BerriAI/litellm`). They supersede the 2026-08-02/13 sweep figures quoted
in the scan and in the archived docs.

| | Observed 2026-08-18 |
|---|---|
| Stars / forks / watchers | **56,599** / 10,672 / 225 (the scan's *53K* is the older sweep — the direction is up) |
| Contributor base | **375 contributors** — not a one-maintainer project |
| Open issues | 4,935 |
| Last push | **2026-08-18** (same day); repository default branch is `litellm_internal_staging` |
| Releases on PyPI | **1,172** since 2023-07-27 |
| Latest | **1.97.0** stable; `1.98.0rc1` cut 2026-08-16 |
| Release cadence | **38 releases in 30 days, 118 in 90, 210 in 365** — roughly **1.3 per day** over the last quarter |
| Declared dependencies | **87**, `requires-python >=3.10,<3.15` |
| License | **MIT** in the PyPI metadata; GitHub's detector reports **NOASSERTION** for the repository (the enterprise tree carries its own terms) |
| 1.82.7 / 1.82.8 | **Absent from PyPI entirely** — not yanked, gone. Consistent with the recorded March 2026 backdoor removal; absence is corroboration, not proof, and the incident remains an upstream claim to re-verify before citing. |

**How to read that.** It is a large, genuinely active project with a real contributor base — the
maintenance risk is *not* abandonment. The risk is the shape of the activity: a ~1.3-per-day
release cadence, an 87-package dependency declaration, releases cut from an internal staging
branch, and a history of removed releases. That is a dependency to **pin, floor, and run as a
service you deploy** — not one to import into a request hot path. Which is the posture the
Python-side optional extra already has (`litellm>=1.95`, off unless `AGORA_LITELLM=1`, floor
asserted by a test).

### What breaks if it is unavailable

Three different unavailabilities, and the answers are only acceptable because of where the
boundary sits.

| Unavailable how | Consequence under the adopted posture (a backend) | Consequence had it been the dispatch path |
|---|---|---|
| The **service** is down, hung, or unreachable | One rung fails to connect; the ladder walks to the next and terminates at the zero-spend placeholder. No outage, by construction. | Every paid rung of every modality fails at once; the router still completes, but the paid tier is gone as a unit. |
| The **package** is unresolvable — index outage, a pulled release, an incompatible major | Nothing. Nothing on the canonical path imports it; only the optional Python extra is affected, and an absent extra degrades one rung with an actionable message. | The canonical router's deploy is blocked on someone else's index. |
| The project is **abandoned or forked** | agora loses a configuration option. | agora inherits an unmaintained component on its request path and has to write the transport it declined to write. |

That asymmetry is the entire argument for keeping it a backend.

## 3. The boundary

**A gateway is a backend, never a governor.** Everything below the injected transport boundary
(`apr_router.erl`'s `transport` option) may answer exactly one question — *did the dial succeed,
and what came back*. Every decision about **whether** to dial stays above it.

| Delegable to a gateway a deployment already runs | Agora's, under all circumstances |
|---|---|
| Provider wire normalization for the vendors it covers | The KCB manifest and discovery — `registry/` returns **addresses and never proxies** (ADR-0001 §3) |
| Vendor API keys, their storage and rotation | KINP resolution (`resolver/`) and the identity firewall |
| Vendor-level retries and per-key rate limits | KCS conformance (`console/`) — what agora claims to answer for |
| Org-level cumulative spend caps | The ladder order, and the **terminal placeholder rung that cannot fail** |
| Logging and observability of the calls it makes | The **per-request, caller-supplied ceiling, refused before the dial** (`dialed => false`, `apr_rung_worker`) |
| A maintained price map, as a *source of rates* under `AGORA_PRICE_TABLE` | The **`unpriced` rule** (unknown never passes a ceiling) and the `budget_units` denomination |
| | The koine egress/tier posture — including the local-backend rule that no address is ever inherited ([`local-backend-posture.md`](../reference/local-backend-posture.md)) |
| | KCB §5 grants (`grants/`, `apr_grant.erl`) |

The right-hand column is not a preference list; each row is asserted somewhere
(`apr_zero_spend_SUITE`, `apr_budget_SUITE`, `apr_cost_tests`, the manifest tests). A gateway that
absorbed any of them would be absorbing the reason this router exists.

## 4. The decision, recorded

- **DECLINED** — LiteLLM (or any gateway) as the canonical router's dispatch path, i.e. a
  required non-BEAM process on the request path. Grounds: it does not remove the transport work,
  it reverses the ADR-0004 cutover mid-flight, and it puts the ceiling check on the wrong side of
  the boundary from a fail-open cost model.
- **ADOPTED** — LiteLLM as an **optional OpenAI-wire backend**. A deployment already running one
  points a rung at it with `AGORA_PROVIDER_<NAME>_BASE_URL` (`apr_config.erl`) and no agora code
  changes at all, once US-1's transport exists. The adjacent-layer socket is honoured; the
  dependency is not taken.
- **UNCHANGED** — the superseded Python router's optional extra stays exactly as it is: floored at
  `>=1.95`, off unless `AGORA_LITELLM=1`, floor asserted by a test
  ([`litellm-dispatch-adapter.md`](../archive/litellm-dispatch-adapter.md)).
- **BUILT** — `chief/73` US-1: a live transport native to the BEAM, `apr_transport.erl`, over
  OTP's own `httpc`. `apr_router:default_transport/0` returns it; the inert `no live transport
  configured` default is gone. The choice against `agentjido/req_llm` and `gun` is §5 below.

## 5. The client: OTP's own `httpc` — not `req_llm`, not `gun`

§4 settled *who dials*. This settles *with what*, against the six questions
[`prior-art.md`](prior-art.md) sets for a transport dependency. Observed **2026-08-18**.

| | `req_llm` | `gun` | `httpc` (OTP) |
|---|---|---|---|
| What it is | Elixir multi-provider LLM client over `Req`/`Finch` | HTTP/1.1+HTTP/2 client, connection-oriented | OTP's own HTTP/1.1 client, in `inets` |
| Stars / license | 558 · Apache-2.0 | 947 · **ISC** (cowboy's maintainer and license) | — · **ships with the runtime** |
| New dependencies | Elixir + `Req` + `Finch` + `Mint` into a `rebar3` build | one, from a maintainer already in the tree | **none** |
| Gives us | 21 provider integrations, 1,205 models, token/USD accounting | connection reuse, HTTP/2 multiplexing, streaming | one POST |

**What is actually needed is one POST.** Everything a multi-provider client would bring already
exists above this line and is agora's: the ladder picks the rung, `apr_backends` resolves the
vendor and the address, the Rust codec renders the native wire, `apr_cost` prices it, and the
ceiling refuses it before anything is dialed. The transport's whole job is *did the dial succeed,
and what came back* (§3). Buying a layer-zero dependency to do that is paying for the 90% that is
already built in order to get the 10% that is not.

**`req_llm`, question by question.** The answers are not close, and none of them are about
quality — it is a good library aimed at a different layer.

1. **Below the transport boundary?** *No.* Used as intended it owns provider selection, the model
   catalog and the cost accounting — the decisions that must stay above the boundary or the
   per-request ceiling can no longer refuse a rung *without dialing it*. Used merely as a POST
   sender, its 21 integrations are inert and it is a very large way to buy `httpc`.
2. **Always-completes structural?** Weakened. It runs in the BEAM, so a fault in third-party
   wire-format handling is the node's — the exact exposure `apr_translate` pays a port program to
   avoid. Supervision mitigates it; it does not make it structural.
3. **`unpriced` never passes a ceiling?** Its own README calls its pricing "an observability and
   estimation feature, not an invoice guarantee". That is usable as a *rate source* under
   `AGORA_PRICE_TABLE` and may never be the ceiling check.
4. **Elixir in a `rebar3` gate?** It pulls a second language toolchain plus `Req`/`Finch`/`Mint`
   into `make check-router-erl`, for a router whose current dependency list is `cowboy`.
5. **The manifest?** 21 providers reachable is not 21 capabilities agora answers for.
6. **Maintainer pool?** 558★ single-org, on a request hot path, is the standard that disqualified
   an unpinned LiteLLM.

**`gun` over `httpc` was the closer call, and it turns on what a rung actually does.** `gun` is
the cheapest new dependency available — ISC, same maintainer as the cowboy already in the tree —
and it is the better client for connection reuse, HTTP/2 and streaming. None of those are on this
path today: `apr_rung_worker` dials inside `handle_call/3`, so a rung is already one dial at a
time, and every modality's route is a single request/response JSON POST. What `gun` costs in
exchange is a connection lifecycle to own — a process per connection, `gun_up`/`gun_down` to
handle, a pool to supervise — which is code in the one module whose value is being small enough to
swap. `httpc` is in the runtime: no new dependency, no supply-chain surface, already in the
dialyzer PLT, and the whole transport is ~130 lines.

What that gives up, named so it is not rediscovered as a surprise: no HTTP/2 multiplexing, no
streaming responses, and connection reuse that is `httpc`'s to tune rather than ours. The dial is
TLS-verified (`httpc:ssl_verify_host_options/1`) rather than trusting whoever answers, because the
alternative is handing an API key to an unverified peer.

**Re-opening conditions for §5 specifically:** streaming (SSE) responses becoming part of the
contract, per-rung concurrency that makes connection setup a measured cost rather than a supposed
one, or `chief/52-wire-codec-vendor-breadth` deciding the *breadth* question in `req_llm`'s
favour — that is a separate call about codecs versus integrations, and nothing here prejudges it.

*(Citation corrected 2026-09-11: this sentence read ``chief/52``/``chief/75``. No breadth tasklist
ever carried the number 75 — `75-encode-scenarios-as-kcs`, the KCS-encoding tasklist, holds it and
is unrelated — so the second citation is dropped rather than repointed. `52` is the breadth
tasklist and has since merged at `a6c9db7`, widening the Rust `wire` codec; the re-opening
condition above is about a FUTURE call in `req_llm`'s favour, which that merge did not make.)*

### What it was verified against

`apr_transport_SUITE` dials an OpenAI-wire server on loopback (`apr_vendor`) with nothing
injected: the paid rung completes end to end, the attempt is recorded `dialed => true`, the
vendor's `usage` settles the actual cost, and the same happens over the router's own HTTP surface
through the shipped `default_transport/0`. A native-wire rung is dialed the same way *through the
translator* — Anthropic's shape to Anthropic's path, back as the OpenAI envelope. The failure
modes each fall through to the free placeholder: refused connection, hostile URL, deadline
exceeded, `401`, non-JSON body, JSON that is not an object.

Loopback is deliberate — a gate may not bill anybody's account or depend on anybody's uptime — so
the honest scope of that is *the wire, not the vendor's uptime*.
`a_real_vendor_answers_when_one_is_configured` is the other half: with `AGORA_LIVE_VENDOR_TEST=1`
and a real key it dials the actual vendor, and skips loudly otherwise, so the claim is executable
rather than merely asserted.

### What would re-open this

Named so the question is closed rather than merely answered:

1. A **BEAM-native** client for a multi-provider gateway's API that clears
   [`prior-art.md`](prior-art.md)'s six questions — the objection is to the Python process on the
   path, not to the gateway's API.
2. LiteLLM growing the two mechanisms it lacks: a *terminal* rung that cannot fail, and a
   per-request ceiling that skips a rung **without dialing it**. Both were measured absent in the
   spike; both are re-checkable against a release.
3. agora's own transport proving unmaintainable in practice — vendor breadth outrunning the codec
   badly enough that the trade inverts. That is a measurement (pairs covered vs. pairs demanded),
   not an opinion, and `chief/52` is where it would show up.

## 6. Coverage is not dispatch — how to read the two numbers

The transport was missing for two tasklists, and no line of code hid it. **Two true sentences
that describe different things did.** `chief/69` wrote that the canonical router *"reaches ALL
SEVEN native-wire vendors — anthropic, gemini, replicate, elevenlabs, runway, luma, minimax —
through a Rust port program"*, and that sentence is correct about **wire coverage** and silent
about **dispatch**. Read as the second, it says the router dials seven vendors. It dialed none.

The two questions are separate, and any document quoting one of these numbers should say which it
means:

| | **Wire coverage** | **Dispatch capability** |
|---|---|---|
| The question | *Can a request be put into this vendor's own wire format?* | *Does anything send it?* |
| Owned by | the Rust codec [`translation/crates/wire`](../../translation/crates/wire), driven by `apr_translate.erl` | the transport `apr_router:complete/3` is handed |
| Measured in | **`(vendor,modality)` pairs** across 7 native-wire vendors | **one** answer: yes, or no |
| agora:60 → agora:73 | 8 | **none** — `default_transport()` answered `no live transport configured` |
| Today | **16** — `chief/52` widened the codec, and the ladder with it | `apr_transport:dial/2` — one TLS-verified POST |
| Reported by | `apr_backends:native_wire_coverage/0` | `apr_router:dispatch_state/0`'s `sender` |

A *vendor* is not a unit of coverage — `replicate` alone is five pairs, one per modality, since a
single prediction API serves everything it hosts — which is part of how "8 pairs" and "all seven
vendors" came to be quoted interchangeably. Coverage moving from 8 to 16 did not move the
dispatch column at all, which is the table's whole point.

### The `pending-adapter` degrade is honest reporting, not evidence

The gap survived review because everything around it behaved correctly. A native-wire rung on a
node without a translator resolves to `pending-adapter` (`apr_backends.erl`); a rung the transport
could not complete is recorded as an attempt with `dialed => false`; the walk carries on to the
free, terminal placeholder. Nothing errored, every request was answered, and the suite was green.

**That is the ladder working — and it is exactly what it looks like when nothing can dial at
all.** An honest degrade reports a rung that did not answer. It does not distinguish *could not be
reached* from *was never sent*, and it was never meant to: always-completes is a promise about the
response, not a claim about the network. So `pending-adapter`, an undialed attempt and a
placeholder answer are **reports, never evidence** — a test that asserts only "a response came
back" passes identically against a router with a live transport and a router with none, which is
what happened here.

What closes that hole is asserting the *state* rather than the outcome.
`provider-router-erl/test/apr_dispatch_state_tests.erl` pins both columns of the table above and
pins that they move independently: the shipped sender is `{apr_transport, dial, 2}`, an inline
anonymous default reports `inert`, coverage is 8 either way, and a translator-absent node still
reports its 8 while dialing the OpenAI-wire vendors perfectly well. "Can it dial" is now a question
the suite answers.

The ordering consequence belongs to `chief/52`: **widening what a router renders has no observable
effect until something sends it.** Breadth is work on top of a transport, not instead of one.
