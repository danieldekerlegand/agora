# agora — the runtime commons. `make check` runs every area's gate.
#
# Two toolchains (see README "Stack"): uv/Python for provider-router, npm workspaces /
# TypeScript for everything else. Each area's gate is a target here, so a story that touches
# one area runs one target; CI runs `check`.

PY_DIR := provider-router
# Run uv from inside the area: ruff, mypy and pytest all read their config from the
# nearest pyproject.toml, so `uv --project <dir>` alone would leave them unconfigured.
UV     := cd $(PY_DIR) && uv
# The trainer is the second Python area (KFT `finetune` capability), distinct from the
# provider-router per ADR-0001 decision 1 — its own package, its own gate.
TRAINER_DIR := trainer
UV_TRAINER  := cd $(TRAINER_DIR) && uv
# npm workspace selectors for the TS areas.
TS_AREAS := schemas clients/sdk registry resolver console examples/participant-starter \
            examples/local-inference examples/studio-demo

# The interchange artifact names — the shared list BOTH validators expose
# (schemas/src/validator.ts ARTIFACT_SCHEMAS ⇔ artifact_validator.py). legacy's
# conformance.yml looped the first five through each ecosystem's validator CLI;
# `check-conformance` below absorbs that loop as a `make check` step. finetune-job
# (KFT §3, agora:41) joins the same loop so a regression in either validator or its
# fixture turns `make check` red too. Their golden fixtures live off the
# @agora/schemas library surface, beside the vitest/pytest conformance suites.
ARTIFACTS := grounding-pack canonical-world-export entity-grounding-snapshot canonical-graph-export dataset-jsonl-header finetune-job
FIXTURES  := $(CURDIR)/schemas/src/conformance/fixtures

# Several gates below run `node <file>.ts` and lean on type stripping, a Node 22 feature
# (package.json's "engines" says >=22; CI pins 22). On an older node the first one dies
# ERR_UNKNOWN_FILE_EXTENSION ".ts" — a toolchain absence wearing a source error's clothes,
# naming a source file and no Node version. This wrapper locates a Node 22+ the way
# check-router-erl locates OTP (for the recipe only, activating nothing), and when it cannot,
# fails with a message that names the real requirement. Absolute, so a recipe that cd's still
# finds it.
NODE := $(CURDIR)/scripts/with-node22.sh node

# The same for npm, and for the same reason: the whole TypeScript side is `"engines": >=22`, and
# the workspace tests SPAWN `node <file>.ts` children (the examples' "runs as written, no build
# step" promise), which inherit the interpreter running vitest. Routing npm through the wrapper
# makes `process.execPath` inside a test a Node 22 too, so the gate cannot pass the pins and then
# die on a strip-loader child.
NPM := $(CURDIR)/scripts/with-node22.sh npm

.PHONY: help install install-py install-trainer install-ts check check-provider-router \
        check-router-erl check-trainer check-ts \
        check-schemas check-koine-pins check-gated-ships check-clients check-examples check-registry check-resolver check-console \
        check-knowledge check-grants check-studio check-service-http \
        check-conformance check-translation check-tasklist-categories build fmt clean

# The Erlang provider-router (agora:80, ADR-0004) — supersedes provider-router/ (agora:50).
ROUTER_ERL_DIR := provider-router-erl

help:  ## List the available targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN{FS=":.*?## "}{printf "  %-24s %s\n", $$1, $$2}'

install: install-py install-trainer install-ts  ## Install every area's dependencies

install-py:  ## Install the provider-router's Python deps
	$(UV) sync --extra dev --extra litellm

install-trainer:  ## Install the trainer's Python deps
	$(UV_TRAINER) sync --extra dev

install-ts:  ## Install the TypeScript workspace deps
	$(NPM) install

check: check-tasklist-categories check-koine-pins check-gated-ships check-provider-router check-router-erl check-trainer check-ts check-pages check-path-index check-conformance check-translation  ## Run every area's gate (what CI runs)

