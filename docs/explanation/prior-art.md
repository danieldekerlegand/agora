# How agora relates to existing tools

> **Status:** Current · **Updated:** 2026-12-24 · **Owner:** agora

agora is the **runtime** that implements the [koine](https://github.com/danieldekerlegand/koine)
specifications — *koine specifies, agora implements*. This document places each of agora's
components against the established tools and standards it reuses, so you can see exactly where
agora provides something new and where it is deliberately standing on existing work.

The guiding principle is the same as koine's: **reuse established interfaces; don't invent new
ones.** Everything here is reached over the wire (MCP/A2A + OpenAI-compatible HTTP); the
implementation language is an internal detail.

> **Every comparison in this document carries the date it was verified**, because a competitive
> claim is a reading of somebody else's software at a moment and decays into marketing the day it
> stops being re-checked — which is exactly how the budget-ceiling claim below went stale. An
> undated comparison here is a bug. Re-checking them is a standing item in
> the *Ongoing* block of [ROADMAP.md](../../ROADMAP.md):
> **every 90 days, and before any tasklist that cites one** — last done 2026-12-24, next due **2027-03-24**.

## provider-router — an OpenAI-compatible model gateway

**What it is:** a model gateway exposing the OpenAI-compatible API, with a fallback ladder
(paid → local → deterministic placeholder), cost estimation, and per-request budget ceilings.
The bottom placeholder rung always completes, so a fresh install answers immediately and spends
nothing.

**How it relates:** this is the same *category* as general LLM gateways such as
[LiteLLM](https://github.com/BerriAI/litellm) and OpenRouter — OpenAI-compatible fronts over many
providers with fallbacks and budgets. Within koine, the provider-router is the **"leaf" model
capability**: a single backend ladder exposed as a KCB capability (via an Agent Card), distinct
from the capability-bus registry (which routes *between* participants and never proxies). If you
already run an OpenAI-compatible gateway, you can expose it as a KCB capability the same way — the
router is a reference implementation, not a mandate.

**Measured against thirteen gateways (2026-12-24).** LiteLLM was measured in 2026-08 in
[`spike-litellm-leaf.md`](spike-litellm-leaf.md), with runnable evidence. This re-check read the
source or docs of LiteLLM and twelve others; [the table below](#the-gateways-checked) says what
each does. "Not found" there means a search found nothing, not that the feature is known to be
absent.

**Checking a budget before spending is a commodity, and agora does not claim it.** LiteLLM checks
cumulative key and team budgets before a call, and has since at least 1.95.0. An earlier version of
this document credited that to `fail_closed_budget_enforcement` and called the spike's N4 finding
superseded because of it. Both were wrong. The flag refuses a request when the spend behind a budget
cannot be verified and, since 1.101.0, when the request's estimated cost does not fit what is left of
the budget ([its docs](https://github.com/BerriAI/litellm-docs/blob/main/docs/proxy/fail_closed_budgets.md)).
Those are still the operator's cumulative budgets. N4 stands: LiteLLM gives a caller no way to cap
what one request may cost.

**A caller's ceiling on one request is not agora's alone either.** OmniRoute takes one in dollars
(`X-OmniRoute-Budget`) and filters out candidates estimated to cost more. It differs in its rules: it
applies to `auto` routes only, estimates from the input tokens and a blended rate, gives an unpriced
model the pool's median price, and by default goes over the cap when nothing fits. OpenRouter's
`max_price` (unverified), TrustGate's `cost_cap` and GoModel's `max_price_per_mtok` cap a model's unit price
instead.

What agora can still say is how its ceiling behaves. Three claims are about the rules it is enforced
under, and the fourth is about the ladder a refusal falls through. Each names the assertion that
holds it. Python paths are under `provider-router/tests/`, Erlang ones under
`provider-router-erl/test/`.

1. **An `unpriced` rung never passes a ceiling, and nobody has to switch that on** (2026-12-24).
   Refusing an unpriced model is **not agora's alone**, but elsewhere it is a setting or a special
   case, or the model is priced by a guess; [the table](#the-gateways-checked) has each. LiteLLM's
   `cost_per_token` answers `(0, 0)` for some providers' unmapped models, Ollama's among them, and
   raises for others. agora treats unpriced as
   **un-ceilable**: `rate_for` returns `(0.0, unpriced=True)` and `within` refuses that rung under
   *any* ceiling, however generous.
   *Asserted:* `test_cost.py::TestRates::test_unknown_provider_is_flagged_unpriced_not_free`,
   `test_cost.py::TestCeiling::test_an_unpriced_rung_never_satisfies_a_ceiling`,
   `test_budget.py::TestZeroCeilingNeverSpends::test_an_unpriced_paid_vendor_is_refused_under_any_ceiling`,
   and — with LiteLLM's own price map layered underneath as a rate source —
   `test_cost.py::TestTheKeptRulesUnderARateSource::test_a_model_no_layer_prices_stays_unpriced_never_zero`.
   Erlang: `apr_cost_tests:an_unknown_provider_is_unpriced_not_free_test/0` and
   `apr_cost_tests:an_unpriced_rung_is_refused_under_any_ceiling_test/0`.

2. **The ceiling is denominated in `budget_units`**, not in an assumed currency.
   Abstract units are not new: Routerly has provider units and Token Bank its own credits
   (2026-12-24). This one is fixed by the protocol, with rates a deployer can replace.
   KCB ceilings travel between projects with no shared billing account, so a ceiling that
   presumes USD can only ever bound money — an abstract unit is what makes a
   non-currency allocation (a quota, a credit, a research allocation) enforceable at all. The
   shipped sheet is *anchored* at 1 unit = US$0.00001 rather than *expressed* in dollars, and a
   currency-denominated rate source is converted on the way in; a silent conversion would be a
   mispriced ceiling.
   *Asserted:* `test_cost.py::TestTheKeptRulesUnderARateSource::test_a_sourced_rate_arrives_denominated_in_budget_units`,
   `::test_a_ceiling_is_compared_in_budget_units_not_dollars` (a request US$0.10 would have
   bought must not pass a ceiling of `0.10` *units*), and
   `::test_the_canonical_router_anchors_a_budget_unit_identically` — the lockstep half, so a
   ceiling stays a comparable scalar across both routers. Erlang:
   `apr_cost_tests:unit_of_names_what_a_rate_is_charged_against_test/0`,
   `apr_cost_tests:a_dollar_rate_becomes_budget_units_here_test/0`, and
   `apr_cost_tests:the_dollar_anchor_is_stated_both_ways_round_test/0`.

3. **`measure()` sizes non-text modalities**, so the ceiling means something for image, speech,
   music and video rather than only for tokens: seconds of video (× `n`), characters of speech,
   generations for image and music — each erring high on purpose when the request states no
   size. A rate source may move the rate but never the quantity. No gateway here was found letting a
   *caller* bound one of these requests by its projected size (2026-12-24). LiteLLM comes closest: it
   can hold `n` × an image's price against the operator's budget before the call. Its docs say a
   configured model group priced per image takes no hold, and nothing was found that holds for
   characters or seconds. Squirrel multiplies a per-image price by `n`, but to rank providers.
   *Asserted:* `test_cost.py::TestMeasure::test_speech_measures_the_input_text`,
   `::test_video_multiplies_seconds_by_count`, `::test_image_and_music_count_generations`, and
   `test_cost.py::TestTheKeptRulesUnderARateSource::test_the_non_text_measure_is_untouched_by_the_source`.
   Erlang: `apr_cost_tests:speech_measures_characters_test/0`,
   `apr_cost_tests:video_measures_seconds_times_count_test/0`, and
   `apr_cost_tests:image_and_music_measure_the_count_test/0`.

4. **The ladder terminates in a rung that cannot fail** — the strongest of the four, and the one
   none of the thirteen gateways was found to ship (2026-12-24; `req_llm` is **unevaluated** —
   criterion 2 below is precisely this question). An operator can assemble something close in
   LiteLLM by giving a deployment a `mock_response` and listing it last.
   The distinction is the whole claim: *having* a last entry and
   *terminating because the last entry cannot fail* are different guarantees. The first says what
   gets tried last; the second says the request is answered — deterministically, at zero spend,
   with the artifact declaring itself a stand-in. LiteLLM's `Router` does reach agora's
   placeholder when the rung above errors (spike exp 3, 2026-08-02), but it has no *terminal-rung*
   concept: the chain terminates only because the entry agora put at the bottom cannot fail, so
   the guarantee is agora's whichever library carries the ladder. This is also why criterion 2
   below holds the requirement open against `req_llm` — breadth bought by making the last rung
   merely *last* has spent it. A refusal, whoever else can also make one, is only useful if
   something still answers.
   *Asserted:* `test_zero_spend.py::test_a_bare_environment_resolves_every_modality_to_the_placeholder`,
   `::test_the_placeholder_stays_terminal_even_when_configured_away` (an operator narrows the
   ladder to nothing; the router still answers), and
   `::test_a_broken_ladder_variable_still_completes`. Erlang:
   `apr_zero_spend_SUITE:a_crashing_rung_falls_through_to_placeholder/1`,
   `apr_zero_spend_SUITE:a_timing_out_rung_falls_through_to_placeholder/1`, and
   `apr_zero_spend_SUITE:broken_ladder_variable_still_completes/1`.

**Vendor dispatch is agora's own, and LiteLLM is not on the canonical path** (verified
2026-08-11, restated 2026-08-13). The canonical
router is Erlang (ADR-0004) and contains no LiteLLM: it renders for all seven vendors whose wire
format is not OpenAI-shaped — anthropic, gemini, replicate, elevenlabs, runway, luma, minimax —
through the Rust codec in [`translation/crates/wire`](../../translation/crates/wire), driven by
`provider-router-erl/src/apr_translate.erl` as a **supervised external OS process (a port, not a
NIF)** so that a fault in wire-format code costs one pipe rather than the node. That codec
covers **16 `(vendor,modality)` pairs across all seven vendors** (8 until `chief/52` widened
it — `replicate` alone is five of them, one prediction API for everything it hosts).

That number is **wire coverage**, and it is not the same claim as **dispatch**. Until `chief/73`
US-1 the router rendered all eight pairs and *sent none of them* — the shipped
`default_transport/0` answered `no live transport configured` — and every rung degraded honestly
to the free placeholder while doing it. Both halves are dialable now (`apr_transport.erl`), and
the two questions are kept apart deliberately: see
[the transport decision record §6](canonical-router-transport-decision.md#6-coverage-is-not-dispatch--how-to-read-the-two-numbers),
and `apr_router:dispatch_state/0` for the router's own answer.

LiteLLM's own adapters *are* borrowed rather than reimplemented — but only in the **superseded
Python router**, off by default behind `AGORA_LITELLM=1`, where they make **4 of 7** vendors
dialable, in 6 pairs (anthropic text, gemini text and image, replicate text, runway image and video). So the
borrowed adapters are not this router's dispatch path of record; the hand-written Rust codec is,
and it is ahead of them 16 pairs to 6. That is what agora has wired against the 1.95 it locks:
LiteLLM 1.115.0 has native adapters for six of the seven vendors, all but luma, and
covers more modalities of Replicate and MiniMax than 1.95 does (2026-12-24).

That ordering is deliberate, for two reasons that are independent of each other. LiteLLM cannot
reach the canonical path without a NIF (an embedded interpreter in the BEAM's address space, where
a fault becomes the node's) or a Python sidecar (safe for the node, but it either duplicates the
Rust codec at greater weight or moves the pre-dial refusal below the transport boundary, into
cost accounting that reads an unpriced model as *free*). And LiteLLM **1.82.7 and 1.82.8 were
backdoored on PyPI in March 2026** (recorded by the 2026-08-11 sweep) — which is why the optional Python-side extra is floored at
`>=1.95`, off unless `AGORA_LITELLM=1`, and why the floor is asserted by a test rather than left
to a comment. Both arguments, and the pin, are in
[`litellm-dispatch-adapter.md`](../archive/litellm-dispatch-adapter.md).

**The untried option for canonical-side breadth: `agentjido/req_llm`.** Neither reason above is an
argument against *breadth*, and the hand-written Rust codec is not the only way to get it. The
candidate nobody here has evaluated is
[`agentjido/req_llm`](https://github.com/agentjido/req_llm) — facts re-verified **2026-12-24**
against hex.pm and the project's source and README:

| | Observed 2026-12-24 |
|---|---|
| Stars / org | **617** on GitHub, single-org (558 on 2026-08-13) |
| License | **Apache-2.0** |
| Latest stable | **v1.33.0**, released 2026-12-17 on hex.pm (v1.20.0 on 2026-08-13) |
| Coverage | About **43 provider modules** by file count, shared and local ones included. Its README claims support evidence for 600+ models, counted differently from the 1,205 recorded in August. No replicate, runway or luma module found |
| Runtime | **Native BEAM** — an Elixir library over `Req`/`Finch`; no port program, no Python sidecar |
| Accounting | Token usage and USD cost per response. An unknown price is now reported as unknown rather than zero |

**It is a candidate, not an adoption.** Some 40 maintained provider modules against 7 codecs
written by hand is the asymmetry that decides a build-vs-adopt call, so it deserves a real
evaluation rather than a default. What that evaluation has to answer, before any of it counts:

1. **Does it sit *below* the injected transport boundary?** The ladder, budget and cost layer never
   learns a provider's name — that is what makes the transport a one-module swap
   (`apr_router.erl`'s `transport` option). If adopting `req_llm` means the dial decision moves
   down into it, **pre-dial refusal** — a ceiling that skips a tier *without* dialing it — is what
   gets spent to buy the breadth. That is no longer a claim about being alone in having a ceiling
   (see above): it is that a refusal taken *below* the transport boundary cannot enforce agora's
   rules for a ceiling, because at that depth the caller's `budget_units`
   and an unpriced rung are no longer visible to it.
2. **Does the always-completes ladder stay structural?** In-BEAM means a fault is the node's fault,
   which is precisely the property `apr_translate.erl` buys by paying for a port. The terminal
   zero-spend rung must remain one that cannot fail.
3. **The `unpriced` rule is not negotiable.** `req_llm`'s own README calls its pricing "an
   observability and estimation feature, not an invoice guarantee". That makes it usable as a
   *rate source* under `AGORA_PRICE_TABLE`; it may never become the ceiling check, because agora's
   rule is that an unpriced model never passes a ceiling (fail-closed, where reading an unmapped
   model as free is fail-open).
4. **It is Elixir, and this router is Erlang/rebar3.** Adopting it pulls Elixir and the
   `Req`/`Finch` tree into a `rebar3` build and gate — a build-system question, not just a library
   choice.
5. **The KCB manifest is agora's promise, not a vendor catalog passthrough.** 40 providers reachable
   is not 40 capabilities advertised; what the manifest claims must stay what this router will
   answer for.
6. **Maintainer pool.** 617★ single-org is thin for a layer-zero dependency on a request hot path —
   the same standard that disqualified an unpinned LiteLLM applies here, and points at pinning and
   vendoring discipline rather than at a veto.

One clarification that keeps this comparison honest: the Rust codec provides **wire coverage** — it
renders each vendor's native request — and the **sender** is a separate concern. It now exists:
`chief/73` US-1 built `apr_transport.erl` over OTP's own `httpc`, and it is what
`apr_router:default_transport/0` returns, so a rendered request is actually sent. `req_llm` was a
candidate for *both* halves at once, which is why the call belonged with
`chief/73-canonical-router-live-transport`; it was declined as the **sender** there (the reasoning
is in [`canonical-router-transport-decision.md`](canonical-router-transport-decision.md) §5) and
remains open as a candidate for **breadth**, which is `chief/75`'s and `chief/52`'s question.

**The prior question — should agora dial at all, or front a self-hosted LiteLLM? — is closed:** it
dials for itself, and a gateway is adoptable as a *backend* rather than as the dispatch path. The
recovered ADR-0004 reasoning, LiteLLM's maintenance figures as a **dependency** (re-observed
2026-08-18), the gateway/governance boundary and the conditions that would re-open the question are
in [`canonical-router-transport-decision.md`](canonical-router-transport-decision.md).

### The gateways checked

Read on **2026-12-24** from each project's source or docs. "Not found" means a search found nothing.

| Gateway | Ceiling on one request | Model with no known price | Budget unit |
|---|---|---|---|
| [LiteLLM](https://github.com/BerriAI/litellm) 1.115.0 | None; cumulative budgets, checked before the call. An operator can have requests refused whose estimate does not fit | Admitted; refused if the operator opts in | USD |
| [Portkey](https://github.com/Portkey-AI/gateway) 2.2.3 (its `2.0.0` pre-release branch; the released 1.15.2 has no budgets) | Not found; cumulative | Not counted towards the budget | USD or tokens |
| [OpenRouter](https://openrouter.ai) (hosted; **unverified**, its docs could not be opened and this is from search extracts) | Caller's `max_price`, on unit price | Not established | USD |
| [GoModel](https://github.com/ENTERPILOT/GoModel) 0.2.15 | Operator's `max_price_per_mtok`, on unit price; budgets are "soft limits" | Dropped if that cap is set; otherwise reported as unknown | USD |
| [VoidLLM](https://github.com/voidmind-io/voidllm) 0.0.39 | None; cumulative | Refused for pattern entries when a cost budget applies, else zero | One currency, or tokens |
| [freellmpool](https://github.com/0xzr/freellmpool) 0.14.5 | No money budgets found | Not applicable | Provider quotas |
| [Gozar](https://github.com/sina2266/Gozar) 0.1.0 | None; cumulative | Not applicable; no price data | Requests, tokens |
| [Token Bank](https://github.com/wink-run/tokenbank) 0.7.7 | Not found | Charged a default of 5 credits per 1,000 tokens; refused if the operator disabled the model | Its own credits |
| [Routerly](https://github.com/Inebrio/Routerly) 0.6.1 | None; does not estimate the routed request | Adds zero to the budget | USD, calls, tokens, provider units |
| [Squirrel](https://github.com/mylxsw/llm-gateway) 1.0.37 | No budgets found | Counts as zero when ranking by cost | Not applicable |
| [FreeLLM](https://github.com/Devansh-365/freellm) 2.2.0 | None; request and token caps | Treated as free when picking free models | Requests, tokens |
| [TrustGate](https://github.com/NeuralTrust/TrustGate) 1.11.0 | Operator's `cost_cap`, on unit price | Refused by `cost_cap` by default, and by a per-key or key-group dollar budget in blocking mode; otherwise adds zero | Tokens or USD |
| [OmniRoute](https://github.com/diegosouzapw/OmniRoute) 3.8.56 | Caller's `X-OmniRoute-Budget`, on estimated input cost; `auto` routes only, soft by default | Priced at the pool's median | USD |

All thirteen proxy the call. None was found to let a caller cap an image, speech, music or video
request by its projected size, or to end in a built-in rung that cannot fail. LiteLLM and TrustGate serve A2A cards for
agents registered with them. A gateway publishing a card for **itself** is not unique to agora
either: [OmniRoute](https://github.com/diegosouzapw/OmniRoute) does.

## discovery registry — capability discovery, addresses not proxies

**What it is:** the KCB registry. `find` a capability and it returns an **address**; it ranks
routes cheapest-first and can chain capabilities across planes into a path. It never relays
traffic — peers dial each other directly.

**How it relates:** conceptually similar to an agent registry/catalog over A2A Agent Cards. A2A has
[not standardized a registry API](https://github.com/a2aproject/A2A/blob/main/docs/topics/agent-discovery.md),
though vendors ship their own (2026-12-24). agora's registry adds two things on top of a flat
lookup: **cross-plane path-finding** (compose knowledge→media capabilities) and **cost-ranked**
routing with projected spend, so a caller can gate budget before invoking. No registry was found that
does both (2026-12-24, from a few searches, so with moderate confidence).

## resolver — identity resolve & reconcile

**What it is:** the KINP resolver's two verbs. `resolve` computes a merged view of an entity
(never crossing a `based_on` edge — the identity firewall); `reconcile` maps an ambiguous
name to a stable id.

**How it relates:** `reconcile` consumes the [Entity Reconciliation API](https://openrefine.org/docs/technical-reference/reconciliation-api)
(as used by OpenRefine and Wikidata) directly — a W3C Community Group report, not a W3C standard — the same request/response shape reconciliation
services already speak. It covers matching and prescribes no merge (2026-12-24). agora adds the firewall-aware merge and the auto-apply/review-queue policy.

## translation engine — knowledge & media payload translation

**What it is:** translates KGP/KMI payloads between koine's canonical graph shape and the dialects
on either side of a bridge. One core, several front-ends (WebAssembly, native Python binding, HTTP
service).

**How it relates:** a data-plane translator over koine's serializations (which themselves project
to Neo4j/Datalog/ProbLog/Prolog/TSV for knowledge and the NLE/EDL formats for media). It moves
payloads; it is not a transport or a hub.

## conformance console — scenario runner over real connections

**What it is:** a [KCS](https://github.com/danieldekerlegand/koine/blob/main/specs/conformance-scenario.md)
scenario runner + UI. It discovers participants, opens the **same direct MCP/A2A links production
uses**, records every exchange, and evaluates cross-plane assertions. It observes; it is not a hub.

**How it relates:** it tests the actual A2A/MCP protocols end-to-end rather than mocking them, and
it is not alone in that (2026-12-24). The A2A [TCK](https://github.com/a2aproject/a2a-tck) and the MCP
[conformance suite](https://github.com/modelcontextprotocol/conformance) each test one
implementation, and A2A's [ITK](https://github.com/a2aproject/a2a-itk) sends one instruction through
a cluster of live agents and checks the trace. What this adds is assertions about **meaning across
planes** — identity, knowledge, media — over a deployment's own participants, where ITK checks that
A2A messages got through agents built for the test.
Reports are content-addressed and archivable.

## Summary

Every "agora's addition" below is a comparison, and a comparison is only as fresh as its date: all of
them were re-checked **2026-12-24**.

| Component | Reuses | agora's addition |
|---|---|---|
| provider-router | OpenAI API; general LLM-gateway pattern; a caller's ceiling on one request | always-completes zero-spend terminal rung; `budget_units` denomination; non-text `measure()` under a caller's ceiling; `unpriced` never passes a ceiling, with nothing to switch on; KCB exposure; its **own** native-vendor wire codec (Rust, 7 vendors) |
| discovery registry | A2A Agent Card discovery | cross-plane path-finding; cost-ranked routing; addresses-not-proxies |
| resolver | Entity Reconciliation API | identity-firewall-aware merge; review policy |
| translation engine | koine serialization projections | one core, multiple front-ends |
| conformance console | real MCP/A2A connections | cross-plane semantic assertions |
