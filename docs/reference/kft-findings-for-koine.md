# What a real engine found in KFT's two-provider split — findings for koine

> **Status:** Current · **Updated:** 2026-08-26 · **Owner:** agora

**Status:** the register of **contract** questions agora's `finetune` provider raised by running
KFT §9's division of labour for real. Each one is stated here and raised **in koine**; none is
patched in agora. koine specifies, agora implements
([ADR-0001](../decisions/adr-0001-trainer-engine-out-of-process.md)) — an implementation that
repairs a contract gap locally has forked the contract and told nobody.
**Applies to:** koine's fine-tuning profile (KFT, `../../../koine/specs/fine-tuning.md`) — §3.1,
§3.3, §4.1, §6, §8.1, §11.4 and §11.6, clause by clause below.

**Reads with:** [the refusal handoff](../explanation/refusal-handoff-lugh-to-agora.md) — the loop
these came out of; and [the engine gap](reference-dpo-engine-gap.md) — what agora's engine does not
do, which is a different list: that page is agora's debt, this page is koine's.

## What was pressure-tested

KFT §9 makes fine-tuning **multi-provider**: a specialized provider refuses what falls outside its
envelope and, in the same graded report, names where the job should go instead. The ecosystem's
specialized local trainer refuses a `text-generation` × `dpo` job with `unsupported-method` and
routes it to agora's general trainer by name.

Until agora shipped an engine, that route ended in a statement about the destination
(`engine-not-configured`), so the split had never been exercised — only described. It has now been
followed end to end, on the ladder a stock deployment serves, in
`trainer/tests/test_refusal_handoff.py::TestTheSplitSurvivesContactWithARealEngine`: the captured
refusal, the same job, a real preference optimization, a terminal §6 event and a minted §5.1 model.

**The split held.** The job one provider refuses clears the other's whole admission gate (§3.1
modality × method, §4.1 planes, the NORMATIVE §4.2 egress gate, FT-J placement, the §7 estimate) —
so the boundary between the two providers really is the engine and not the contract. Both halves
refuse in the same §8.1 vocabulary, naming the same fields. What follows is what the pass found
*around* that, in the order it bit.

---

## K-1 — a routing hint names a destination, and cannot name what the destination will need

**Observed.** The refused job carries `dataset.knowledge[]` — a KGP pack — because it was authored
against a provider that trains on the knowledge plane only. It arrives at the general trainer
**method-compatible and data-incomplete**: `dpo` optimizes over two responses to one prompt, and
KFT §4.1 carries preference pairs in `dataset.records[]`, which the job does not have. The job is
schema-valid, admissible at *both* providers, and runnable at neither as written. The repair is one
field, and the caller can only learn which field by dispatching and reading the engine's refusal.

**The clause.** §3.1's method table and §4.1's dataset planes are independent: nothing binds a
method to the plane its objective requires. §8.1's graded report can say *where to go* and has no
slot for *what that destination will additionally require*.

**Proposed fold — two shapes, and koine's call which.**

1. **§3.1 gains a normative method → required-plane binding.** Then `dpo` with no `records[]` is
   refused at **admission**, by either provider, as `invalid` (a malformed job) rather than reaching
   an engine and drawing an `out-of-envelope`. This is the stronger option: it is checkable by the
   refusing half *before* it writes a routing hint, so the specialized provider could decline to
   route a job the destination cannot run either.
2. **§8.1's report gains a requirements slot** on a refusal that routes — the destination's
   preconditions, stated by the provider handing off.

**Why not patched here.** agora could refuse the shape at admission unilaterally. That would make
agora's `/invoke` stricter than the schema koine publishes, and a job accepted by the contract and
rejected by the reference implementation is the worst possible signal to a third implementation.

## K-2 — a terminal §6 event is not a claim that anything was learned

**Observed.** Run verbatim, the handed-over job **succeeds and moves the objective by ~1e-6**:
`train_loss` 0.693146 → 0.693145 over its four steps, terminal, model minted, weights registered.
Its `lr` is `2e-4`, authored for a 3B transformer; agora's reference engine is a softmax over a few
hundred token logits, and it honours the stated value rather than rescaling it. Restate that one
number for the engine's scale and the same job over the same four steps goes 0.4788 → 0.3342.

Both are successful KFT §6 runs. Nothing in the contract distinguishes them — not the lifecycle, not
the terminal event, not the §5 artifacts. A caller that gated on "did it terminate" would ship the
first one.

**The clause.** §3.3 calls a job portable across targets, and it is — in *shape*. This pass shows
portability of shape without portability of effect, with `hyperparams.lr` as the carrier. §6's
lifecycle has no vocabulary for *ran, converged to nothing*.

