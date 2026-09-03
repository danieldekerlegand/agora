# agora documentation

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** agora

**agora** is the runtime commons implementing koine's contracts — the provider-router (LLM gateway, which dials for itself and fronts no gateway), the KCB discovery registry, the KINP resolver, the conformance console, and a Rust data-translation engine. The Erlang router is canonical; the Python one remains as its executable spec.

The map. Structured per the ecosystem documentation standard, held in the operator's private
`rosetta` repository at `docs/reference/documentation-standard.md` — named rather than linked,
because a relative path out of this repository resolves for nobody reading it here.
**A document not linked here does not exist.**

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

## Corrections of record — 2026-09-03

`901-docs-tell-the-truth` US-2 read the tree against the docs. What it changed, and what was
wrong, so a reader can tell a fix from a rewrite. Substantive corrections are also stamped *in
place*, at the claim, in the portfolio's dated `> **Correction (date) — …**` style; this is the
index of them.

| What was wrong | Where | What it is now |
| --- | --- | --- |
| **Six documents told a reader to install a package that does not exist.** `pip install agora-provider-router`, `pip install agora-trainer` and `npm install @agora/sdk` were the lead command in each. Verified 2026-09-03: PyPI and npm answer **404** for all three names, the repository carries **0 tags** | `README.md`, `docs/guides/walkthrough-wiring-a-project.md`, `provider-router/README.md`, `trainer/README.md`, `clients/sdk/README.md` | working checkout commands (`uv run --project …`, `make build-sdk` + `npm pack`), with `docs/tutorials/quickstart.md` as the **one home** for install status and every other site pointing at it |
| `DESIGN.md` called the KCS emitted-telemetry contract **"ratified"**. `make check-gated-ships` reports on every run that koine's `conformance-scenario.md` contains none of its terms. `chief/82` fixed exactly this sentence in `console/README.md` and `studio/README.md` and recorded that it had done so *"wherever agora documents it"* — this was the line it missed | `DESIGN.md` | corrected at the claim, pointed at the draft ADR and at `reference/uncontracted-surfaces.md` §1.1 |
| **Studio was described as "planned"** — while `README.md`'s own Layout table twelve lines above listed `studio/` as a gated area. `studio/README.md` went further: a section headed *"What lands here next"* named the message viewer and the analytics dashboards as future work, and its module table omitted all four of their files | `README.md`, `studio/README.md` | Studio is described as built, with a Components row of its own; the four modules are in the table; the section keeps the part that was still true (the telemetry shape is un-ratified) |
| **"koine's seven pressure tests"**, in three places in one file, plus a two-row table and a *"the two scenarios that ship"* sentence elsewhere. `coverage.test.ts` count-gates **12** encodings and `timing.ts`'s own comment already said twelve; fourteen scenarios ship | `console/README.md` ×3, `DESIGN.md`, `docs/guides/walkthrough-wiring-a-project.md` | corrected to twelve / fourteen; `console/README.md` is the **one home** for the enumeration and the other two point at it rather than keeping a third copy |
| `DESIGN.md` called `media_map_complete` *"the koine follow-up"*. `chief/56` built it; it is in `ASSERTION_PLANES`. What is still owed is the vocabulary reconciliation (koine's DR-10) | `DESIGN.md` | corrected at the claim, pointed at `reference/uncontracted-surfaces.md` §1.3 |
| `make build`'s output was described as *"the console's Vite bundle and the router's wheel"* — the trainer wheel and the two publishable `dist/`s had landed since | `DESIGN.md`, `README.md` | corrected in both; `make help` named as the authoritative list |
| `provider-router-erl/README.md` cited ADR-0004 as `../../koine/decisions/ADR-0004`. **koine holds no such file** — its `decisions/` runs 0001 then 0005+, because 0002–0004 are deployment records in the private integration repo, which `README.md` and `DESIGN.md` both already said | `provider-router-erl/README.md` | prose naming the private record, with the tasklist ids spelled out — Chief's numbering is **reused**, so bare `agora:80` names two different tasklists |
| **`.chief/agent-context.md` was bootstrap-era and wrong in five ways**: a six-area gate list (there are 22 targets, and it omitted the canonical Erlang router), *"Python for `provider-router/` only"*, the spec pins located in `schemas/src/index.ts` and said to be two where they are **four** languages, and two tasklists called "staged" that had merged | `.chief/agent-context.md` | reduced to a pointer at `CLAUDE.md`, with the five corrections recorded in it |
| `CLAUDE.md` told a fresh agent to *"start with `10-agora-bootstrap.json`"* — a tasklist that merged and was retired — and its gate table omitted `examples/` (`make check-examples`) | `CLAUDE.md` | corrected; `make help` and `README.md`'s Layout table named as the homes |
| Seven links resolved **outside the repository** (`../../koine/…`, `../../rosetta/…`) — broken for every reader not on the author's disk | `grants/README.md` ×2, `knowledge/README.md`, `resolver/README.md`, `trainer/README.md`, `reference/pack-record-identifier-sweep.md`, this file | koine is public, so its six became GitHub URLs; `rosetta` is private (404), so the standard is named in prose, matching what US-1 did inside `docs/` |
| Three citations named `tasks/chief/900-dead-code-paydown.json` after it moved to `completed/` | `reference/dead-code-inventory.md`, `reference/dead-code-undecidable.md` ×2 | repointed |
| Six `file:line` citations had drifted 1–7 lines as the files they cite grew | `reference/uncontracted-surfaces.md` ×5, `reference/koine-adr-kcs-emitted-telemetry.md` | re-measured and repointed |

**`Updated` stamps moved only where the document was actually re-read.**
`tutorials/quickstart.md` carries 2026-09-03: every command and every output in it was re-run
against the tree this day, including the AgentCard JSON, which still matches byte for byte.
`guides/walkthrough-wiring-a-project.md` keeps its old stamp deliberately — its Step 1 and Step 3
were corrected, but Step 2's registry code was not re-run, so a fresh stamp would advertise a
currency review this sweep did not do. The files that got nothing but a repointed path or line
number keep their stamps for the same reason: a stamp is a record of change, not of attention.

**What this sweep did NOT verify.** It checked what is checkable, by script: every backticked
repository path, every `file.ext:NN` citation, every `make` target, every `AGORA_*` environment
variable and every backticked identifier in every tracked `.md` file, against the tree — plus,
over the network, whether the three distributions the docs told a reader to install actually
exist. Behavioural prose was spot-checked only where a number or a name made it falsifiable: the
scenario counts against `coverage.test.ts`, the §5 predicate count against `assertions.test.ts`,
the spec pins against `versions.ts`, the ratification claims against `make check-gated-ships`, and
the starter's AgentCard against a running starter. **Everything else is unverified.** A document
can be entirely well-formed, cite only real paths, and still describe the system wrongly; no gate
in this repository can tell, and this sweep did not read every sentence of every file. In
particular `ROADMAP.md` and the roadmap plans were **out of scope by instruction** (reconciled
portfolio-wide on 2026-09-02/03 under their own evidence standard) and were not re-checked here.

**One knock-on, disclosed.** Two completed tasklists cite `DESIGN.md` by literal line range —
`56-kmi-media-map-complete-predicate.json` as `sed -n '195,205p' DESIGN.md` and
`55-kcs-observability-rewrite.json` as `sed -n '146,205p'` — and this sweep's edits to
`DESIGN.md` moved those lines. Completed tasklists are the work record and are not repointed (see
the root-files note above), so those ranges are now historical rather than runnable. They were
already drifting; this is recorded here rather than silently left.
