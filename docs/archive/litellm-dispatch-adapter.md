# The LiteLLM dispatch adapter — what agora delegated, and what it kept

> **Status:** Archived · **Updated:** 2026-08-18 · **Owner:** agora

**Status:** landed (US-2). **Follows:** [the US-1 spike](../explanation/spike-litellm-leaf.md), whose verdict
for this story was *GO, NARROWED*. **Code:**
`provider-router/src/agora_provider_router/litellm_dispatch.py`.
**Tests:** `provider-router/tests/test_litellm_dispatch.py`.

> **Corrected 2026-12-24.** This document says `fail_closed_budget_enforcement` made a hard ceiling a
> commodity, and that `cost_per_token` answers `(0, 0)` for every unmapped model. Both were misread, and
> its vendor counts are of their date: 4 of 7 vendors now, in 6 pairs, against the codec's 16;
> [`spike-litellm-leaf.md`](../explanation/spike-litellm-leaf.md) has the correction.

> ## ⚠️ Scope correction — 2026-08-11
>
> **This adapter is scoped to the superseded Python router only. The canonical router contains
> no LiteLLM at all** — no dependency in `rebar.config`, no import, no dispatch path. The name
> survives under `provider-router-erl/` in four files and comments only — `apr_cost.erl`,
> `apr_backends.erl`, `apr_conformance_SUITE.erl`, `apr_local_backend_tests.erl` — every
> occurrence an attributed reference to the *Python* side or to this document. No code, no
> configuration and no test assertion stands behind any of them.
>
> The canonical Erlang router (ADR-0004) **renders** for all seven native-wire vendors —
> anthropic, gemini, replicate, elevenlabs, runway, luma, minimax — through the **Rust port
> program** [`translation/crates/wire`](../../translation/crates/wire), built by
> [`provider-router-erl/build-translator.sh`](../../provider-router-erl/build-translator.sh) and
> driven by [`apr_translate.erl`](../../provider-router-erl/src/apr_translate.erl) as a supervised
> external OS process.
>
> **Renders, not dials — the distinction matters and this note originally blurred it.** When
> this correction was written the router could put a request into any of those seven wire
> formats and **send none of them**: `apr_router:default_transport/0` answered `no live transport
> configured`. Coverage was 8 `(vendor,modality)` pairs; dispatch was zero. The sender landed
> separately, in `chief/73` US-1 (`apr_transport.erl`), so as of 2026-08-18 the word *dials* is
> earned — but the two numbers are still different questions, and
> [the transport decision record §6](../explanation/canonical-router-transport-decision.md#6-coverage-is-not-dispatch--how-to-read-the-two-numbers)
> is where they are read side by side.
>
> **A port, not a NIF, and that is the point.** That rationale is not re-argued here; it is
> quoted from where it is enforced, the module doc of `apr_translate.erl`:
>
> > The router's invariant is that no rung can take down the node. A NIF runs inside the BEAM's
> > address space, where a panic or a segfault in third-party wire-format code would be exactly
> > the failure the sacred ladder exists to make impossible; "fail-safe" would be a claim about
> > the Rust rather than a property of the design. An OS process cannot do that. Here the worst
> > case costs one pipe: the port dies, `handle_info/2` clears it, this call answers
> > `{error, _}`, the rung worker records an undialed attempt and the walk continues to a
> > cheaper — ultimately zero-cost — rung. Always-completes and ZERO-SPEND hold with the
> > translator absent, crashed, hung or wrong.
>
> Read that module doc, not this paragraph, if the two ever drift: *always-completes* is a
> structural property of an OS-process boundary, not a claim about someone else's code.
>
> That makes the coverage picture the **opposite** of what the rest of this document implies:
> the Rust codec covers **8 `(vendor,modality)` pairs across all seven native-wire vendors**,
> where this adapter makes **3 of 7 vendors** dialable (anthropic and gemini text, runway
> video — the third landed in `chief/51` US-1; it was 2 of 7 when this note was written). The
> canonical path is **ahead** of the borrowed one — 8 pairs to 3 — not behind it, and the
> vendor-breadth path of record is `chief/52-wire-codec-vendor-breadth`.
>
> **The code is right; the record was wrong.** Two independent reasons to keep it that way —
> LiteLLM cannot embed in the BEAM without giving up a differentiator, and it has a
> compromised-release history on PyPI — are argued in full, with the pin they imply, under
> [*Why this stays a Python-side borrow*](#why-this-stays-a-python-side-borrow--the-two-reasons-the-code-is-right)
> below.
>
> Everything below remains accurate **for the Python router**. `chief/69` carries the full
> correction across the docs, including `agentjido/req_llm` as the untried option for
> canonical-side breadth.

The spike asked whether an off-the-shelf OpenAI-compatible gateway could replace the
provider-router. The answer was no, and the reason was specific: of the three differentiators
the tasklist named as must-survive — the always-completes zero-spend placeholder rung,
per-request budget ceilings that skip a tier *without dialing it*, and exposure as a KCB
capability — LiteLLM had a mechanism for none **as measured against `litellm==1.95.0` on
2026-08-02**. (The middle one is **superseded as of 2026-08-11**: LiteLLM ships
dollar-denominated pre-call budgets with `fail_closed_budget_enforcement`, so a hard ceiling is
not a differentiator. It is still hand-built here, and the borrow below is still the same borrow
— see §"Which vendors actually became dialable" and
[`prior-art.md`](../explanation/prior-art.md) for the narrower claims that survive.) What LiteLLM does own is
**vendor wire adapters**, which is precisely the one thing this router punts on.

So US-2 is not a swap. It is a **borrow**, kept behind a boundary that already existed: the
injected `Transport`.

## What was delegated

Exactly the paid-tier vendors `backends.py` declares with `wire="native"` — the ones whose
HTTP surface is not OpenAI-shaped, which the router could name, rank and report but never
dial. They resolve to `pending-adapter` because sending them OpenAI JSON would be a fake tier
that fails on every real request. With the adapter on, the covered ones become real rungs.

Nothing else. The OpenAI-wire paid vendors, mlx-serve and Ollama are one OpenAI POST already;
routing them through a second abstraction would buy nothing and would add a translation that
can disagree with `ENDPOINTS`.

## What was kept hand-built — the keep-decision US-2's gate asks for

| Kept | Because the spike found | Asserted by |
|---|---|---|
| The terminal placeholder rung and the always-completes invariant | **N1 NOT COVERED** — LiteLLM's fallback chain terminates only because agora's last entry cannot fail; it has no notion of a rung that must always answer | `tests/test_zero_spend.py`, `TestTheExtraIsOptional` |
| The per-request ceiling, refused **before** the rung is dialed (`Attempt.dialed`) | **N4 NOT COVERED (2026-08-02) — SUPERSEDED 2026-08-11**: LiteLLM's four budget primitives *were* cumulative and aborting, and its cost strategy ranked but never refused; it now ships dollar-denominated pre-call budgets with `fail_closed_budget_enforcement`. Kept as this router's own wire contract, not as a differentiator | `tests/test_litellm_dispatch.py`, `TestTheCeilingStillRefuses` |
| `cost.py` — the `unpriced` rule, `budget_units` denomination, non-text `measure()` | **N5 NOT COVERED** for its two safety rules — `cost_per_token` returns `(0, 0)` for an unmapped model, i.e. *free* where it means *unknown* | `tests/test_cost.py` |
| The AgentCard and its KCB manifest extension | **N6 NOT COVERED** — LiteLLM's A2A support is a *client*; it publishes nothing about itself | `tests/test_manifest.py`, `schemas/` |
| `/v1/audio/music-generations` | **N7** — LiteLLM has no music surface at all | both routers' route tables |

The adapter sits *below* every one of these. A rung over the ceiling is refused before the
transport is reached, so turning the adapter on cannot make a zero-budget request spend
anything — which is a test (`TestTheCeilingStillRefuses`), not a claim: it counts the calls
the stand-in LiteLLM received, the same shape of proof as the spike's experiment 8.

## Which vendors actually became dialable — three, not five

The spike reported LiteLLM adapters for five of the seven native-wire vendors. That count is
right about LiteLLM and wrong about agora: coverage has to line up with the **modality this
router routes each vendor for** (`PAID_PROVIDERS`), and on that test three survive.

> **Updated 2026-08-18 (`chief/51` US-1).** The table below was re-checked pair by pair
> against the pinned `litellm==1.95.0` rather than against the spike's notes, and one row
> moved: **runway video is dialable** and is now a rung. Nothing else moved — replicate,
> minimax and luma are still gaps for the reasons given, and elevenlabs turned out to be a
> gap for a *different* reason than recorded (LiteLLM does carry an ElevenLabs TTS adapter;
> what does not fit is the response shape). Both halves are now asserted rather than
> asserted-about: `TestAgainstTheRealLibrary` checks each covered pair against LiteLLM's own
> `mode` for it, **and** checks each recorded gap is still a gap — so a refusal that has
> quietly gone stale fails the suite instead of ageing in this table.

> **Updated 2026-12-24.** This table is history. agora later widened what it routes each vendor
> for, and three pairs LiteLLM could serve went unnoticed because no gate installed the extra, so
> the check above always skipped. It runs now; the current table is the docstring of
> `provider-router/src/agora_provider_router/litellm_dispatch.py`.

| vendor | agora routes it for | outcome |
|---|---|---|
| **anthropic** | text | **dialable** — `anthropic/` chat |
| **gemini** | text | **dialable** — `gemini/` chat |
| **runway** | video | **dialable** — `runwayml/` video generation (`avideo_generation`); LiteLLM's provider prefix is `runwayml`, agora's vendor name is `runway` |
| replicate | image, music | gap — LiteLLM files replicate under *chat* only, and has no music surface at all |
| minimax | video | gap — LiteLLM covers its chat and speech, not video |
| elevenlabs | speech | gap, but **not for want of an adapter** — LiteLLM dials ElevenLabs TTS; `litellm.aspeech` answers with a binary stream where `/v1/audio/speech` relays a JSON body, so the rung is owed a decision about the *route*, not an upstream adapter |
| luma | video | gap — not a LiteLLM provider at all |

Recording that correction is the point of the anti-fabrication rule this tasklist carries: an
uncovered vendor keeps resolving to `pending-adapter`, which is an honest refusal, rather than
being forced through a translation nobody verified. Widening the table is a one-line change
plus the test that proves the pair round-trips.

## Off by default, for two reasons

`AGORA_LITELLM=1` switches it on and LiteLLM is an optional extra
(`pip install 'agora-provider-router[litellm]'`).

1. **Weight.** 86 declared dependencies and ~166 MB, for three new dialable vendors. That is a
   deployment's call, not the package's. Nothing imports LiteLLM unless the variable is set;
   the import is lazy, and if the extra is missing the rung fails with an actionable message
   and the walk continues — an uninstalled optional dependency degrades the ladder, it never
   denies service.
2. **The byte-for-byte corpus.** The canonical router is Erlang (ADR-0004), and
   `apr_conformance_SUITE` asserts the Erlang and Python surfaces answer with *identical
   bytes*. LiteLLM is a Python library with no Erlang half, so the Python router's **default**
   surface has to stay exactly what it was. Keying the adapter off an `AGORA_*` variable —
   which that suite scrubs before every case — is what keeps the corpus a function of the
   fixture rather than of the capturing host. Verified: re-running
   `capture_python_surface.py` after this change reproduces `python-surface.json` byte for
   byte.

### What holds the two of them (`chief/51` US-3, 2026-08-18)

Both reasons above are claims a later rung could quietly cost, so both are checks rather than
prose. Every one is derived from `NATIVE_ADAPTERS`, so a rung a later story adds is held to
them without anyone remembering to widen a list.

| The claim | What holds it |
|---|---|
| Each `(vendor, modality)` rung is reachable **only** with `AGORA_LITELLM=1` — unswitched it stays `pending-adapter` and is absent from `/v1/models` | `TestOffByDefault`, per rung, the two halves written as a subtraction so they differ in exactly that one variable |
| Merely *installing* the extra moves nothing: the whole discovery-and-generation surface answers identical bytes with and without an importable `litellm` | `TestOffByDefault::test_the_surface_does_not_move_when_the_extra_is_merely_installed` |
| With the variable unset the library is never **imported** — the weight promise, and the reason no import side effect can reach the corpus | `TestOffByDefault::test_the_library_is_never_imported_with_the_variable_unset`, driving the surface with an OpenAI-wire vendor keyed under a zero ceiling so the *pricing* layer (the package's other lazy importer) is exercised too |
| A missing extra degrades the ladder on an actionable message and never denies service, for every rung, in-process and over its own route | `TestTheExtraIsOptional`, per rung; the message is checked against `pyproject.toml`'s own distribution and extra names rather than against itself |
| Re-running `capture_python_surface.py` reproduces `python-surface.json` byte for byte, **even with the switch set in the ambient environment** | `test_python_surface_corpus.py` — one run inheriting the host's environment, one run under `AGORA_LITELLM=1` plus a covered vendor's key, both diffed against the corpus bytes |
| No captured environment switches the adapter on, and every variable the corpus sets — plus `AGORA_LITELLM` itself — falls under a prefix `apr_conformance_SUITE` scrubs | `TestTheCorpusPinsTheDefaultSurface`, reading `SCRUBBED_PREFIXES` out of the Erlang suite rather than restating it |

## Why this stays a Python-side borrow — the two reasons the code is right

The scope correction above says the record was wrong. This section says why the **code** was
right, so the question does not get re-litigated from scratch by the next reader who notices that
a maintained multi-provider library exists. Two reasons, and neither depends on the other.

### 1. LiteLLM cannot embed in the BEAM without costing a differentiator

The canonical router is Erlang (ADR-0004). LiteLLM is a Python library, so there are exactly two
ways to put it on the canonical dispatch path, and each one spends something the router exists
for.

**As a NIF** — which for a Python library means an embedded CPython inside the BEAM's own address
space — it lands on the wrong side of the boundary `apr_translate.erl` exists to hold. The module
doc quoted above is the whole argument: a fault in third-party code becomes a fault *of the node*,
and *always-completes* stops being a structural property of an OS-process boundary and becomes a
claim about somebody else's code. Nothing about that argument is weaker for Python than for Rust;
it is stronger, because a Python rung also drags an interpreter, a GIL and an import graph inside
the node, and a blocking call there holds a scheduler thread instead of yielding it.

**As a Python sidecar** the node is safe again — a sidecar *is* a port, the shape agora already
uses — but the cost moves rather than disappearing, and where it lands depends on how much of
LiteLLM you actually use:

* Used as a **pure wire-format translator**, it is safe and redundant. That is precisely what
  [`translation/crates/wire`](../../translation/crates/wire) already does, for eight
  `(vendor,modality)` pairs against LiteLLM's three — and it would be doing the smaller job with a
  Python interpreter, 86 declared dependencies and ~166 MB on the request hot path, plus the
  supply-chain surface reason 2 is about.
* Used as **itself** — its router, its fallback chain, its cost accounting, the parts that make
  adopting it worth anything — the dispatch decision moves into a component with different rules.
  It has no terminal rung that cannot fail (its fallback chain terminates only because agora's
  last entry cannot), and `cost_per_token` answers `(0, 0)` for a model it has no rate for: **free
  where agora means unknown**, which is fail-**open** exactly where the `unpriced` rule refuses.
  Per-request, caller-supplied refusal taken *before the rung is dialed* survives only while that
  decision stays above the transport boundary, which is the boundary a sidecar would sit below.

Be precise about which half of that is still load-bearing: a hard budget **ceiling** on its own is
no longer a differentiator — LiteLLM ships dollar-denominated pre-call budgets with
`fail_closed_budget_enforcement` (2026-08-11), and `chief/71-budget-differentiator-honesty`
re-dated the spike's N4 finding in place rather than deleting it. What survives is the
`unpriced`-never-passes rule, the `budget_units` denomination, non-text `measure()`, and the
always-completes terminal rung.

There is also a directional cost that is not about mechanism at all: giving the canonical Erlang
router a Python process on its request path reverses the ADR-0004 cutover it is in the middle of.

### 2. Supply chain — optional, floored and off, for a reason with a date on it

**LiteLLM 1.82.7 and 1.82.8 were backdoored on PyPI in March 2026.** (An incident in the
dependency, not in agora's use of it — see below: this router has never been able to resolve
either release. Recorded here from the 2026-08 prior-art sweep and `ROADMAP.md` Phase B; it is a
claim about an upstream package, so re-verify it upstream before citing it anywhere that matters.)

An unpinned dependency on a request hot path with a compromised-release history is disqualifying.
So this extra stays **optional**, **version-floored** and **off** unless `AGORA_LITELLM=1` — a
third reason for that posture, standing alongside the weight and byte-for-byte-corpus ones
above.

The consequence, made concrete rather than left as a moral — checked 2026-08-13:

| | |
|---|---|
| The constraint | `litellm = ["litellm>=1.95"]`, in [`provider-router/pyproject.toml`](../../provider-router/pyproject.toml) |
| Does it exclude the backdoored releases? | **Yes** — `1.95 > 1.82.8`, so neither is resolvable, and neither ever was. |
| Enforced, or incidental? | Enforced. `TestTheFlooredExtraExcludesTheBackdooredReleases` in `provider-router/tests/test_litellm_dispatch.py` reads the extra out of `pyproject.toml` and fails if the floor is ever dropped past 1.82.7/1.82.8. |
| Why no explicit `!=1.82.7,!=1.82.8`? | It would restate in metadata what the test already refuses to let drift, and it would churn the lockfile for a constraint that changes no resolution (verified: editing the specifier rewrites `uv.lock`'s `requires-dist` line). The floor is the pin; the test is what keeps it one. |
| What an install actually gets | `provider-router/uv.lock` resolves 1.95.0 with per-artifact `sha256` hashes, so enabling the extra installs hash-checked. |

Neither reason is an argument against *breadth*. The untried candidate for canonical-side vendor
breadth is `agentjido/req_llm`, which is native BEAM and so pays neither of these costs; `chief/69`
US-3 records it, with its facts and what adopting it would have to be judged on, in
[`prior-art.md`](../explanation/prior-art.md).

## Using it

```sh
pip install 'agora-provider-router[litellm]'
export AGORA_LITELLM=1
export ANTHROPIC_API_KEY=sk-ant-...        # or GEMINI_API_KEY / GOOGLE_API_KEY
agora-provider-router
curl localhost:8000/doctor                  # the anthropic rung now reads "ready"
```

The default models (`claude-sonnet-4-5`, `gemini-2.5-flash`) are declared in `PAID_VENDORS`
so enabling a vendor is one variable rather than three;
`AGORA_PROVIDER_<NAME>_MODEL` overrides either, and a model id ages faster than a vendor does.
`AGORA_PROVIDER_<NAME>_BASE_URL` moves a rung, and means what it means in the Erlang router: the
vendor's path is appended to it. The address is always passed to LiteLLM, set or not, so that
LiteLLM's own variables cannot move a rung. The caller's body cannot either: until 2026-12-24 it was
passed whole, and an `api_base` in it sent the operator's key to a host the caller named.

Everything else is unchanged: the same ladder order, the same `budget_units` ceiling, the same
routing report, the same AgentCard.

## What US-3 does with this

Nothing. The spike's verdict for US-3 was **NO-GO** and the reasons are unaffected by this
story — if anything they are reinforced. The adapter adds vendors *below* the transport
boundary; the behaviours the dual Erlang/Python router encodes, and that the conformance
corpus pins, are all above it and all still hand-built. See §4 of the spike report, and
[`router-hand-built-behaviours.md`](router-hand-built-behaviours.md) for the inventory US-3
landed: every kept behaviour, its module on both sides, and the assertions that hold it.
