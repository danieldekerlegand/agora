# CLAUDE.md — agora (Chief harness)

`agora` is the **runtime commons** for koine-conformant systems — sibling to `../koine` (koine
specifies, agora implements). It is reference implementations of the contracts (a model
gateway, a KCB discovery registry, a KINP resolver, a translation engine, a conformance
console) that **any** project speaking the koine protocols can call, self-host, or judge its
own implementation against. See `README.md` and
`../koine/decisions/ADR-0001-control-plane-topology.md`.

**Write everything here by capability, never by caller.** No project name belongs in agora's
code as a literal — a participant is whatever publishes a KCB manifest, the cast is learned at
runtime from data, and any project name that survives in this tree is either sample data or an
attributed historical reference, marked as such.

## Your task (per iteration)

1. Read the active tasklist in `tasks/chief/` — the one the runtime PRD names. (Finished
   tasklists move to `tasks/chief/completed/`; `10-agora-bootstrap.json`, which this line used to
   name, merged and retired long ago.)
2. Read `progress.txt` (check the `## Codebase Patterns` section first).
3. Check out the tasklist's `branchName` from `main` (create it if missing). Keep `main` clean.
4. Pick the **highest-priority** user story where `passes: false`, honoring `dependsOn`.
5. Implement that **one** story to satisfy its acceptance criteria.
6. Run the quality gates for the area you touched (see below), zero errors.
7. Commit all changes: `feat: [Story ID] - [Story Title]`, ending the body with
   `Co-Authored-By: Claude <noreply@anthropic.com>`.
8. Set `passes: true` for the completed story in the tasklist.
9. Append what you did + learnings to `progress.txt`.

Work ONE story per iteration; never commit broken code (a red gate compounds across
iterations).

## Quality gates (step 6)

Established by US-AG1. Run the gate for the area you touched; run `make check` if you touched
more than one. Zero errors, exit 0. `make help` lists everything.

| Area | Gate |
|---|---|
| everything | `make check` (what CI and `.chief/verify.sh` run) |
| `tasks/chief/` | `make check-tasklist-categories` — every active tasklist declares its kind; a missing `category` fails, the feature gate only reports |
| `provider-router-erl/` | `make check-router-erl` — **the router's gate** (Erlang/OTP, canonical since `chief/80-erlang-provider-router` / ADR-0004 — **not** the `80-` under `completed/`, which is a reused number) |
| `provider-router/` | `make check-provider-router` (the superseded Python router — keep green until the cutover completes) |
| `trainer/` | `make check-trainer` |
| `schemas/` | `make check-schemas` |
| `clients/*` | `make check-clients` |
| `registry/` | `make check-registry` |
| `resolver/` | `make check-resolver` |
| `knowledge/` | `make check-knowledge` |
| `grants/` | `make check-grants` |
| `console/` | `make check-console` |
| `service-http/` | `make check-service-http` |
| `studio/` | `make check-studio` |
| `examples/*` | `make check-examples` — the participant starter + the thin local-inference cast |
| `translation/` | `make check-translation` |

`make help` is the authoritative list; `README.md`'s Layout table is the one home for what each
area *is*. Dependencies install themselves (`make install`, or implicitly via any `check-*`
target).

**Except Erlang**, which `make install` does not provide. Do NOT fight Homebrew (`brew install
erlang` fails on `/opt/homebrew` ownership and wants a `sudo chown -R`). Use the prebuilt OTP
tarball instead — seconds, no compile, no `sudo`, nothing outside the user's own tool manager:

```sh
mise install erlang@27      # ~/.local/bin/mise; rebar3 is already at ~/.local/bin/rebar3
```

It is deliberately **not** activated in any mise config, so `escript` stays off the ambient PATH.
`make check-router-erl` handles that itself: when `escript` is missing it asks `mise where erlang`
and prepends that bin dir **for the recipe only**, printing which OTP it used. Nothing is
activated, and no other shell is affected. Only running `rebar3` by hand needs the export:

```sh
export PATH="$(mise where erlang)/bin:$PATH"
```

