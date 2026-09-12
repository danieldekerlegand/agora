# The dead-code inventory — every candidate, and the search that found it

> **Status:** Current · **Updated:** 2026-09-11 · **Owner:** agora

**Swept at `0c4c0a3` (agora:900 US-1); removed by US-2 in eight reviewable steps.** The tables
below are the list as it was approved — kept verbatim, with each removed row marked, because a
verdict is only checkable against the evidence that was in front of it. What actually happened
to each one, and the reason every survivor survived, is
[**What US-2 did, and what it left**](#what-us-2-did-and-what-it-left) at the end. The
undecidables — the rows no search over one tree can settle — are US-3, and they are written out
with the limits of the method in
[**What the sweep could not decide**](dead-code-undecidable.md).

This portfolio has repeatedly found things that LOOKED dead and were not — a Prolog corpus
reached by a path nobody found, a `content_qa` declared callerless that had a caller, a docs
tree cited by 93 files. Deletion is irreversible in effect even when git remembers, because
nobody re-reads a deleted file. So every row below names the search that found it, and the
searches are one re-runnable command rather than a story about what somebody once grepped.

```sh
make dead-code-sweep                          # the whole report
node scripts/dead-code-sweep.mjs --section D  # one section
node scripts/dead-code-sweep.mjs --json       # the same findings, machine-readable
```

It **reports** and exits 0 — it is deliberately not a gate, because every section below has
legitimate inhabitants and a red build over any of them would be wrong.

## The method, and its scope

| | |
|---|---|
| **Corpus** | every file `git ls-files` reports — the whole tracked tree, no `node_modules`, no build output, no sibling repo |
| **Index** | every identifier token in every tracked file, counted per file, built once |
| **"Unreferenced"** | the token index says no file other than the declaring one says this name |
| **Excluded as candidates** | pytest files (collected by filename), TypeScript `*.test.ts(x)` (they are the roots), OTP behaviour callbacks (reached by the behaviour, never by name) |
| **Annotated, not dropped** | a declaration whose preceding line is a decorator or attribute (`@app.post(...)`, `#[napi]`) is printed **with that line**, so a route handler is never silently listed as dead |
| **Prose is not usage** | for a *symbol*, a `.md` or `.txt` naming it is talking about it, not calling it — those mentions are reported beside the candidate, never as a reference. For a *path*, prose still counts: a README command is real evidence a script is run |
| **The searcher is not a consumer** | this file, its US-3 companion, `scripts/dead-code-sweep.mjs` and the two `progress.txt` logs are excluded from the corpus outright — each names every candidate it discusses, so counting them would empty the report out one iteration after it was first written down |
| **A record of work is not a caller** | added by US-3: `tasks/chief/*.json` and `.chief/state/` are records — a story's `notes` field quotes the candidates it found — so they are evidence of nothing, while staying candidates themselves. `.chief/verify.sh` is NOT a record: it is the hook CI runs |

**US-3 corrected the method twice more, and the counts below moved again** — the current run
prints **A=2, B=12, C=230, D=27, E=1, F=0**. First, the *chief records* joined the searcher's own
report as evidence of nothing: a tasklist's `notes` field records what each story found, so
committing US-3's findings into `tasks/chief/completed/900-dead-code-paydown.json` took B from 12 to 9 and
E from 1 to 0 in one commit. `tasks/chief/*.json` and `.chief/state/` are now read as records
rather than callers (`.chief/verify.sh` stays evidence — it is the hook CI runs). Second, and
only visible once that accidental evidence was gone: section A's root detection stripped a single
leading path segment, so `./src/index.ts` in a package two directories deep and `/src/main.tsx`
in an `index.html` were invisible to it, and three of the five rows below were being held up only
by a tasklist quoting their paths. Manifest paths now resolve against the naming file's own
directory. **Section A is 2** — `console/vite.config.ts` and `studio/vite.config.ts` — and the
other three rows below are now correctly rooted, with the same verdicts they were given here.
Section C rose 223 → 230 for the same reason B was restored: seven exports whose only outside
mention was a tasklist's prose. Both fixes are argued in
[**What the sweep could not decide**](dead-code-undecidable.md#7-the-trap-this-document-walked-into).

The two rows before them were added by US-2 and are **why the counts moved the first time**: at
US-1 the report was read back with itself in the corpus, so it under-counted. That run printed
A=5 (not
4 — `studio/vite.config.ts` joins the other tool configs, having previously been "referenced" by
`studio/README.md`), C=228 (not 221) and E=2 (not 1 — `eslint.config.js` joins, found by
convention like the vite configs). No verdict below changed; the method got stricter, and every
addition is another config located by convention rather than by name.

Two properties of this tree make the TypeScript half exact rather than heuristic, and both are
themselves searches that returned nothing:

```sh
git grep -n 'export \*' -- '*.ts' '*.tsx'   # empty — no star re-exports
git grep -n 'import('   -- '*.ts' '*.tsx'   # empty — no dynamic imports
```

So the import graph is fully static, and section A is reachability rather than guesswork.

Two more searches returned nothing, and their emptiness is a finding — the two classic dead-code
categories are simply **not present** in this tree, so no row below claims them:

```sh
# commented-out code kept "just in case"
git ls-files '*.ts' '*.tsx' '*.py' '*.erl' '*.rs' \
  | xargs grep -nE '^\s*(//|#|%)\s*(const |let |var |function |def |class |import |from |return |if \(|for \(|await |export )'
# → 4 hits, all four English prose that happens to start with one of those words

git grep -nE '\b(TODO|FIXME|XXX|HACK)\b' -- '*.ts' '*.tsx' '*.py' '*.erl' '*.rs' '*.mjs' '*.sh'
# → empty
```

## A. Modules no import graph reaches — 5 candidates, 0 dead

`node scripts/dead-code-sweep.mjs --section A` — resolve every relative specifier in every
tracked `.ts`/`.tsx`; roots are the test files plus any module a **non-TypeScript** file names
by path (a `package.json` `exports`, an `index.html`, a Makefile recipe, a README command).

| Candidate | Verdict | Why it survives |
|---|---|---|
| `console/src/main.tsx` | **KEEP** | the Vite entry — `console/index.html:10` names it as `/src/main.tsx`, which is an absolute-from-root spelling the resolver does not follow |
| `studio/src/main.tsx` | **KEEP** | same, `studio/index.html:10` |
| `console/vite.config.ts` | **KEEP** | a tool config, loaded by Vite by convention, never imported |
| `studio/vite.config.ts` | **KEEP** | the same, and only visible once US-2 stopped counting prose: `studio/README.md` had been standing in for a reference |
| `examples/local-inference/src/index.ts` | **KEEP** | the package's declared `exports` entry (`examples/local-inference/package.json`), and it says in its own header that nothing in this repo depends on it — that is the rule, not a symptom |

**Zero dead modules.** No `.ts`, `.tsx`, `.erl` or `.rs` file in this tree is unreachable:
the Erlang and Rust module checks (`git grep -lw <module>`, per file) return at least one other
naming file for every one of the 39 `provider-router-erl/src/*.erl` modules and every crate module.

## B. Symbols declared once and referenced nowhere — 15 candidates, 3 dead (removed)

`node scripts/dead-code-sweep.mjs --section B` — the strongest signal a search over one tree can
give: declared, and the token index finds the name nowhere else, in no language, in no test.

| Candidate | Verdict | Basis |
|---|---|---|
| `provider-router/src/agora_provider_router/app.py` — `mcp_endpoint`, `mcp_stream`, `a2a_endpoint`, `chat_completions`, `image_generations`, `audio_music`, `video_generations` | **KEEP** ×7 | FastAPI routes; the sweep prints each one's `@app.post(...)` / `@app.get(...)` line. Reached by the decorator, and every one is dialled by `provider-router/tests/test_app.py` over HTTP |
| `trainer/src/agora_trainer/app.py` — `a2a_agent_card` | **KEEP** | same — `@app.get(AGENT_CARD_PATH)` |
| `registry/path-index/src/binding.rs` — `search_path` | **KEEP** | `#[napi]`; it is the N-API addon's only export, called from JS as `searchPath` (`registry/src/path-index.ts:91`). The rename across the boundary is exactly why a name search cannot see it |
| `console/src/kcs/outcome.ts` — `describeScenario` | **DEAD — REMOVED** | "The scenario's identity line, for a report header" — no report header calls it. `@agora/console` is `private: true`, so no external consumer is possible |
| `console/src/kcs/scenarios/multi-authority.ts` — `CONSENSUS_REALITY_A` | **DEAD — REMOVED** | its own doc comment says "Exported for tests" and no test names it; it is a one-line alias of `CONSENSUS_A`. **This basis was wrong** — `CONSENSUS_A` was not used either, the alias was its only reader, and removing the alias stranded it. The verdict held; both are gone (US-2 step 2) |
| `provider-router/src/agora_provider_router/backends.py` — `known_modality` | **DEAD — REMOVED** | a `modality in MODALITIES` wrapper with no caller. Not part of the router's external contract: it is on no route and no read surface, and the Erlang router has no counterpart — `apr_ladder` spells the same test inline as `lists:member(Modality, modalities())` |
| `trainer/src/agora_trainer/lineage.py` — `facts_of` | **UNDECIDABLE → US-3** | its docstring names a consumer — "used by tests/deployments" — that does not exist in this tree. `agora-trainer` builds as a wheel (`make build`), so a deployment outside this repo could import it |
| `trainer/src/agora_trainer/records.py` — `HEADER_RECORD` | **UNDECIDABLE → US-3** | same wheel surface. The literal it documents (`"header"`) is written out at 6 other sites, so this is also a **duplication** finding: the constant exists and nothing uses it |
| `trainer/src/agora_trainer/schemas/__init__.py` — `FINETUNE_JOB_ID` | **UNDECIDABLE → US-3** | same wheel surface; documents the schema `$id` the admission validator resolves against, and the validator does not read it |

## C. Exports used only inside their own file — 228 candidates, 0 dead (6 narrowed)

`node scripts/dead-code-sweep.mjs --section C`. **This is not a deletion list.** Narrowing an
export removes a *name* from a surface, never a behaviour, and on this tree most of the 221 are
not even that:

| Language | Rows | What they mostly are |
|---|---|---|
| Python | 94 | module-level constants (`ENV_PREFIX`, `MAX_TRACKED_BUDGETS`, `NOMINAL_BASIS`) — Python has no private-module keyword, and a leading underscore would rename a wheel's surface |
| TypeScript | 86 | 42 `interface` + 8 `type` rows are the declared shapes of exported functions' parameters and returns; a consumer writing `const o: LinkOptions = …` needs the name even where no file re-states it |
| Erlang | 32 | **all 32 are the language's spelling of a module constant** — Erlang has no module-level constant, so `apr_ladder:placeholder/0` and `apr:default_identity/0` are the constant, called unqualified inside their module |
| Rust | 9 | crate-internal `pub` items in a workspace with no external consumer |

Worth a second look in US-2, and nothing more than that: `console/src/live/peer.ts`'s
`A2A_SEND` / `CAS_PATH` / `EMIT_PATH` / `DEFAULT_TRANSPORT` and `console/src/monitor/monitor.ts`'s
`MONITOR_IDENTITY` / `MONITOR_STEP` are exported constants in a `private: true` package with no
importer at all — the export keyword, not the constant, is the dead part.

## D. Duplicated implementations — 36 identical groups, first-class findings

`node scripts/dead-code-sweep.mjs --section D` — every function body in the tree, normalised to
collapsed whitespace and grouped by that text. Two entries in a group are the same code twice
however far apart they live, and **drift between them is then a question of when, not whether.**
Bodies under two statements are dropped as noise; those are covered by the name-collision search
below.

### Consolidate (real duplication, one behaviour, several copies)

| Group | Copies | Note |
|---|---|---|
| `parsePort` | 4 — `grants`, `knowledge`, `registry`, `resolver` `src/main.ts` | byte-identical, comment for comment. Four services each hand-rolled the same `AGORA_*_PORT` validation |
| `sendJson` / `send` / `json` | 6 + 2 — one body at `grants`/`knowledge` `server.ts`, `console/src/live/peer.ts`, `examples/local-inference/src/wire.ts`, `examples/participant-starter/src/participant.ts` and its `onboarding.test.ts`; a **second** body at `registry`/`resolver` `server.ts` | two spellings of one behaviour, which is the more expensive kind. The registry/resolver pair guards `undefined` into `''` before `res.end`; the other six pass it straight through. Node ends with an empty body either way today, so the divergence is currently invisible — which is exactly how two implementations drift apart unnoticed |
| `readJson` | 4 — `grants`, `knowledge`, `registry`, `resolver` `server.ts` | identical but for the error type each rejects with (`GrantError` / `SyncError` / `HttpError`) |
| `requireObject` + `class HttpError` | 2 — `registry/src/server.ts`, `resolver/src/server.ts` | byte-identical, including the class |
| `entries` / `unseen` | 3 each — `console/src/kcs/` `flow.ts`, `posture.ts`, `versioning.ts` | three console extensions, one directory apart, each with its own private copy |
| `digestFromUri` | 2 — `console/src/kcs/a2a-wire.ts`, `mcp-wire.ts` | |
| `union` | 2 — `resolver/src/authority.ts`, `grounding.ts` | |
| `chat_completions` / `image_generations` / `audio_speech` / `audio_music` / `video_generations` | 5 — `provider-router/src/agora_provider_router/app.py` | the five generation routes have identical bodies. **Do not merge into one handler**: the five paths are pinned byte for byte by `apr_conformance_SUITE`, so the shape of the route table is external contract. A shared body behind five decorators is the safe form |

Sub-two-statement duplicates the group search drops by design, found instead by name collision:

```sh
git ls-files '*.ts' '*.tsx' | grep -v '\.test\.' \
  | xargs grep -hoE '(export )?(async )?function [a-zA-Z0-9_]+' \
  | sed -E 's/.*function //' | sort | uniq -c | sort -rn
```

- `named` — 3 identical copies, `console/src/kcs/` `flow.ts`, `posture.ts`, `versioning.ts`
- `readString` — 2 identical copies, `console/src/kcs/` `a2a-wire.ts`, `mcp-wire.ts`
- `strings` — 2 identical copies, `console/src/kcs/` `facts.ts`, `exchange.ts`. The third,
  `resolver/src/grounding.ts`, accepts a bare string as a one-element list — **different
  behaviour under one name**, which is the worse half of this finding
- `reasonOf` — 2 identical copies, `studio/src/` `checks.ts`, `connection.ts`
- `_truthy` — 2 copies in ONE package, `provider-router/src/agora_provider_router/` `config.py`
  (against a module constant) and `ladder.py` (against an inline tuple)

The same search over Python (`git ls-files 'provider-router/src/**/*.py' 'trainer/src/**/*.py' | xargs grep -hoE '^def [a-z_0-9]+' | sort | uniq -c | sort -rn`)
finds `_unique`, `measure`, `refusal`, `capability_manifest`, `agent_card` twice each — but every
one of those pairs straddles `provider-router/` and `trainer/`, which is the next table.

### Deliberate duplication — do NOT consolidate

| Duplicate | Why it stays |
|---|---|
| `provider-router/` (Python, 46 files) ⇔ `provider-router-erl/` (Erlang, 69 files) | the largest duplication in the tree, and deliberate: the Python router is the **executable specification** the Erlang one is judged against byte for byte by `apr_conformance_SUITE`. Its retirement is `tasks/chief/completed/57-python-router-retirement.json`, which was **parked** behind four external preconditions and "must not run" — and was itself **RETIRED on 2026-09-10** (`supersededBy`, no `mergedToMain`), because it was a third copy of a decision that already had two homes. *(Corrected 2026-09-11: this row said "is parked" and named the active path.)* The preconditions now live in `docs/archive/router-hand-built-behaviours.md` §5, the single home of record; the trigger-watch is `ROADMAP.md` Phase E; the one answerable part became `chief/86-the-proxy-question`. **Nothing about the verdict changes** — the Python router still stays |
| `provider-router/` ⇔ `trainer/` shared helper names | ADR-0001 decision 1: two routers, never merged. `trainer/` imports nothing from `provider-router/`, and `trainer/README.md` §"Scope boundary" states it |
| `registry/path-index/` (Rust) ⇔ `registry/src/path.ts` | a deliberate parity pair with golden fixtures (`registry/src/fixtures/golden-paths.json`); the TS path is the fallback when the native addon is not built |
| `provider-router/src/agora_provider_router/artifact_validator.py` ⇔ `schemas/src/validator.ts` | the dual-ecosystem interchange validator (ADR-0003) — `make check-conformance` runs the same fixtures through both, and one implementation would defeat the point |
| `examples/participant-starter/` ⇔ `examples/local-inference/src/wire.ts` (`asObject`, `readJson`, `promptOf`, `send`) | CLAUDE.md's rule for both: they depend on the **published SDK only** and must run under Node's strip-only loader. Sharing a helper between them would make the starter un-copyable, which is its whole purpose |
| `translation/crates/core` ⇔ its `py` / `wasm` / `wire` / `service` facades | one core, several facades — the stated shape of the area |

## E. Scripts nothing runs — 1 candidate

`node scripts/dead-code-sweep.mjs --section E` — every tracked `.sh`/`.mjs`/`.js`, reported only
when **no other tracked file names it**, which a Makefile recipe, a CI step, a README command and
a sibling script all do.

| Candidate | Verdict | Basis |
|---|---|---|
| `scripts/check-tasklist-categories.mjs` | **ORPHANED — WIRED IN** | 109 lines implementing the execution-order rule over `tasks/chief/`, with a documented `Usage:` line — and no Makefile target, no CI step, no README, no `.chief/verify.sh` step names it. It runs and passes today. US-2's choice is to **wire it in or delete it**; leaving a governance check that nothing runs is the one outcome that is wrong |

Every other script is named by something: `provider-router/scripts/standalone-test.sh` by
`provider-router/README.md`, `scripts/check-doc-links.mjs` by `.chief/verify.sh`,
`registry/path-index/build-node-addon.mjs` by `registry/package.json`'s `build:native`.

## F. Dependencies nothing imports — 0

`node scripts/dead-code-sweep.mjs --section F` — every `package.json`, `Cargo.toml` and
`pyproject.toml` dependency table, checked against that package's own subtree (the root
`package.json` is the shared toolchain, so its scope is the whole tree). `@types/*` are excluded:
the typechecker consumes them and no import ever names them.

**Nothing.** Every declared dependency in all 22 manifests is imported by the package that
declares it.

## Deliberately unexercised — the class that must NOT be swept

Code that is deliberately unexercised **and says so** is not dead; deleting it removes a stated
contract. Each of these is unreached today by design, and each names the event that ends it.

| Surface | Why it is unexercised | What ends it |
|---|---|---|
| `schemas/src/agent-card.ts` — `KCB_MANIFEST_EXTENSION_URI_LEGACY` | `@deprecated`, never emitted, accepted only for KCB §2.3's dual-accept window. The only place in agora that still spells the retired namespace root | `agent-card.test.ts` fails the moment `SPEC_VERSIONS.kcb` reaches `KCB_LEGACY_EXTENSION_URI_REMOVED_IN`, and the fix is to delete the constant |
| `schemas/src/versions.ts` — `DECLARED_LAGS` | a register of pins that cannot honestly advance; empty of code paths by construction | delete-on-close is a **gate failure** if missed: a declaration on a row that is no longer lagging fails `check-koine-pins` |
| `schemas/src/conformance/gated-ship-report.ts` — `GATE_DECLARATIONS` | the same shape for a clause koine has not folded | `check-gated-ships` goes red when koine's text no longer supports an entry |
| `provider-router/` in full | superseded by the Erlang router, kept green as the contract of record | the four external preconditions in `docs/archive/router-hand-built-behaviours.md` §5, watched by `ROADMAP.md` Phase E. *(Corrected 2026-09-11: this cell named `tasks/chief/57-python-router-retirement.json` as a parked tasklist. `57` was RETIRED 2026-09-10 into §5 + Phase E + `chief/86`, and the record is under `tasks/chief/completed/`.)* |
| `console/src/kcs/standin.ts` — `UncoveredError`, `FixtureError`; `console/src/kcs/link.ts` — `UnknownCapabilityError` | refusal paths — thrown where a scenario asks for a participant or fixture that is not covered. A green run never constructs them | nothing; a refusal path that is never taken is the point of it |
| `translation/crates/wasm`, `translation/crates/py` | `translation/check.sh` SKIPS each cleanly when its toolchain is absent | the toolchain being present, which is a host fact, not a code fact |
| `docs/reference/spikes/litellm-leaf/spike_litellm.py` | an attributed historical spike with its own `run.sh`, cited by `docs/explanation/spike-litellm-leaf.md` | nothing — it is evidence, marked as such |
| `docs/reference/spikes/litellm-proxy-wire/probe_proxy.py`, `terminal_rung_handler.py` | the same shape one spike later — a dated measurement with its own `run.sh`, cited by `docs/explanation/spike-litellm-proxy-wire.md`. The handler is loaded by the proxy the probe starts, not by anything in agora | nothing — it is evidence, and it is re-runnable against a newer `LITELLM_VERSION` |

## What this sweep cannot see

Stated in full, with the eleven rows it leaves in place, by
[**What the sweep could not decide**](dead-code-undecidable.md) (agora:900 US-3) — and
re-derivable as `node scripts/dead-code-sweep.mjs --section U`. In short, and it is the reason no
row above says "delete, obviously": a static search over **one tree** cannot see a consumer in another. `@agora/sdk` and
`@agora/schemas` are published, `provider-router` and `agora-trainer` build as wheels, and the
three `trainer/` rows in section B are marked UNDECIDABLE for exactly that reason. Nor can it see
data reached by directory traversal rather than by name — `tasks/chief/*.json`,
`translation/crates/core/fixtures/golden/datalog/facts/*.facts` and
`examples/local-inference/configs/*.studio.json` are all named by **no** tracked file and all read
by every run.

## What US-2 did, and what it left

Eight commits, each its own gate run, on branch `chief/900-dead-code-paydown`. The full
`make check` after the last one: **exit 0** — provider-router 443 passed / 20 skipped, trainer
433 passed, Erlang dialyzer clean + eunit 133 passed + ct 107 passed / 1 skipped by design,
Rust build + `clippy -D warnings` + test green, PyO3 20 passed / 1 skipped, and **1483 vitest
tests across eleven TypeScript areas against US-1's 1470 across ten** — the difference is
exactly the 13 tests the new `service-http` package brought with it. **No test was deleted, and
no test was adjusted, to keep any step green.** That was the bar the story set, and the
arithmetic above is what makes it checkable rather than asserted.

| Step | What it did |
|---|---|
| 1 | the sweep stops reading its own report — prose is not usage for a symbol, and the searcher and its logs leave the corpus |
| 2 | the three symbols nothing calls: `describeScenario`, `CONSENSUS_REALITY_A` (+ the `CONSENSUS_A` it stranded), `known_modality` |
| 3 | six exports with no importer stop being exports (`live/peer.ts` ×4, `monitor/monitor.ts` ×2) |
| 4 | `console/src/kcs/` keeps one copy: new `verdict.ts` + `json.ts`, seven groups gone, −137/+63 lines |
| 5 | `union` ×2 → one; the divergent `strings` renamed `stringOrList`; studio's single-use `reasonOf` inlined; `_truthy` ×2 → one `truthy` |
| 6 | `@agora/service-http` — the four services' `parsePort` / `readJson` / `sendJson` / `requireObject` / `HttpError`, one copy, private |
| 7 | `scripts/check-tasklist-categories.mjs` becomes `make check-tasklist-categories`, a step of `make check` |
| 8 | this record |

Section by section, before → after: **A** 5 → 5, **B** 15 → 12, **C** 228 → 223, **D** 36 → 27,
**E** 2 → 1, **F** 0 → 0.

### What survived, and why — the part worth more than the deletions

This is here so the next sweep does not re-litigate the same files. Every row below **looked**
like a finding and is staying.

| Survivor | Why it is not going |
|---|---|
| the 12 remaining section-B rows | 8 are decorator- or attribute-registered (7 FastAPI routes, `a2a_agent_card`, `#[napi] search_path`) and reached by a mechanism no name search can follow; 3 are US-3's undecidables (`facts_of`, `HEADER_RECORD`, `FINETUNE_JOB_ID`, all on a wheel's surface); the sweep prints the registration line for each of the first group, so none is silently listed as dead |
| the 223 remaining section-C rows | narrowing an export removes a *name*, never a behaviour, and on this tree most are not even that: a Python module constant has no private spelling that is not also a rename of a wheel's surface, an exported `interface` is the declared shape of an exported function's parameter, and **all 32 Erlang rows are that language's spelling of a module constant** — `apr_ladder:placeholder/0` IS the constant |
| all 5 section-A modules | two Vite entries named from `index.html` in a spelling the resolver does not follow, two `vite.config.ts` loaded by convention, and `examples/local-inference/src/index.ts`, whose own header says nothing in this repo depends on it — the rule, not a symptom |
| `eslint.config.js` (section E) | found by convention like the vite configs; no file names it and none should |
| the five generation routes in `app.py` (D, 5×) | identical bodies behind five decorators, and **the route table is external contract** — `apr_conformance_SUITE` pins the five paths byte for byte. A shared body behind five decorators is the safe form; one handler is not |
| `console/src/live/peer.ts`'s `send` / `asObject` / `accept` vs `examples/`, and the examples' own `readJson` / `promptOf` / `getJson` pair (D, 4× / 3× / 2× / 2× each) | the examples' copies are a **stated rule** — published-SDK-only, runnable under Node's strip-only loader, and a shared helper would make the starter un-copyable, which is its whole purpose. Consolidating only the console's fourth copy would lower the count without ending the duplication, and the console's stand-in peer is deliberately built like an arbitrary outside participant rather than out of agora's internals |
| `studio`'s remaining `reasonOf`, and 22 inline `err instanceof Error ? err.message : String(err)` across 8 packages | a two-token language idiom, not an implementation. A cross-package import for it costs more than the duplication, and drift in it is harmless. The one copy with a *single* call site was inlined (step 5) so the package is consistent with itself; the two-call-site one stays local |
| the test-local helpers in D (`statusOf` ×4, `indexed` ×4, `loadFixture` ×2, `client_for` ×2, `_dispatch` ×2, `getJson` ×2, `runs` ×2, `at` ×2, `_clean_overrides` ×2, `schema_and_graph` ×3, `complete` ×2) | US-1's consolidate list did not include them, and deliberately: a three-line fixture helper beside the assertions it serves is what lets a test file be read on its own. A shared test-utils module trades that for a count |
| `provider-router/` ⇔ `provider-router-erl/`, `provider-router/` ⇔ `trainer/`, `registry/path-index/` ⇔ `registry/src/path.ts`, `artifact_validator.py` ⇔ `validator.ts`, `translation/crates/core` ⇔ its facades | US-1's *do NOT consolidate* table, unchanged. Each is a contract held by two implementations on purpose; merging any of them defeats the gate that compares them |
| the whole *deliberately unexercised* table (the dual-accept legacy URI, `DECLARED_LAGS`, `GATE_DECLARATIONS`, the Python router kept as the contract of record, the KCS refusal paths, the toolchain-optional translation crates, the attributed litellm spike) | unexercised **and says so**. Deleting any of it removes a stated contract, and every row names the event that ends it |
| `resolver/src/authority.ts` `types` ⇔ `ids`, `trainer/src/agora_trainer/posture.py` `problem` ⇔ `refusal`, the two `__init__` pairs | same body, different meaning — two accessors over different fields, and two constructors for different adapters. Merging on body identity here would couple things that are alike only by accident, which is the failure mode a *name*-blind duplicate search has |

### One correction, and one method defect, both found by doing the removals

* The inventory said `CONSENSUS_REALITY_A` was "a one-line alias of `CONSENSUS_A`, **which is
  used**". It was not used; the alias was its only reader. The verdict survived, the stated
  basis did not — recorded in the row itself above.
* Re-running `make dead-code-sweep` at the head of this branch printed **A=0, B=0**: US-1's own
  artifacts had landed in the corpus and every candidate was now "referenced" by the document
  that reported it. Step 1 fixed that before anything was deleted, which is the only order in
  which the fix means anything. Both rules it added are in the method table at the top.