# --- provider-router (Python / uv) ---
# Superseded by provider-router-erl (see below), and kept green: it is the executable
# specification the Erlang router's conformance suite is judged against.
check-provider-router: install-py  ## Gate: the superseded Python provider-router (lint + typecheck + test)
	$(UV) run ruff check .
	$(UV) run ruff format --check .
	$(UV) run mypy
	$(UV) run pytest -q

# --- provider-router-erl (Erlang/OTP — rebar3) ---
# THE ROUTER'S GATE. The Erlang provider-router is canonical (agora:80, ADR-0004) and the
# Python one above is superseded; this target runs the byte-for-byte conformance suite that
# holds the two to the same external contract until the cutover completes. Skipped (not
# failed) when the Erlang toolchain is absent, mirroring check-path-index / check-translation's
# native-optional convention: a rebar3-less host still passes `make check` and the Rust/TS
# gates cover their own areas. When the toolchain is present it runs the full gate — compile,
# dialyzer, eunit, ct — so the byte-for-byte contract is verified everywhere Erlang is built.
#
# The gate needs BOTH halves: rebar3 AND an OTP runtime. rebar3 is itself an escript, so a host
# carrying rebar3 without OTP does not skip — it dies `env: escript: No such file or directory`,
# reporting a toolchain absence as a hard failure. Hence the guard tests escript too.
# CLAUDE.md's documented install puts OTP under the user's own tool manager and deliberately
# does NOT activate it (the PATH export is per-shell), so before giving up we ask mise where it
# is and prepend that bin dir for this recipe only — locating the toolchain, never activating it.
check-router-erl:  ## Gate: THE provider-router — Erlang (rebar3 compile + dialyzer + eunit + ct)
	@if ! command -v escript >/dev/null 2>&1 && command -v mise >/dev/null 2>&1; then \
		otp="$$(mise where erlang 2>/dev/null || mise where erlang@27 2>/dev/null)"; \
		if [ -n "$$otp" ] && [ -x "$$otp/bin/escript" ]; then \
			PATH="$$otp/bin:$$PATH"; export PATH; \
			echo "using the un-activated OTP at $$otp (see CLAUDE.md)"; \
		fi; \
	fi; \
	if command -v rebar3 >/dev/null 2>&1 && command -v escript >/dev/null 2>&1; then \
		echo "rebar3 compile + dialyzer + eunit + ct (provider-router-erl)"; \
		cd $(ROUTER_ERL_DIR) && rebar3 compile && rebar3 dialyzer && rebar3 eunit && rebar3 ct; \
	else \
		echo "Erlang/OTP toolchain not found (needs BOTH rebar3 and escript) — skipping the Erlang provider-router gate (agora:80; see CLAUDE.md for the mise install)"; \
	fi

# --- trainer (Python / uv) — the general KFT `finetune` capability ---
check-trainer: install-trainer  ## Gate: lint + typecheck + test the trainer
	$(UV_TRAINER) run ruff check .
	$(UV_TRAINER) run ruff format --check .
	$(UV_TRAINER) run mypy
	$(UV_TRAINER) run pytest -q

# --- TypeScript areas (npm workspaces) ---
# The whole workspace at once: one install, one lint pass, then per-package typecheck+test.
check-ts: install-ts  ## Gate: lint + typecheck + test every TypeScript area
	$(NPM) run lint
	$(NPM) run typecheck
	$(NPM) run test

# The UI tests run in jsdom under Node, so they pass for a page that no browser can load. This opens
# the console and Studio in Chrome, from the dev server and from a production build. With no Chrome
# it says so and only builds them.
.PHONY: check-pages
check-pages: install-ts  ## Gate: the console, Studio and its demo build and open in a real browser
	@$(NODE) scripts/check-pages.mjs