The gate skips (exit 0, loudly) only when *neither* half of the toolchain is reachable — it needs
`rebar3` **and** `escript`, since rebar3 is itself an escript and a rebar3-without-OTP host used
to die `env: escript: No such file or directory` instead of skipping. A run that skipped this gate
has not checked the canonical router — say so rather than reporting the suite green.

**And Node, which must be 22 or newer — but the gates now locate one, the same way they locate
OTP.** `package.json` declares `"engines": { "node": ">=22" }` and CI pins 22, because the gates
run several modules as `node <path>.ts` (`check-koine-pins`, `check-gated-ships`, the conformance
CLI smoke, the KCS and KGP evidence scripts — see the strip-loader rule under "Layout"). Type
stripping is a Node 22 feature, so on Node 20 the first such target used to die:

```
TypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".ts" for …/koine-pin-drift.ts
make: *** [check-koine-pins] Error 1
```

That is a **toolchain absence wearing a source error's clothes** — nothing in it names the Node
version, and it read as a broken gate on a green tree three times running. Measured 2026-09-10:
three consecutive `chief verify` runs recorded RED verdicts for a tree whose gate is green,
purely because the ambient `mise` Node was 20. A red verdict is reused rather than re-earned, so
each one blocked a merge.

So every such invocation goes through `$(NODE)` — `scripts/with-node22.sh node …` — which
**locates** a Node 22+ under Homebrew, mise or nvm and prepends its bin dir **for that process
only**, printing which one it used. Exactly the `check-router-erl` shape: nothing is activated,
no tool-manager config is touched, and no other shell is affected. When the ambient node is
already 22+ it `exec`s straight through, so CI is unchanged. When no newer Node exists anywhere
it fails with a message that names the real requirement instead of a file extension.

