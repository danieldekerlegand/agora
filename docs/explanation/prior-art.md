# How agora relates to existing tools

> **Status:** Current · **Updated:** 2026-08-18 · **Owner:** agora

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
> **every 90 days, and before any tasklist that cites one** — next due **2026-11-11**.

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

**Measured against LiteLLM (spike run 2026-08-02, comparison re-checked 2026-08-11):**
[`spike-litellm-leaf.md`](spike-litellm-leaf.md) takes that comparison apart feature by feature,
with runnable evidence. Short version: LiteLLM covers the mlx-serve and local tiers, and has no
always-completes terminal rung and no KCB manifest — those two are agora's, and the spike shows
why. The four claims that survive that comparison are enumerated below, each with its assertion.

**A hard budget ceiling is *not* on that list, and this document used to say it was.** The spike's
N4 finding — that no caller-supplied ceiling could refuse a rung *before* dialing it, because
LiteLLM's budget primitives were cumulative and merely aborted — was true of `litellm==1.95.0` on
2026-08-02 and is **superseded as of 2026-08-11**: LiteLLM now ships **dollar-denominated pre-call
budgets with `fail_closed_budget_enforcement`**. Enforcing a budget before spending is therefore a
commodity, agora is not alone in doing it, and nothing here should imply otherwise. N4 is re-dated
in place rather than deleted, so the record shows a claim that was tested and later overtaken.

**What survives is narrower, and every piece of it is checkable from here.** Three of the four
are properties of the *rules a ceiling is enforced under* rather than of the ceiling itself; the
fourth is a property of the ladder a refusal falls through. Each names the assertion that holds
it, so the next survey can re-check a claim the same way this one was — Python paths are under
`provider-router/tests/`, Erlang ones under `provider-router-erl/test/`.

1. **An `unpriced` rung never passes a ceiling** (contrast verified 2026-08-11). LiteLLM's
   `cost_per_token` answers `(0, 0)` for an unmapped model — *free* where it means *unknown*,
   i.e. fail-**open** on exactly the case a ceiling exists to catch, which would make an unknown
   vendor the cheapest route in the ladder. agora treats unpriced as **un-ceilable**: `rate_for`
   returns `(0.0, unpriced=True)` and `within` refuses that rung under *any* ceiling, however
   generous.
   *Asserted:* `test_cost.py::TestRates::test_unknown_provider_is_flagged_unpriced_not_free`,
   `test_cost.py::TestCeiling::test_an_unpriced_rung_never_satisfies_a_ceiling`,
   `test_budget.py::TestZeroCeilingNeverSpends::test_an_unpriced_paid_vendor_is_refused_under_any_ceiling`,
   and — with LiteLLM's own price map layered underneath as a rate source —
   `test_cost.py::TestTheKeptRulesUnderARateSource::test_a_model_no_layer_prices_stays_unpriced_never_zero`.
   Erlang: `apr_cost_tests:an_unknown_provider_is_unpriced_not_free_test/0` and
   `apr_cost_tests:an_unpriced_rung_is_refused_under_any_ceiling_test/0`.

2. **The ceiling is denominated in the caller's own `budget_units`**, not in an assumed currency.
   KCB ceilings travel between projects with no shared billing account, so a ceiling that
   presumes USD can only ever bound money — denominating it in the caller's unit is what makes a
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
   size. A token-counting projection has no answer for any of them, and a rate source may move
   the rate but never the quantity.
   *Asserted:* `test_cost.py::TestMeasure::test_speech_measures_the_input_text`,
   `::test_video_multiplies_seconds_by_count`, `::test_image_and_music_count_generations`, and
   `test_cost.py::TestTheKeptRulesUnderARateSource::test_the_non_text_measure_is_untouched_by_the_source`.
   Erlang: `apr_cost_tests:speech_measures_characters_test/0`,
   `apr_cost_tests:video_measures_seconds_times_count_test/0`, and
   `apr_cost_tests:image_and_music_measure_the_count_test/0`.