# --- conformance CLI smoke (both ecosystems) ---
# legacy/.github/workflows/conformance.yml L25-30 & L44-49 looped every artifact name
# through BOTH validator CLIs (Node ajv + Python jsonschema) so a regression in either
# validator or any golden fixture turned the gate red. Absorbed here as a `make check`
# step: the conformance can never ship drift agora does not catch in itself — legacy's
# self-gating "first gate" property, now enforced from inside the runtime commons.
# The vitest (schemas) and pytest (provider-router) conformance suites already run under
# check-ts / check-provider-router; this adds the runnable-CLI half in both ecosystems.
check-conformance: install-ts install-py  ## Gate: CLI-smoke every artifact through both validators
	@set -e; for name in $(ARTIFACTS); do \
	  echo "conformance smoke (ts):     $$name"; \
	  $(NODE) schemas/src/validate.ts "$$name" "$(FIXTURES)/$$name.json"; \
	done
	@set -e; cd $(PY_DIR); for name in $(ARTIFACTS); do \
	  echo "conformance smoke (python): $$name"; \
	  uv run python -m agora_provider_router.artifact_validator "$$name" "$(FIXTURES)/$$name.json"; \
	done

# Per-area gates, for a story that touches exactly one package.
check-schemas: check-koine-pins check-gated-ships  ## Gate: the shared schemas package only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/schemas

# The koine pin drift gate (agora:70): agora's SPEC_VERSIONS vs koine's own `**Spec version:**`
# headers. The three cross-language pin assertions compare agora to ITSELF and so cannot catch all
# four constants agreeing on a version koine left behind — this catches exactly that. It needs no
# npm install (node builtins only), and it is native-optional in the same spirit as
# check-path-index / check-router-erl, except the missing piece is koine rather than a toolchain:
# with no koine sibling it prints a loud SKIPPED notice and exits 0, never a silent pass. The
# vitest beside the module (schemas/src/conformance/koine-pin-drift.test.ts) runs the same
# comparison under check-ts, so `make check` enforces it whether or not this step is reached.
.PHONY: check-koine-pins
check-koine-pins:  ## Gate: agora's koine spec pins vs koine's own spec headers
	@$(NODE) schemas/src/conformance/koine-pin-drift.ts

# The gated-ship report (agora:82): what became of the koine gates agora's own tasklists declared.
# The pin gate above catches a VERSION that outran koine; this catches a CLAUSE that was never
# written — `55-kcs-observability-rewrite` said "gated on the ratified koine extension" and shipped
# the vocabulary anyway, and nothing noticed for weeks. It REPORTS a surface that shipped ahead
# (loudly, exit 0 — shipping ahead is sometimes right); it FAILS only on a disclosure defect: an
# undisclosed gated ship, or a register entry koine's own text no longer supports. Node builtins
# only, same koine lookup and same loud SKIPPED behaviour as check-koine-pins. The vitest beside
# the module runs the same audit under check-ts.
.PHONY: check-gated-ships
check-gated-ships:  ## Gate: koine gates agora's tasklists declared, vs koine's own documents
	@$(NODE) schemas/src/conformance/gated-ship-report.ts

# The tasklist-category guard (agora:900 US-2 wired it in; it was written, documented and then
# run by nothing — the one outcome US-1 said was wrong for a governance check). Two checks with
# different teeth: COVERAGE is a hard failure, because an active tasklist with no `category`
# lands outside the execution-order rule silently, which is the only way this guard can be wrong
# without saying so. The FEATURE GATE is reported and exits 0 — the decision to run feature work
# while a fix is outstanding belongs to the operator, and `--strict` is there for a CI job that
# wants it enforced. Node builtins only; reads tasks/chief/ from the repo root.
.PHONY: check-tasklist-categories
check-tasklist-categories:  ## Gate: every active tasklist declares its kind (fix|unblock|replace|feature)
	@node scripts/check-tasklist-categories.mjs