`$(NPM)` is the same wrapper around `npm`, and the TypeScript gates use it for a reason worth
knowing: a workspace test can **spawn** `node <file>.ts` (the examples' "runs as written, no build
step" promise does exactly that), and the child inherits whatever interpreter is running vitest. So
routing the pins through `$(NODE)` alone just moved the Node 20 death further down the gate — from
`check-koine-pins` into `examples/local-inference/src/apps.test.ts`.

A new gate that runs a `.ts` file must use `$(NODE)`, not a bare `node` — and an npm-driven one
`$(NPM)`. A bare either reintroduces the trap. If you are running such a script by hand on an old Node, put one on PATH yourself:

```sh
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"   # or: mise exec node@22 -- make check
```

## Stack

Polyglot by decision, per ADR-0001 (language is internal — everything is shared over the wire,
never as cross-language source). See README "Stack" for the rationale.

- **`provider-router-erl/`** — Erlang/OTP 26+, rebar3, cowboy. Gate: `compile` + `dialyzer`
  (zero warnings) + `eunit` + `ct`. The **canonical** provider-router (ADR-0004).
- **`provider-router/`** — Python 3.11+, uv, FastAPI. Lint/format `ruff`, types `mypy --strict`,
  tests `pytest`. Package `agora_provider_router` under `src/`. **Superseded** by the Erlang
  router; it stays in the tree as the executable specification the Erlang app is judged
  against, byte for byte, by `provider-router-erl/test/apr_conformance_SUITE.erl`. A change to
  the router's external contract lands in **both** or in neither — and the corpus the suite
  replays is regenerated by
  `provider-router-erl/test/apr_conformance_SUITE_data/capture_python_surface.py`.
- **`trainer/`** — the *second* Python area (same toolchain), the general KFT `finetune`
  capability. Package `agora_trainer` under `src/`. Distinct from `provider-router/` per ADR-0001
  decision 1 (two routers, never merged) — it imports nothing from it. **General provider only**
  (KFT §9/FT-K): training is multi-provider, the registry disambiguates general-vs-specialized
  (`registry/src/select.ts`), and a caller's own **specialized** provider is that caller's repo's
  work, never an adapter in here. See `trainer/README.md` §"Scope boundary".
- **everything else** — TypeScript, Node 22, npm workspaces at the repo root. React 19 + Vite for
  the console. Lint `eslint` (one flat config at the root), types `tsc -p tsconfig.json`
  (`--noEmit`), tests `vitest`. Packages are **source-first**: `exports` points at
  `src/index.ts`, nothing is emitted, so there is no cross-package build ordering. Tests live
  next to their subject as `*.test.ts(x)`.

The koine spec versions are pinned once in `schemas/src/versions.ts` and asserted against the
Python constants by `provider-router/tests/` **and** `trainer/tests/`, and the Erlang one by
`apr_conformance_SUITE`; if you bump one, bump all or those gates go red. Those assertions only
compare agora to itself, so the **drift gate** `schemas/src/conformance/koine-pin-drift.ts`
(`make check-koine-pins`, a prerequisite of `check-schemas` and a step of `check`) compares the
table to koine's own `**Spec version:**` headers and fails when a row lags — SKIPPING loudly, never
silently passing, where no koine sibling is checked out. Read `versions.ts`'s doc comment before
moving a row: it states the track-current policy and the per-row register a deliberate lag belongs
in.

**A row that cannot honestly advance HOLDS — it does not advance anyway, and it does not silence
the gate.** Advancing a pin is a claim that this build implements that text, so where a koine
revision needs a shape agora has not built, add a `DECLARED_LAGS` entry beside `SPEC_VERSIONS`
(the row's pin, **the koine version you read**, why, and what ends it) and set that row's register
column to `no`. Both halves are checked: `versions.test.ts` fails if the prose and the declaration
disagree, and the gate re-opens the moment koine moves past the version you declared against — so
one entry can never cover a later fold nobody read. **Delete the entry in the change that closes
the lag**; a declaration on a row that is no longer lagging is itself a gate failure. Nothing is
suppressed either way: every held row is printed on every run, red or green.

The same vendor-with-drift-gate shape covers koine's JSON Schemas
(`scripts/regen-koine-schemas.mjs --check`) and its vocabulary TSVs
(`schemas/src/koine-fixture-drift.test.ts`) — anything mirrored from koine gets a gate that fails
when the mirror rots. **A `DECLARED_LAGS` entry greens the PIN gate and nothing else**: the mirrors
read koine's bytes rather than its `**Spec version:**` headers. A schema copy whose fold belongs to a
held row waits with it by its own entry in `schemas/src/conformance/held-schemas.json`, which names
the rows it waits for, the hash of the copy and the hash of the koine file **you read**. It is
printed on every run and fails when koine changes the file again, when the copy is edited, and as
soon as any of its rows is no longer held. The TSVs have no such hold. Regenerating a copy on its own is the
failure the hold exists to prevent — a vendored schema admitting a token the implementation does
not carry — so each mirror is regenerated **by** the change that closes its row, never before it.

**A tasklist that says it is gated on koine is a claim, and `check-gated-ships` re-checks it.**
The pin gate catches a *version* that outran koine; `schemas/src/conformance/gated-ship-report.ts`
catches a *clause that was never written* — agora:55 declared "gated on the ratified koine
extension" and shipped `ObservedSpan` anyway, unnoticed for weeks. It reads every tasklist under
`tasks/chief/` for a koine gate (a `koine:` `dependsOn`, or prose naming koine and a gate) and,
for each one that **shipped**, requires a `GATE_DECLARATIONS` entry naming the koine document and
the clause phrases that appear in it iff the clause landed. It **reports** a surface that shipped
ahead — loudly, on every run, exit 0, because shipping ahead of a contract is sometimes right. It
**fails** only on a disclosure defect: an undisclosed gated ship, or an entry koine's own text no
longer supports. Same cannot-outlive-its-gap rule as `DECLARED_LAGS` — when koine folds the clause,
the run goes red until the surface is rewritten against the ratified text — but **not** the same
close. A lag declaration is **deleted**; a gate declaration is **re-verdicted `ratified`**, carrying
the koine version the fold was read at and the change that rewrote the surface. Deleting it is not
a close and the gate proves it: the tasklist is retired, its document still declares the gate, it
still shipped, so with no entry the next run fails the same tasklist as *undisclosed* instead.
Deletion belongs to the other case only — a tasklist that stopped declaring a gate, which
`orphaned` already fails on. See `docs/reference/uncontracted-surfaces.md` for the surfaces
themselves; its own register's maintenance rule is the same one ("the entry stays and gains the
clause that closed it; an entry is deleted only when the surface is").

## The contracts live in ../koine

Every story implements a koine spec (KINP/KGP/KCB/KMI/KCS) — read the referenced spec before
implementing. Do not re-specify contracts here; propose contract changes as edits to koine.

## Layout (established by US-AG1)

Each is a buildable unit with its own gate — see README "Layout" for what each one is.

```
provider-router-erl/  Erlang/OTP — the model-backend ladder (CANONICAL, ADR-0004)
provider-router/   Python — the same ladder, superseded (the contract of record)
trainer/           Python — the general KFT `finetune` capability (separate from provider-router)
registry/          TS — thin KCB discovery (route-by-lookup, NEVER proxy)
resolver/          TS — KINP resolve / reconcile
knowledge/         TS — the KGP knowledge-sync bridge (admit any producer's claims, deliver a pack)
grants/            TS — the KCB §5 capability-grant issuer (mint/sign/publish; relying parties enforce)
console/           TS + React — conformance scenario runner + UI (observer, not a hub)
studio/            TS + React — the topology/observability UI shell (observer; ships with NO cast)
schemas/           TS — @agora/schemas, shared manifest schemas / protocol types
clients/sdk/       TS — @agora/sdk, THE published client SDK; returns ADDRESSES, never relays
service-http/      TS — the four services' shared node:http plumbing (PRIVATE; transport, no protocol)
examples/          TS — copy-and-run sample code; consumes the SDK, is never imported by it
translation/       Rust — the KMI/KGP translation engine (one core, several facades)
```

`service-http/` is the one package the four control-plane services (`grants`, `knowledge`,
`registry`, `resolver`) share, and it is **transport only** — `parsePort`, `readJson`, `sendJson`,
`requireObject`, `HttpError`, `refusePages`, nothing that a caller could observe as protocol.
Routes, verbs, domain errors and refusal semantics stay in each service, with **one** exception:
`refusePages` answers 403 to any request from a web page except a `GET`, `HEAD` or `OPTIONS`, and
every service wraps its handler in it. It is shared because it depends on where a request came
from, never on what it asks for. Do not move it back out into the services. A shared helper that starts knowing a
KCB verb belongs back in its service; `readJson` takes the error to reject with as an argument
for exactly that reason, since the status a bad body earns is the service's call (grants 422,
registry 400, knowledge its own `SyncError`). The `examples/` deliberately keep their own copies —
see the strip-loader rule below.

`clients/sdk/` is the one **publishable** TypeScript surface (with `@agora/schemas`, its only
dependency): `src/kcb.ts` is the address projection, `src/relation-registry.ts` the registry
loader, `src/index.ts` the enumerated public API. Everything else stays source-first and private.
Adding an export means adding it to `SDK_API` too — `index.test.ts` fails on drift, and on any
relay-shaped name.

`examples/participant-starter/` is the newcomer's copy-and-run path onto the fabric: ~20 lines
that serve an AgentCard carrying a KCB manifest and answer one A2A `message/send`. It depends on
the **published** SDK only, and its test drives it the way an external peer would — over the wire,
via an address the SDK projected. Keep it runnable with plain `node src/participant.ts`: Node's
strip-only loader rejects TypeScript parameter properties and enums, so the SDK's own source must
not grow either (see `RegistryFetchError`).

**Anything invoked as `node <path>.ts` binds that rule to its whole import graph.** The repo runs
several scripts that way — `node schemas/src/validate.ts`, `node console/src/live/evidence.ts`
(the committed KCS live-run evidence, agora:76) — and Node's loader is strip-only *and* not Vite:
every module reachable from one must avoid **parameter properties** (write the field and assign it
in the body) and must spell JSON imports `import x from './x.json' with { type: 'json' }`. Both are
no-ops for the bundler and the typecheck, so the fix is to the source rather than to the command;
a script that needs a build step to run is a result nobody can reproduce from the README.

**Adding a KCS encoding of a koine scenario touches more than `console/src/kcs/scenarios/`.**
`coverage.test.ts` is a *count gate* over koine's own `scenarios/` directory, so a scenario koine
adds turns the console gate red until it is encoded — and the encoding must also reach:
`scenarios/index.ts` (entry + re-export), `coverage.test.ts`'s count, `scenarios/invariants.ts`
(coverage for all four invariant families **plus** one mutation that must turn the replay red at a
named assertion), `console/src/fixtures/koine.ts`, `scenarios/library.test.ts` (the shipped id list
**and** `KOINE_PLACEHOLDER_AUTHORITIES`, which is an allow-list — a new placebo namespace is
rejected until it is added), the committed live-run evidence (`node console/src/live/evidence.ts`),
and the hard-coded coverage tallies in `live/summary.test.ts` + `live/evidence.test.ts`.

Where a koine pass did **not** come out clean, encode every step — including the ones that broke —
and assert only what held, naming each unasserted finding and the clause that makes it
unassertable (`scenarios/live-schema-mutation.ts` V-2/V-7 is the pattern). Asserting a property
koine has not folded is agora re-specifying koine, which ADR-0001 forbids. Where §5's seventeen
predicates cannot say what a pass needs, add a **console extension** under its own chapter
(`kcs/versioning.ts`, `kcs/authority.ts`, merged by `kcs/extensions.ts`) — never a name in
`ASSERTION_PLANES`. Extensions are held to the same rule as §5: a predicate that returns `ok` on an
empty log is a lie, and `assertions.test.ts` calls every declared extension against an empty
context and requires it to fail.

`examples/local-inference/` is the same promise at cast scale: four **sample** thin participants
(an app and three services, `example:agent:*`, each barely more than a local inference call) sharing
one `wire.ts` that serves the KCB manifest, the AgentCard and both transports — A2A `message/send`
and the MCP `initialize`/`tools/list`/`tools/call` handshake, with the capability's own name as the
tool. Same rules as the starter: the published SDK only, strip-loader-runnable (`node src/notes.ts`,
asserted by a test that spawns it), and nothing in agora ever imports it. `src/topologies.ts`
arranges that cast into several **sample** Studio setups and writes each one down as an
`agora.studio.config/v1` document (`configs/*.studio.json`, regenerated with
`node src/topologies.ts <name> --print`) — carrying each peer's endpoints and its own served
documents, so loading one populates Studio's graph, health panel and spec viewer. Studio *loads*
them through the same `readStudioConfig` path a user's config takes; it never bundles them
(`studio/src/examples.test.tsx` reads them off disk and re-asserts the empty-with-no-config rule).

**A change to `trainer/src/agora_trainer/manifest.py` goes stale in `registry/`.** Two TS fixtures
capture what the trainer publishes: `registry/src/fixtures/trainer.manifest.json` — regenerated from
`app.get_ladder()`, the ladder the service actually serves, *not* `capability_manifest`'s empty
default, or the capture describes a deployment nobody runs — and
`registry/src/fixtures/finetune-selection.json`, which embeds it and is rewritten with
`AGORA_CAPTURE=1 npx vite-node registry/src/fixtures/generate-finetune-selection.ts`. Both are
cross-language pins: `trainer/tests/test_manifest.py` and `…/test_registry_selection.py` read them
from Python, `registry/src/*.test.ts` from TypeScript, so a stale one turns two gates red in two
languages. And what the manifest advertises about *whether a job will run* is keyed
`modality × method` — the dispatch key — never by modality alone; `trainer/tests/test_envelope.py`
asserts the manifest and `invoke` answer with one code, not two stories.

The relation registry has two halves and agora holds neither, only the tooling. The **vocabulary**
(`relations.tsv` + `relations/<domain>.tsv`) is koine's. The **predicate mapping** names particular
projects, so each deployment keeps its own and koine publishes none.
`schemas/src/registry-schema.ts` validates both, and `clients/sdk/src/relation-registry.ts` fetches
and indexes them: `loadRelationVocabulary` takes koine's address alone, `loadRelationRegistry` takes
the mapping's address as well. The only copy here is the test snapshot under `schemas/src/fixtures/`
(reachable as `@agora/schemas/fixtures`, never from the library surface): koine's vocabulary, held to
koine by a drift test, and a sample mapping. A second authored copy is how the registry forks.
