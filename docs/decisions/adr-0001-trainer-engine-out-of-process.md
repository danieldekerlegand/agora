# agora ADR-0001: The trainer dispatches a real engine, out of process — and refuses until one is configured

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** agora

- **Status:** accepted; the question is closed until one of the stated reversal conditions holds
- **Date:** 2026-08-18
- **Scope:** what `trainer/`'s KFT §9 engine ladder actually runs; whether `agora-trainer` takes a
  training-framework dependency; and what the provider does when it has no engine
- **Supersedes:** nothing. **Superseded by:** nothing.
- **Tasklist:** `agora:74-trainer-engine-or-honest-refusal` US-1

## Decision

**Option (a): agora adopts a real engine — and never runs it in its own process.**

LLaMA-Factory (Apache-2.0, `text-generation` + the VLM modalities) and diffusers / ai-toolkit
(the media plane) are adopted as the engines behind the ladder's existing `run_source` seam
(`trainer/src/agora_trainer/llama_factory.py`, `…/diffusers.py`), launched as a **separate
process/job on the compute `placement.py` already selects**, streaming its per-step trainer logs
back as `StepRecord`s. Three rules bind that:

1. **No training framework is imported by `agora_trainer`.** `run_source` *is* the boundary. The
   package's dependency set stays `fastapi, uvicorn, pydantic, httpx, jsonschema, referencing`; an
   optional extra may package the *launcher*, never a path that pulls a trainer into the
   interpreter serving `/invoke`.
2. **With no engine configured, the provider refuses** — a graded refusal in the KFT vocabulary,
   with the KCB manifest carrying that state so the limitation is discoverable before a caller
   dispatches. It never replays a recorded run in answer to a served `invoke`.
3. **The recorded runs are test data, not a runtime path.** `recorded_text_run()` /
   `recorded_image_run()` remain as fixtures a test or a deployment *explicitly injects*; they stop
   being what `launch()` falls back to.

This is the shape the provider-router already has: it hosts no model, it dials a backend. The
trainer admits, gates, meters, places, streams and registers; the engine runs elsewhere.

## Context

Verified in this tree on 2026-08-18:

- `trainer/src/` contains **zero** imports of `torch`, `transformers`, `trl`, `peft`, `accelerate`
  — or of `subprocess`. Its complete third-party set is the six packages listed above.
- `llama_factory.py:145` and `diffusers.py:107` both fall back to a JSON fixture
  (`src/agora_trainer/fixtures/*.json`) when no `run_source` is injected — which, on a served
  request, is always. The docstring's "shells out to LLaMA-Factory" path **does not exist in code**.
- [`ROADMAP.md`](../../ROADMAP.md) lists KFT as "`trainer/` **general** provider implemented &
  gated", and [`README.md`](../../README.md) as "GPU fine-tuning jobs".
- `rosetta/strategy/DECISIONS.md` **D9** ("TRL/PEFT as the permanent kernel", approved) makes this
  repo the documented destination for jobs another provider refuses: `lugh.kft.GENERAL_TRAINER` is
  the literal string *"agora (the general `finetune` trainer, KFT §9)"*, named in every rejection
  report so a caller knows where to route instead.

So the refusal-routing contract of a graded refusal grammar — the thing that repo is praised for —
currently terminates at a fixture replayer. **Either answer below is acceptable; that state is not.**

What the trainer *does* have is everything KFT asks of a provider except the compute: admission
(§3.1/FT-F), the NORMATIVE §4.2 egress gate (FT-B), FT-J placement, the §7 per-job spend estimate
(FT-E), §6 telemetry with a journal and `subscribe`, the §5.3 export matrix with §5.4 egress/license
inheritance, §8 registration, the FT-K multi-provider selection, and the by-reference dataset
bridge. All of it gated by `make check-trainer`.

## The two answers

### (b) agora does not train — rejected

Re-scoping the trainer to "a KFT admission and governance surface" and retiring the general-provider
role was seriously considered. It is rejected on two grounds.

**It breaks D9 with nothing to replace it.** lugh routes to the general trainer in exactly two
classes of refusal, both by design and both structural: a `modality × method` outside its envelope
(`unsupported-modality` / `unsupported-method` — `dpo`, and the media plane), and anything needing
non-local placement (`unsupported-compute-class`: lugh owns **no** cross-boundary compute, which is
precisely its complement to a cloud-capable general trainer). Under (b) those two codes name a
destination that does not exist, and the graded grammar's routing hint degrades into "we cannot, and
nor can anyone" — a change that would have to be authored in that repo, which this tasklist does not
own. The ecosystem's division of labour is deliberate in both directions: that repo's own
`docs/decisions/adr-0002-llama-factory-training-backend.md` *declines* LLaMA-Factory on **fit** —
"breadth is the thing lugh's envelope is deliberately narrow about" — and that decline only holds
while breadth has somewhere to go.

