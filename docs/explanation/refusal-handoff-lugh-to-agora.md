# Following a refused fine-tuning job across the boundary

> **Status:** Current · **Updated:** 2026-08-26 · **Owner:** agora

KFT §9 makes fine-tuning a **multi-provider** program: a specialized provider refuses what falls
outside its envelope and, in the same graded report, names where the job should go instead. The
ecosystem register's **D9** makes agora's general trainer that destination.

A routing hint is a claim about somebody else's behaviour, and nobody had ever checked this one.
That is how [agora ADR-0001](../decisions/adr-0001-trainer-engine-out-of-process.md)'s defect
survived: agora's `finetune` provider answered `invoke` by replaying a recorded run, while a second
repo went on documenting it as somewhere to send real work. This page records the loop, now that it
has actually been followed.

## The three refusals that point here

lugh is the local-only, text-generation specialist. Three of its refusal codes name the general
trainer, and each marks a *structural* edge of its envelope rather than a gap someone will close:

| lugh's code | Why it routes out | What agora does with it |
|---|---|---|
| `unsupported-dataset-plane` | the media plane — lugh trains on the knowledge plane only (KGP packs) | admitted; **trains** once an engine is wired |
| `unsupported-method` | `dpo` — a valid KFT §3.1 method its SLM pipeline does not implement | admitted; the shipped ladder **runs** it, round trip closed — see below |
| `unsupported-compute-class` | a placement off the machine holding the data; lugh owns no cross-boundary compute | admitted; **trains** once an engine is wired |

## What the loop actually shows

**The handoff is coherent.** All three jobs clear agora's own admission — the §3.1 modality × method
gate, the §4.1 dataset plane, the NORMATIVE §4.2 egress gate, FT-J placement and the §7 estimate.
None draws a 422. So the boundary between the two providers is the *engine*, not the contract: what
lugh hands over is a job this provider can read.

**The outcome is actionable either way.** On a deployment with no engine configured, each job draws
a KFT §8.1 graded refusal (`out-of-envelope`, problem `engine-not-configured`, empty `route_to`),
never a recorded run dressed as a result. With an engine wired, the modality and compute-class
handoffs train through to a terminal §6 event with a minted model id and its weight assets.

**The `dpo` handoff is closed, and the loop has been run all the way round.** It was the sharpest
open edge of D9: `dpo` was on this provider's advertised §3.1 surface and no rung of the §9 ladder
implemented it, so the job reached a fully wired ladder and was still refused. agora now ships an
engine for exactly that pair (`agora_trainer.preference` + `agora_trainer.reference_dpo`, behind
`run_source`), the served ladder wires it, and the job carrying lugh's refusal **trains here** — a
real preference optimization in a separate process, a §6 stream, a terminal event, a minted §5.1
model. What that engine does **not** cover is written down in
[the engine gap](../reference/reference-dpo-engine-gap.md) rather than left to be discovered.

**It cost exactly one field, and the field is the interesting part.** The job lugh refuses names a
KGP pack, because it was authored for the provider that trains on the knowledge plane; `dpo`
optimizes over pairs, which KFT §4.1 carries in `dataset.records[]`. So the job arrives here
method-compatible and data-incomplete, and a stock deployment answers it
`preference-pairs-unavailable` at `/dataset/records` — a statement about the job's data rather than
about the provider being hollow, and repairable by naming a record-file asset the deployment can
reach. Nothing else lugh sent has to change.

That is a **contract** observation, not a bug: §3.1's method table and §4.1's dataset planes are
independent, so a job can be schema-valid, admissible at both providers, and runnable at neither as
written — and a §8.1 routing hint has no way to say what the destination will additionally need.
It, and everything else the round trip turned up (a successful run that learned nothing; a
`hyperparams.lora` block that rode through and changed nothing observable), is reported to koine in
[findings for koine](../reference/kft-findings-for-koine.md) rather than repaired here.

**What is still refused is refused legibly, per method.** `full` is in the position `dpo` used to
be: on the advertised surface, on no rung of the ladder. A job for it draws `unsupported-method` —
the same code, naming the same field, that lugh refused the `dpo` job with, which is the symmetry
KFT §8.1 asks of both halves of a two-provider split. And it is not news at dispatch time: each
capability publishes its envelope **per method**, so a caller reads which methods run, and the
problem code each refused one is answered with, before sending anything.

## How it is kept honest

- `trainer/tests/capture_lugh_refusals.py` runs lugh's own `admit()` over jobs derived from lugh's
  own canonical job fixture and records each `JobRejected.report` verbatim into
  `trainer/tests/data/lugh-refusal-handoff.json`. lugh stays a **sibling checkout**, never a
  dependency — agora imports nothing from it (ADR-0001).
- `trainer/tests/test_refusal_handoff.py` replays every captured job into the real app. lugh's half
  is recorded; **agora's half is computed live**, because a fixture standing in for a run is the
  defect this whole tasklist closed. Its last class,
  `TestTheSplitSurvivesContactWithARealEngine`, is the round trip: the captured refusal, the same
  job repaired by its one missing field, and the run it produces on the shipped ladder.
- **No lugh checkout is needed to prove any of it.** agora must not gain a dependency on a sibling
  repo to demonstrate its own provider, so the round trip asserts the negative directly: nothing
  under `src/agora_trainer/` names the other provider — no import, no branch, not even a string —
  and no module of it is loaded in the interpreter that runs the loop.
- The same test re-runs the capture against a live lugh sibling and diffs the bytes, so the corpus
  cannot go on describing a refusal grammar that moved. Where no sibling is reachable (CI, a
  standalone clone) it skips loudly rather than passing green.
