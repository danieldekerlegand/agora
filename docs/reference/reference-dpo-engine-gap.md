# What the reference engine does not do — the gap to a general trainer

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** agora

**Status:** the standing answer to *"agora advertises a **general** `finetune` trainer — how much
of one is actually there?"*, so a caller can **check rather than assume**.
**Applies to:** `trainer/` — the KFT §9 engine ladder and the one engine agora ships behind it
(`agora_trainer.reference_dpo`, driven by `agora_trainer.launcher`).

**Reads with:** [agora ADR-0001](../decisions/adr-0001-trainer-engine-out-of-process.md) — why the
engine is a separate process behind `run_source` and why an unwired rung refuses; and
[the refusal handoff](../explanation/refusal-handoff-lugh-to-agora.md) — the two-provider split
this engine exists to make real.

Before this engine, every job that reached the ladder was answered `engine-not-configured`: the
provider surface shipped, the routes resolved, the schemas validated, and nothing trained. That
is closed for exactly **one** `modality × method` pair. This page is the other half of closing it
— *"general trainer"* should stop being a claim the fabric makes and nothing backs, and the way to
stop it is to write down what is missing rather than to stop saying it.

---

## 1. What runs today

| | |
|---|---|
| **Pair** | `text-generation` × `dpo` — the KFT §3.1 table's one **preference** objective |
| **Engine** | `agora-reference-dpo`, a real DPO optimization (Rafailov et al. 2023) over a unigram log-linear policy, standard library only |
| **Where** | a separate process (`python -m agora_trainer.reference_dpo`), reached through the ladder's one seam, `engine.RunSource` |
| **Data** | `dataset.records[]` preference rows, pulled by reference through the rung's `fetch:asset` seam (KFT §4.1, FT-M) |
| **Out** | a real `.safetensors` file, a §6 telemetry stream, a §5.1 model entity + §5.3 export matrix + §5.4 inheritance |
| **Bound** | local tier only; ≤ 100 gradient steps, ≤ 256 preference rows, ≤ 2048 tokens per response, ≤ 65 536 trained parameters (`agora_trainer.scale.SMALL_JOB`) |

The bound row is not decoration. The engine evaluates the objective over the full batch every
step and its gradient touches the whole parameter vector once per row, so the work is
`steps × rows × parameters` of interpreted arithmetic: at the corner of that bound it is minutes of
one CPU, which is a *job*. A job bigger than it belongs to the large-scale tier — the same
`run_source` seam with a funded GPU deployment behind it (gaps 1, 2 and 5 below) — and the bound is
what makes "this deployment runs the small end" a checkable claim rather than an adjective.

Why that pair and not an easier one: it is the pair the ecosystem's **specialized** local trainer
structurally refuses — it answers a `dpo` job `unsupported-method` and routes it here by name (KFT
§9, FT-K). An engine covering what that provider already covers would have closed nothing.

## 2. What a full general trainer would additionally do

Each row is a **known** gap, not a discovered one: the capability surface declares it (§3 below)
and `invoke` refuses it in a code that says which of these it is.

| # | Gap | Where it bites | What closing it needs |
|---|---|---|---|
| 1 | **The supervised methods.** `sft` / `lora` / `qlora` / `full` on `text-generation` | the four other rows of the §3.1 table for the modality agora trains | a real training framework behind the LLaMA-Factory rung's `run_source` — a training image and a launcher that places it (ADR-0001), not code in this repo |
| 2 | **Every other modality.** `image-text-to-text`, `video-text-to-text`, `text-to-image`, `text-to-video` | four of the five §3.1 modalities the manifest advertises ports for | the diffusers rung's `run_source`, plus the KMI `fetch:asset` path for media training sets |
| 3 | **It is not a transformer, and it does not read `base_model`.** The policy is one logit per vocabulary token | the minted model entity names a `base_model` whose weights were never loaded — the run is a real optimization of a *different, tiny* policy | a real engine (gap 1); nothing about the contract |
| 4 | **`hyperparams.lr` is on this engine's parameter scale.** A job authored for a 3B transformer (`2e-4`) trains here and barely moves | a portable job (KFT §3.3) is portable in shape but not in effect | either an engine at that scale, or a contract clause — see [§4](#4-what-this-hands-back-to-koine) |
| 5 | **No placement.** The launcher runs the engine on the host that admitted the job | KFT §4.2 / FT-J compute placement is *decided* (`agora_trainer.placement`) and then not acted on | a cloud launcher: image, credentials, the placed accelerator |
| 6 | **No resume, retry or cancel.** A run is one process, start to finish, and it publishes no mid-run checkpoint | KFT §3.4's continuation leg (added at KFT 0.6.0) has nothing here to continue *from*, so a job carrying `resume` is refused `resumption-unsupported` rather than run cold — see §3 | checkpoint publication on the §6 stream, a resume path through the same `run_source` seam, and then the clauses that read it: §5.2's `continues` edge, §6's curve-join at `at_step`, §7's chain-cumulative netting |
| 7 | **No eval.** `eval[]` rides the job and nothing reads it | a caller cannot gate on the KCS scenarios it named | an eval harness after the terminal event |
| 8 | **`spent_units` is `None`.** The §7 estimate is enforced at admission; nothing meters the run | FT-E's ceiling is checked against a projection, never reconciled | metering in the launcher, reported on the terminal event |