**It would retire the wrong layer.** The compute is the commodity here; the admission, egress and
lineage layer above it is not. Deleting the role to avoid a dependency that this decision does not
incur trades the differentiator for the commodity.

### (a) adopt a real engine — accepted, with the cost stated

The cost is real and is not conjured away by the out-of-process rule:

- **torch is the heaviest dependency in the ecosystem** — multi-gigabyte wheels and an accelerator
  matrix — and agora's gate is a CPU-only laptop/CI run. A GPU CI story does not exist today and
  this decision does not fund one. That is presumably why the fixture design exists at all, and the
  fixture design was *honest in its own docstring*; what failed is that nothing above it said so.
- **Out of process relocates the cost, it does not remove it.** Someone must build and maintain the
  training image and the launcher that hands placed compute a config derived from the job's
  `hyperparams` and streams its logs back. **Until that lands, agora trains nothing** — and now says
  so, in the KFT vocabulary, at the two places a caller looks: the manifest and the refusal.
- **What it buys** is that the commons stays installable and gateable anywhere, and the process that
  admits jobs and serves the §6/§5.3/§8 surfaces does not inherit a GPU runtime's failure modes. A
  long training job crashing its own container must not take the provider's telemetry surface with
  it.

## Consequences

- **US-2 (this tasklist):** `POST /invoke` returns a graded KFT refusal when no engine is
  configured; the KCB manifest advertises the state rather than an unconditional `finetune`
  promise; README and ROADMAP stop calling the general provider implemented and say what would
  change it; a test pins *refusal, not fixture* — a plausible-looking completed run is the worst
  available failure shape, because a caller cannot tell it from success.
- **US-3 (this tasklist):** D9's entry in `rosetta/strategy/DECISIONS.md` is updated to describe
  what this destination actually does, so the register stops asserting a routing target that
  behaves differently than described. Nothing in the other repo is edited from here.
- **The wire is unaffected.** This decision changes what happens behind `launch()`, not what
  crosses the wire: the frozen conformance corpus
  ([`schemas/src/conformance/fixtures/finetune-job.json`](../../schemas/src/conformance/fixtures/finetune-job.json))
  and every §3/§4/§5/§6/§8 surface are engine-independent, as are the cross-language spec pins.
- **The ladder's shape is unaffected.** `select_adapter` still resolves `modality × method`
  (KFT §9); "no rung serves this pair" and "this rung has no engine" stay distinct outcomes, as
  "compatible but unwired" already is.

### Reversal / completion conditions

1. **Completion:** a funded GPU deployment and a maintained training image — then the launcher lands
   behind `run_source`, and a configured deployment stops refusing. The refusal is the *unconfigured*
   state, not a permanent verdict.

   > **Partially met, 2026-09-03 (`agora:81`, `agora:85`).** This condition conflated two scales.
   > The launcher landed behind `run_source` *without* a GPU or an image: `agora-reference-dpo`
   > (standard library only, a separate process) runs `text-generation` × `dpo` inside a stated
   > bound, `agora_trainer.scale.SMALL_JOB`, and a stock deployment stops refusing for jobs inside
   > it. What still needs the funded deployment is the **large-scale** tier — the LLaMA-Factory and
   > diffusers rungs, and FT-J placement acted on. So the remaining half of this condition is
   > scoped to that tier, and the refusal it governs narrowed rather than disappeared: a wired rung
   > refuses an oversized job `out-of-scale`, not `engine-not-configured`. See
   > [`docs/reference/reference-dpo-engine-gap.md`](../reference/reference-dpo-engine-gap.md) and
   > ROADMAP Phase A.
2. **Reversal:** if the ecosystem hands the general-trainer role to another provider, this record is
   **superseded by a new ADR**, not edited — and the superseding record must name what happens to
   D9's routing target.

## Alternatives rejected

| Alternative | Why not |
|---|---|
| Import LLaMA-Factory or Axolotl **in process** (`agora-trainer[llama-factory]` as the primary path) | Puts torch in the interpreter that serves `/invoke`, `/subscribe` and `/exports`, and makes the commons' default install and gate depend on an accelerator matrix agora does not have. |
| Keep fixture replay as the default | The status quo. A recorded run reads as a completed training run; a caller cannot distinguish it from success, and one already documented it as a destination. |
| Retire the general-trainer role (b) | Breaks D9 with no replacement, and retires the layer that is actually built. See above. |
| A third engine (Unsloth, TRL directly) | No decision needed here: the engine is producer-internal (KFT §9) and selected behind the same seam. LLaMA-Factory and diffusers are named as the adopted defaults, not as an exclusive list. |