4. **The ladder terminates in a rung that cannot fail** — the strongest of the four, and the one
   no gateway surveyed here ships (surveyed 2026-08-02, re-checked 2026-08-11; the survey is
   LiteLLM, and `req_llm` is **unevaluated** — criterion 2 below is precisely this question).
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
Python router**, off by default behind `AGORA_LITELLM=1`, where they make **3 of 7** vendors
dialable (anthropic and gemini text, runway video — `chief/51` US-1 added the third). So the
borrowed adapters are not this router's dispatch path of record; the hand-written Rust codec is,
and it is ahead of them 16 pairs to 3.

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
[`agentjido/req_llm`](https://github.com/agentjido/req_llm) — facts re-verified **2026-08-13**
against the GitHub API, hex.pm and the project README:

| | Observed 2026-08-13 |
|---|---|
| Stars / org | **558**, single-org (the 2026-08-11 sweep recorded 554) |
| License | **Apache-2.0** |
| Latest stable | **v1.20.0**, released 2026-08-10 on hex.pm (the sweep's `v1.0.0` is stale) |
| Coverage | **1,205 models across 21 implemented provider integrations** (1,218 / 22 counting a cataloged-but-unimplemented namespace) |
| Runtime | **Native BEAM** — an Elixir library over `Req`/`Finch`; no port program, no Python sidecar |
| Accounting | Normalized per-response token usage plus `input_cost`/`output_cost`/`total_cost` in USD |

**It is a candidate, not an adoption.** 21 maintained provider integrations against 7 codecs
written by hand is the asymmetry that decides a build-vs-adopt call, so it deserves a real
evaluation rather than a default. What that evaluation has to answer, before any of it counts:

1. **Does it sit *below* the injected transport boundary?** The ladder, budget and cost layer never
   learns a provider's name — that is what makes the transport a one-module swap
   (`apr_router.erl`'s `transport` option). If adopting `req_llm` means the dial decision moves
   down into it, **pre-dial refusal** — a ceiling that skips a tier *without* dialing it — is what
   gets spent to buy the breadth. That is no longer a claim about being alone in having a ceiling
   (see above): it is that a refusal taken *below* the transport boundary cannot enforce the three
   rules in criterion 3 and the summary table, because at that depth the caller's `budget_units`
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
5. **The KCB manifest is agora's promise, not a vendor catalog passthrough.** 21 providers reachable
   is not 21 capabilities advertised; what the manifest claims must stay what this router will
   answer for.
6. **Maintainer pool.** 558★ single-org is thin for a layer-zero dependency on a request hot path —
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

## discovery registry — capability discovery, addresses not proxies

**What it is:** the KCB registry. `find` a capability and it returns an **address**; it ranks
routes cheapest-first and can chain capabilities across planes into a path. It never relays
traffic — peers dial each other directly.

**How it relates:** conceptually similar to an agent registry/catalog over A2A Agent Cards (an
area A2A itself is actively standardizing). agora's registry adds two things on top of a flat
lookup: **cross-plane path-finding** (compose knowledge→media capabilities) and **cost-ranked**
routing with projected spend, so a caller can gate budget before invoking.

## resolver — identity resolve & reconcile

**What it is:** the KINP resolver's two verbs. `resolve` computes a merged view of an entity
(never crossing a `based_on` edge — the identity firewall); `reconcile` maps an ambiguous
name to a stable id.

**How it relates:** `reconcile` consumes the [W3C Entity Reconciliation API](https://openrefine.org/docs/technical-reference/reconciliation-api)
(as used by OpenRefine and Wikidata) directly — the same request/response shape reconciliation
services already speak. agora adds the firewall-aware merge and the auto-apply/review-queue policy.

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

**How it relates:** it tests the actual A2A/MCP protocols end-to-end rather than mocking them.
Reports are content-addressed and archivable.

## Summary

Every "agora's addition" below is a comparison, and a comparison is only as fresh as its date:
the LiteLLM readings were measured **2026-08-02** and re-checked **2026-08-11**, the `req_llm`
facts were taken **2026-08-13**, and the registry / resolver / translation / console rows compare
against published standards (A2A Agent Cards, the W3C Reconciliation API, MCP) rather than a
moving product, so they age with the specs and not with a release.

| Component | Reuses | agora's addition |
|---|---|---|
| provider-router | OpenAI API; general LLM-gateway pattern; **budget enforcement before the call** (no longer agora's own — LiteLLM ships dollar-denominated pre-call budgets with `fail_closed_budget_enforcement`, 2026-08-11) | always-completes zero-spend terminal rung; `unpriced` never passes a ceiling; `budget_units` denomination; non-text `measure()`; KCB exposure; its **own** native-vendor wire codec (Rust, 7 vendors — not LiteLLM's, 2026-08-13) |
| discovery registry | A2A Agent Card discovery | cross-plane path-finding; cost-ranked routing; addresses-not-proxies |
| resolver | W3C Entity Reconciliation API | identity-firewall-aware merge; review policy |
| translation engine | koine serialization projections | one core, multiple front-ends |
| conformance console | real MCP/A2A connections | cross-plane semantic assertions |