**Gaps 1, 2 and 5 are deliberately not agora's code.** ADR-0001 puts the training runtime out of
process precisely so that adopting LLaMA-Factory or diffusers is a *deployment* decision — a
launcher and an image — rather than a dependency this commons takes on behalf of everyone who
imports it. What agora owes is the seam, the admission gate, the telemetry and the §5 artifacts,
and those are complete for any engine wired into them.

## 3. How the gap is discoverable without reading this page

The manifest declares the envelope **per method** (`manifest.availability`, KCB §2/KFT §2). Each
`finetune` capability carries an `envelope[]`: one row per §3.1 method saying whether a job of that
shape `runs`, which `engine` would run it, and otherwise the §8.1 grade (`out-of-envelope`) and the
problem `reason` `invoke` refuses it with. A stock deployment publishes, for `text-generation`:

```json
{ "state": "partial",
  "envelope": [
    { "method": "sft",   "runs": false, "engine": "llama-factory", "code": "out-of-envelope", "reason": "engine-not-configured" },
    { "method": "full",  "runs": false, "code": "out-of-envelope", "reason": "unsupported-method" },
    { "method": "dpo",   "runs": true,  "engine": "agora-reference-dpo", "resumes": false,
      "scale": { "max_parameters": 65536, "max_steps": 100, "max_rows": 256,
                 "max_seq_len": 2048, "tiers": ["local"] } }
  ] }
```

`scale` rides the rows that **do** run, and it is what keeps `runs: true` from being an
over-promise: the wired engine is a small one (§1's Bound row), so a row saying only that `dpo`
runs here advertises a `dpo` trainer at whatever size the caller has in mind. The figures are the
ones `invoke` measures a job against, so a caller can size its own job against them without
dispatching it — and a job past them is refused `out-of-scale`, quoting the same numbers back.
A row that refuses carries no `scale`, because the size a refused method would have taken is not a
fact about this deployment.

`resumes` rides those same rows, and it is the same declaration made about a different
axis: KFT §3.4 (0.6.0) makes `resume` a *gating* input, so a provider that cannot continue a leg
must refuse the job rather than drop the field and train from step zero — that would answer a
continuation request with a different training, under a §5.2 lineage claiming a chain it never
walked. `false` here says so before a caller dispatches, and `invoke` repeats it (gap 6).

The refusal codes are each a different repair, and keeping them distinct is the point. The pair to
read together is `engine-not-configured` and `out-of-scale`: before an engine was wired the first
was the whole truth at every size, and the risk in binding one is that it silently becomes *no*
refusal at all. It did not — it **narrowed**. An unwired deployment still answers
`engine-not-configured`, a wired one answers `out-of-scale` for a job past its bound, and the same
job is refused either way. Both are graded `out-of-envelope`, which KFT §8.1 defines to include
scale, so both stay re-routable:

| `reason` | What it says | What repairs it |
|---|---|---|
| `engine-not-configured` | a rung serves this pair and has nothing wired behind it | wire a `run_source` (gaps 1, 2) |
| `out-of-scale` | an engine **is** wired for this pair and the job is bigger than the size it runs (§1's Bound row) | shrink the job on the axis the report names, or take it to a deployment whose published `scale` covers it |
| `unsupported-method` | this ladder trains the modality, but not this way | repair `method`, or take the job to another provider |
| `unsupported-modality` | no rung here trains this at all | take the job elsewhere |
| `preference-pairs-unavailable` | the engine is wired and the *job's data* resolved to no complete pairs | fix `dataset.records[]` — this one is about the job, not the provider |
| `resumption-unsupported` | the pair runs, but this is a §3.4 continuation leg and no rung here resumes | drop `resume` for a cold run, or take the leg to a provider whose envelope says `resumes` |

Two more sit one gate earlier, graded `invalid` rather than `out-of-envelope` — §3.4's slot rules
hold at *every* provider, so re-routing such a job would send it somewhere it also cannot run:
`resume-out-of-slot` (a checkpoint ref smuggled through `hyperparams`, which no normative clause
reads, and which would therefore reach the engine without §4.2 egress or §4.3 licensing ever
seeing it) and `checkpoint-as-corpus` (a checkpoint also listed in `dataset.{knowledge,media,
records}[]` — it gates the run without being priced as samples, and the two are different things).

The rows are computed from the same §9 ladder that answers `invoke`, so the manifest cannot promise
what admission would decline; `trainer/tests/test_envelope.py` asserts the pairing rather than each
side separately.

## 4. What this hands back to koine

The gaps above are **agora's** debt — an engine's worth of work this repo owes. Running the engine
also surfaced questions about the **contract**, which are a different list and not agora's to
answer: they are recorded, with the observations that produced them and a proposed fold for each, in
[findings for koine](kft-findings-for-koine.md), and raised **in koine**. agora implements, it does
not re-specify (ADR-0001).

Three of them come from this page:

- **K-5** — DPO's β has no home in §3.1.
- **K-2** — `hyperparams.lr` is engine-scale-dependent (gap 4 above). No longer a prediction: the
  two-provider round trip ran a handed-over job verbatim, it moved the objective by ~1e-6, and it
  terminated successfully anyway — §6 has no vocabulary for *ran, converged to nothing*.
- **K-6** — §4.1 names "preference pairs" and fixes no row shape.
