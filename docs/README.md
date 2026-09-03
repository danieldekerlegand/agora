# agora documentation

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** agora

**agora** is the runtime commons implementing koine's contracts — the provider-router (LLM gateway, which dials for itself and fronts no gateway), the KCB discovery registry, the KINP resolver, the conformance console, and a Rust data-translation engine. The Erlang router is canonical; the Python one remains as its executable spec.

The map. Structured per the ecosystem
[documentation standard](../../rosetta/docs/reference/documentation-standard.md) —
**a document not linked here does not exist**.

## Tutorials

*learning-oriented — a first success, start to finish*

- [Quickstart: install to first call](tutorials/quickstart.md)

## Guides

*task-oriented — how to do one thing*

- [Walkthrough: wiring a project into agora](guides/walkthrough-wiring-a-project.md)

## Reference

*information-oriented — what it is*

- [The local backend posture — bind, auth, and the default that is never inherited](reference/local-backend-posture.md)
- [Which modalities dial, and where — the live matrix](reference/live-modalities.md)
- [What the reference engine does not do — the gap to a general trainer](reference/reference-dpo-engine-gap.md)
- [What a real engine found in KFT's two-provider split — findings for koine](reference/kft-findings-for-koine.md)
- [What agora ships that koine does not specify — the sorted register](reference/uncontracted-surfaces.md)
- [`record.id` vs `csid` — every site that reads a pack record's identifier](reference/pack-record-identifier-sweep.md)
- [The emitted-exchange record — a draft ADR proposed to koine](reference/koine-adr-kcs-emitted-telemetry.md)
  - [`koine-tasklist-kcs-emitted-telemetry.json`](reference/koine-tasklist-kcs-emitted-telemetry.json) — the draft's other half: the tasklist koine would run to ratify it
- [The dead-code inventory — every candidate, and the search that found it](reference/dead-code-inventory.md)
- [What the sweep could not decide — the undecidable list, and the limits of the method](reference/dead-code-undecidable.md)

## Explanation

*understanding-oriented — why it is this way*

- [How agora relates to existing tools](explanation/prior-art.md)
- [Spike — does LiteLLM cover the leaf gateway's needs?](explanation/spike-litellm-leaf.md)
  - Evidence, kept runnable: [`spikes/litellm-leaf/spike_litellm.py`](reference/spikes/litellm-leaf/spike_litellm.py) and [`spikes/litellm-leaf/run.sh`](reference/spikes/litellm-leaf/run.sh)
- [Following a refused fine-tuning job across the boundary](explanation/refusal-handoff-lugh-to-agora.md)
- [The canonical router's transport — the LiteLLM-fronting question, closed](explanation/canonical-router-transport-decision.md)

## Decisions

*ADRs — numbered locally, immutable, superseded rather than edited*

- [agora ADR-0001 — the trainer dispatches a real engine, out of process, and refuses until one is configured](decisions/adr-0001-trainer-engine-out-of-process.md)

## Archive

***not current** — kept for the reasoning*

- [The LiteLLM dispatch adapter — what agora delegated, and what it kept](archive/litellm-dispatch-adapter.md)
- [Which provider-router behaviours must remain hand-built](archive/router-hand-built-behaviours.md)

## This tree against the standard

Checked 2026-09-03 (agora:901 US-1), because "conforms" is a claim and the reader should be able
to see what it rests on.

**Directories.** Six of the standard's seven are present — `tutorials/`, `guides/`, `reference/`,
`explanation/`, `decisions/`, `archive/`. There is no `runbooks/`: agora has no operational
procedure of its own yet, and the set is a ceiling rather than a quota. **No directory outside the
seven exists here**, so this tree declares no structural exceptions. `reference/spikes/` is a
subdirectory *of* `reference/`, not an eighth category — it holds a spike's runnable evidence,
linked above.

**Links.** `node scripts/check-doc-links.mjs` reports **0 dead references** as of 2026-09-03,
down from 2 distinct targets. One was a genuine miss — `archive/litellm-dispatch-adapter.md`
cited `prior-art.md` twice and the restructure repointed only the second. The other two were
never agora's: `docs/data-model.md` and `docs/canonical-schema.md` are **pinakes** paths, quoted
inside the Datalog projection's byte-exact `culture-scrape` header, where rewriting them would
break the reference match the engine exists to reproduce. Those citers are listed — with the
reasoning — in [`docs/.linkignore`](.linkignore), so the exemption is readable rather than
silent.

**Root files, and the one exception.** `README.md`, `CLAUDE.md`, `ROADMAP.md` and `LICENSE` are
Tier 1. Two files at the root are not:

- **`DESIGN.md` — a declared exception, deliberately kept.** It is the architecture and the *why*,
  and it is cited **by name** from `README.md`, `ROADMAP.md`, two live `docs/` documents, and three
  *completed* tasklists (`55-kcs-observability-rewrite`, `56-kmi-media-map-complete-predicate`,
  `73-canonical-router-live-transport`) — one of which cites it as a literal `sed -n '195,205p'
  DESIGN.md` command. Completed tasklists are history and are not repointed, so moving this file
  would convert live citations into stale ones inside records that may not be edited to follow.
  The exception is the cheaper honesty. Revisit if those citations ever stop mattering.
- **`progress.txt`** — the Chief harness's append-only run log, not documentation. It is machine
  state that happens to be readable, and it is out of the standard's scope.

**No `CHANGELOG.md`.** The standard requires one *where it ships*. agora has a publishable
surface — `@agora/sdk` and its one dependency `@agora/schemas`, staged by
`scripts/stage-publish.mjs` — but nothing has shipped from it: the repo carries **0 tags**, and
`clients/sdk` still reads `0.1.0`. A changelog for releases that have not happened would be
fiction. It lands with the first one.
