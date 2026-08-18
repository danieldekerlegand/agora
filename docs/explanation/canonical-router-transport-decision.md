# The canonical router's transport — the LiteLLM-fronting question, closed

> **Status:** Current · **Updated:** 2026-08-18 · **Owner:** agora

**Decision:** the canonical Erlang router **dials for itself**. LiteLLM is **declined as the
router's dispatch path** and **adopted as an optional backend** a deployment may point a rung at.
The transport work stands (`chief/73` US-1).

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

The blocking defect it responds to is real. `provider-router-erl/src/apr_router.erl:216` ships

```erlang
default_transport() ->
    fun(_Backend, _Payload) -> {error, <<"no live transport configured">>} end.
```

there is no HTTP client anywhere in `provider-router-erl/src/`, and nothing injects a live
transport. The router **renders** a vendor's native request (the Rust codec in
`translation/crates/wire`, driven by `apr_translate.erl`) and then sends nothing.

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
   is already built and is ahead: the Rust codec covers **8 `(vendor,modality)` pairs across all
   seven native-wire vendors**, against the 2 the Python-side LiteLLM borrow makes dialable
   ([`prior-art.md`](prior-art.md)).
2. **It reverses a cutover that is mid-flight.** ADR-0004 moved the canonical router *off*
   Python; `provider-router/` is retained as the byte-for-byte executable specification, not as a
   runtime dependency. Making a Python process mandatory on the canonical request path undoes
   that direction while the tree is still carrying the cost of it.
3. **A gateway's cost model is fail-open where agora's is fail-closed.** LiteLLM's
   `cost_per_token` answers `(0, 0)` for an unmapped model — *free* where agora means *unknown*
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
- **STANDS** — `chief/73` US-1: a live transport native to the BEAM. The choice between
  `agentjido/req_llm` and a bare HTTP client (`gun`, same maintainer and ISC license as the
  already-used cowboy) is recorded there, against the six questions
  [`prior-art.md`](prior-art.md) sets for it.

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