check-clients:  ## Gate: the client SDK only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/sdk
# The examples (examples/) — consumers of the published SDK, so they are their own area: the
# starter's test starts it, fetches its AgentCard and dials it on the wire, and the thin
# local-inference cast's tests do the same over both A2A and MCP. One target, because they make
# one promise together — the published surface is enough to become a participant.
check-examples:  ## Gate: the examples only (participant starter, the thin local-inference cast, the Studio demo)
	@$(MAKE) --no-print-directory ts-area \
		PKG="@agora/example-participant-starter @agora/example-local-inference @agora/example-studio-demo"
check-registry: check-path-index  ## Gate: the registry only (TS gate + the Rust path-index crate)
	@$(MAKE) --no-print-directory ts-area PKG=@agora/registry

# The Rust path-index engine behind CapabilityRegistry.path(). Skipped (not failed) when the Rust
# toolchain is absent: the TS shim falls back to the pure-TypeScript path, so a Rust-less host still
# builds and passes the TS gate (source-first / native-optional, US-5).
.PHONY: check-path-index
check-path-index:  ## Gate: the Rust path-index crate (cargo test + clippy)
	@if command -v cargo >/dev/null 2>&1; then \
		echo "cargo test + clippy (registry/path-index)"; \
		cd registry/path-index && cargo test && cargo clippy --all-targets -- -D warnings; \
	else \
		echo "cargo not found — skipping path-index Rust gate (TS fallback covers it)"; \
	fi
check-resolver:  ## Gate: the resolver only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/resolver
# The services' shared node:http plumbing (agora:900 US-2). Transport only — a port out of an
# env var, a JSON body in, a JSON body out — and private, because it carries no protocol: the
# published surface is still @agora/sdk and @agora/schemas alone.
check-service-http:  ## Gate: the shared service HTTP plumbing only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/service-http
check-knowledge:  ## Gate: the KGP knowledge-sync bridge only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/knowledge
# The KCB §5 grant issuer — the issuance half of the grants the router and the trainer already
# enforce. Its own area because it is a control-plane service in its own right: it mints and
# publishes verification material, and stands in nobody's path.
check-grants:  ## Gate: the KCB §5 capability-grant issuer only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/grants
check-console: check-pages  ## Gate: the console only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/console

# The KCS-over-live-links evidence (agora:76) — the committed artifact koine's ratification
# gates cite: which participants listened, which were delta-N recordings, what each encoded
# pressure test concluded, content-addressed over the lot. Regeneration is ONE command, named
# inside the file itself, and the staleness check is the same command with --check (which
# console/src/live/evidence.test.ts already runs under check-console, so a stale artifact is a
# red gate rather than a note). Per ADR-0001 it writes inside agora only — koine reads it.
.PHONY: kcs-evidence check-kcs-evidence
kcs-evidence:  ## Regenerate console/evidence/kcs-live-run.json (runs the encoded suite over live links)
	$(NODE) console/src/live/evidence.ts
check-kcs-evidence:  ## Gate: the committed live-run evidence still describes what the suite does
	$(NODE) console/src/live/evidence.ts --check
# The KGP §4.1 projection round-trip evidence (agora:84) — the committed artifact koine's KGP
# ratification gate cites: which packs were round-tripped, through which of the three encodings,
# and what each one concluded (lossless, every claim id re-derived per §3, the §7 axes intact).
# Regeneration is ONE command, named inside the file itself, and the staleness check is the same
# command with --check (which knowledge/src/evidence.test.ts already runs under check-knowledge,
# so a stale artifact is a red gate rather than a note). ADR-0001: it writes inside agora only.
.PHONY: kgp-roundtrip-evidence check-kgp-roundtrip-evidence
kgp-roundtrip-evidence:  ## Regenerate knowledge/evidence/kgp-projection-roundtrip.json
	$(NODE) knowledge/src/evidence.ts
