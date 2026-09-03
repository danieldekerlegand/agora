# Project context for Chief agents

`agora` is the **runtime commons** — sibling to `../koine` (koine specifies, agora implements).

**`CLAUDE.md` is the one home for everything below.** Read it and `README.md` first. This file
carries only what is specific to the Chief loop; anything a Chief agent needs about the tree —
the quality-gate table, the stack, the layout, the koine pin rules — is in `CLAUDE.md`, and is
deliberately not restated here.

The contracts live in koine: `specs/` and
`decisions/ADR-0001-control-plane-topology.md`, public at
<https://github.com/danieldekerlegand/koine>.

## Quality checks (loop step 5 — how to verify a story)

Run the gate for the area you touched; `make check` if you touched more than one. The full
area-to-gate table is in **`CLAUDE.md` → "Quality gates"**, and `make help` is authoritative.
Two things that table says and that a Chief run must not miss:

- `make check` is what CI and `.chief/verify.sh` run. Only mark a story done on a green one.
- **The Erlang gate can SKIP.** `make check-router-erl` exits 0 and says so when neither
  `rebar3` nor `escript` is reachable. A run that skipped it has not checked the canonical
  router — report the skip rather than calling the suite green.

`.chief/verify.sh` also runs `node scripts/check-doc-links.mjs --ratchet --base main`, which
blocks a merge on a **regression** in dead documentation links, not on the standing count.

## Conventions

- Commits: `feat: [Story ID] - [Story Title]`, body ending with
  `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Tests sit next to their subject (`src/foo.test.ts`); the Python areas keep theirs in
  `provider-router/tests/` and `trainer/tests/`.
- Only work the tasklist the runtime PRD names.

---

> **Correction (2026-09-03) — this file was bootstrap-era and had drifted in five ways, each of
> which would have misled a fresh agent.** It is now a pointer rather than a second copy, which
> is why the corrections are recorded here instead of applied in place.
>
> 1. Its gate list named six areas. There are **twenty-two** `check-*` targets, and the areas it
>    omitted include `trainer/`, `grants/`, `knowledge/`, `studio/`, `service-http/`,
>    `translation/`, `examples/` and — the canonical router — `provider-router-erl/`.
> 2. *"Polyglot: Python (uv) for `provider-router/` only, TypeScript for every other area."*
>    False in three directions: `trainer/` is a second Python area, `provider-router-erl/` is
>    Erlang/OTP and is the canonical router, and `translation/` and `registry/path-index/` are
>    Rust.
> 3. *"the koine spec versions are pinned in `schemas/src/index.ts` (`SPEC_VERSIONS`) AND in
>    `provider-router/…/__init__.py` (`KCB_VERSION`) … bump both together."* The table is defined
>    in **`schemas/src/versions.ts`** (`index.ts` only re-exports it), and there are **four**
>    languages holding pins, not two: add `agora_trainer.KCB_VERSION` + `KFT_VERSION`,
>    `apr:kcb_version/0` in Erlang, and `KMI_VERSION` in `translation-core`. "Bump both" would
>    have left two of them red.
> 4. *"Two tasklists are staged behind this one (`tasks/chief/20-*`, `30-*`)."* Both merged; they
>    are in `tasks/chief/completed/`.
> 5. The koine links were `../koine/…` relative paths. koine is public; they are now a URL.
