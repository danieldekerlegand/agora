# Following a refused fine-tuning job across the boundary

> **Status:** Current · **Updated:** 2026-08-18 · **Owner:** agora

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
| `unsupported-method` | `dpo` — a valid KFT §3.1 method its SLM pipeline does not implement | admitted; **refused `no-engine`** — see below |
| `unsupported-compute-class` | a placement off the machine holding the data; lugh owns no cross-boundary compute | admitted; **trains** once an engine is wired |

## What the loop actually shows

**The handoff is coherent.** All three jobs clear agora's own admission — the §3.1 modality × method
gate, the §4.1 dataset plane, the NORMATIVE §4.2 egress gate, FT-J placement and the §7 estimate.
None draws a 422. So the boundary between the two providers is the *engine*, not the contract: what
lugh hands over is a job this provider can read.

**The outcome is actionable either way.** With no engine configured — the shipped default, per
ADR-0001 — each job draws a KFT §8.1 graded refusal (`out-of-envelope`, problem
`engine-not-configured`, empty `route_to`), never a recorded run dressed as a result. With an engine
wired, the modality and compute-class handoffs train through to a terminal §6 event with a minted
model id and its weight assets.

**One handoff no wiring repairs.** `dpo` is on this provider's advertised §3.1 surface
(`modality.MODALITIES`) but no rung of the §9 ladder implements it — `llama_factory.SERVES` says so
in as many words, and `full` is in the same position. A `dpo` job reaches a fully wired ladder and is
still refused, with `no-engine` rather than `engine-not-configured`. The two codes staying distinct
is the whole reason both exist: one says *wire an engine*, the other says *this provider does not run
this*. It is recorded here rather than repaired because ladder coverage is engine work, and because a
caller acting on `no-engine` is not being misled — but it is the sharpest open edge of D9, and the
place to start if the register wants the third code honoured too.

## How it is kept honest

- `trainer/tests/capture_lugh_refusals.py` runs lugh's own `admit()` over jobs derived from lugh's
  own canonical job fixture and records each `JobRejected.report` verbatim into
  `trainer/tests/data/lugh-refusal-handoff.json`. lugh stays a **sibling checkout**, never a
  dependency — agora imports nothing from it (ADR-0001).
- `trainer/tests/test_refusal_handoff.py` replays every captured job into the real app. lugh's half
  is recorded; **agora's half is computed live**, because a fixture standing in for a run is the
  defect this whole tasklist closed.
- The same test re-runs the capture against a live lugh sibling and diffs the bytes, so the corpus
  cannot go on describing a refusal grammar that moved. Where no sibling is reachable (CI, a
  standalone clone) it skips loudly rather than passing green.