**Proposed fold.** Either §3.1 states that `lr` is engine-scale-relative and offers a normalized
alternative a portable job can state instead, or §6's terminal event gains a convergence signal a
caller can gate on — a provider-asserted "the objective moved / did not move", which is cheap for
any engine to compute and is the thing a caller actually wants to know.

**Why not patched here.** Rescaling a stated `lr` silently would answer a different job than the one
asked for; inventing a convergence field would be agora adding a §6 event key koine has not
specified, which is exactly the fork ADR-0001 exists to prevent. Pinned as observed behaviour by
`test_it_trains_to_a_terminal_event_and_learns_almost_nothing`.

## K-3 — §11.6's deferred pressure pass, run: the unpinned axis became a silent provider default

**§11.6 asks this question and defers it explicitly**: `method` carries two axes in one token, and
*preference objective + low-rank adaptation* (`dpo` + LoRA) is expressible only through the presence
of a `hyperparams.lora` block. It records that the fix is an additive optional `objective` field, and
that **"the question is whether an unpinned axis should be a provider default or an admission
refusal"** — deferred to a pressure pass rather than guessed at.

**Observed — that pass has now happened, and the answer was "provider default, silently".** The
refused job carries `hyperparams.lora` (`r: 16, alpha: 32`, four target modules). agora's engine
trains full parameters — it has a few hundred — so it cannot honour the block. With the block and
without it, the run is **identical down to the minted model id**: same per-step metrics, same
`agora:model:ft-…`, same weight asset ids. A caller asked for a LoRA adapter, received a
full-parameter model, and nothing anywhere said so.

**The clause.** §3's `hyperparams` is permissive, which is right; but §6's stream and §8.1's refusal
between them have a slot for *I will not run this job* and none for *I ran it, and not that part of
it*. So an unread key is indistinguishable from an honoured one.

**Proposed fold.** §11.6's `objective` field resolves the *expression* half. The half this pass adds
is the **reporting** half: either a run declares which `hyperparams` keys it read (a §6 or §5.2
field), or a provider that cannot honour a stated key MUST refuse under §8.1. The second is
enforceable and the first is cheap; both are better than the observed default.

**Why not patched here.** Refusing a job for a permissive §3 key this provider does not read would
be agora inventing a normative rule, and it would refuse jobs every other provider accepts. Pinned
as observed behaviour by `test_the_lora_block_rides_through_and_changes_nothing_observable`.

## K-4 — §11.4, partially answered: `dpo`'s reward is the pairs, not the `eval[]` scenario

**§11.4 asks** how tightly `method: dpo` binds to a KCS scenario as its reward (§6.1).

**Observed.** The refused job carries `eval: ["kcs:scenario:vespace-rule-gen"]`. The engine's reward
signal came entirely from the preference pairs in `dataset.records[]` — DPO's implicit reward is
defined over the pairs, and the scenario played no part in training. It went unread (agora's own gap
7: `eval[]` rides the job and nothing reads it).

**What that answers, and what it does not.** For **DPO specifically the coupling is not there to
make**: the objective is a closed form over pairs, so a KCS scenario can only ever be a *post-hoc
gate*, never the reward. The open question survives for the methods where it actually bites —
reward-model training and online RL — which suggests §11.4 should be re-scoped to those rather than
to `dpo`. A caller today cannot tell from the contract whether a provider treated `eval[]` as reward
or as gate, which is the same reporting gap as K-3.

**Why not patched here.** Re-scoping an open question is koine's editorial call, and the evidence is
one engine's.

## K-5 — DPO's β has no home in §3.1

`hyperparams` is permissive, so agora's engine owns `hyperparams.dpo.beta`; a second provider will
pick a second key and two conformant DPO jobs will be mutually unreadable. Directly related to
§11.6 (K-3): both are the consequence of the preference objective having no first-class parameters.

## K-6 — §4.1 names "preference pairs" and fixes no row shape

§4.1 puts preference pairs in `dataset.records[]` exhaust and stops there. agora's engine reads
`{prompt, chosen, rejected}`; nothing in the contract makes that interoperable, so a record file
produced for one provider is a guess at another's reader. §4.1 already fixes the `dataset-jsonl-header`
shape, so there is precedent for fixing the row shape beside it — likely per `datasetKind`.

---

## How this register is kept honest

- Every finding above states behaviour agora **actually observed**, and K-2, K-3 and K-4 are pinned
  by named tests, so a finding cannot go on describing an implementation that moved.
- Nothing here is a change agora made. Where a finding names a repair agora *could* have made
  locally, the entry says why it did not.
- When koine folds one, the entry says so and points at the clause — a resolved finding stays on the
  page with its resolution, the way koine's own §11 keeps resolved questions in place.