check-kgp-roundtrip-evidence:  ## Gate: the committed §4.1 round-trip evidence is still current
	$(NODE) knowledge/src/evidence.ts --check
# Agora Studio — the topology/observability UI. Its own area, not a second console: the console
# runs authored scenarios, Studio observes a fabric that is already running (ADR-0001 decision 7
# binds both — observer, never hub).
check-studio: check-pages  ## Gate: Agora Studio only
	@$(MAKE) --no-print-directory ts-area PKG=@agora/studio

# Studio over a made-up fabric. Studio ships with no cast, so the cast lives with the example.
.PHONY: studio-demo
studio-demo: install-ts  ## Build the Studio demo page (sample data) and serve it on http://127.0.0.1:4173
	$(NPM) run build -w @agora/example-studio-demo
	$(NPM) run preview -w @agora/example-studio-demo -- --host 127.0.0.1 --strictPort

# --- translation (Rust — cargo workspace) ---
# The native core (US-1), plus the wasm (US-4) and PyO3 (US-5) binding steps, which
# skip cleanly until their crates land. Needs the Rust toolchain (cargo); no install-*.
check-translation:  ## Gate: build + clippy + test the Rust translation engine
	translation/check.sh

.PHONY: ts-area
ts-area: install-ts
	$(NPM) run lint
	$(NPM) run typecheck $(addprefix -w ,$(PKG))
	$(NPM) run test $(addprefix -w ,$(PKG))

build: install  ## Produce the distributable artifacts (SDK + schemas dists, console and Studio demo bundles, router + trainer wheels)
	$(NPM) run build
	$(UV) build
	$(UV_TRAINER) build

# --- the publishable TypeScript surface ---
# @agora/sdk and its one dependency @agora/schemas are the ONLY packages that leave this repo.
# In-tree the workspace is source-first (`exports` → `src/index.ts`, tsc emits nothing), but an
# out-of-tree consumer cannot compile our TypeScript, so publishing means emitting `dist/` (JS +
# declarations) and letting `publishConfig.exports` repoint the published tarball at it.
#
# Its own target rather than only `make build`, which also bundles the console and builds the
# Python wheels. The SDK's publish path must not wait on those.
.PHONY: build-sdk publish-dry-run
build-sdk: install-ts  ## Emit + stage the publishable @agora/sdk and @agora/schemas packages
	$(NPM) run build -w @agora/schemas -w @agora/sdk
	node scripts/stage-publish.mjs

publish-dry-run: build-sdk  ## Show exactly what `npm publish` would ship for the SDK and its dependency
	$(NPM) publish --dry-run ./schemas/.publish ./clients/sdk/.publish

# The dead-code sweep (agora:900) — the SEARCH behind docs/reference/dead-code-inventory.md.
# Deliberately NOT a step of `check`: every section it prints has legitimate inhabitants (OTP
# behaviour callbacks, the deliberately duplicated Python router, an export a consumer outside
# this tree calls), so a red build over any of them would be wrong. It is a report you re-run
# before deleting anything, so nobody deletes on memory.
.PHONY: dead-code-sweep
dead-code-sweep:  ## Report unreferenced modules/symbols, duplicated implementations and unused deps
	node scripts/dead-code-sweep.mjs

fmt:  ## Auto-format the Python areas (the TS areas are lint-only)
	$(UV) run ruff format .
	$(UV) run ruff check --fix .
	$(UV_TRAINER) run ruff format .
	$(UV_TRAINER) run ruff check --fix .

clean:  ## Remove build output and installed deps
	rm -rf node_modules */node_modules clients/*/node_modules examples/*/node_modules console/dist \
		examples/studio-demo/dist \
		schemas/dist schemas/.publish clients/sdk/dist clients/sdk/.publish \
		$(PY_DIR)/dist $(PY_DIR)/.venv $(TRAINER_DIR)/dist $(TRAINER_DIR)/.venv
