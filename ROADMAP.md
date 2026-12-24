# agora — Roadmap

> The **runtime commons** of the neuro-symbolic fabric: reference implementations of koine's
> interchange contracts — a model gateway, a discovery registry, an identity resolver, a
> knowledge-sync bridge, a translation engine, a conformance console, and a general trainer —
> that any koine-conformant system can run, self-host, or judge itself against. North star:
> *koine specifies, agora implements* — a thin shared commons where peers discover by capability
> and dial each other directly.

**Status:** Core surfaces implemented & gated (Chief bands `10`–`40` merged, 4/4); the mined "second act" (Phases A–H below) has **run** — B2, C, F, G and H complete; A 3/4 (the large-scale trainer tier needs a funded GPU); B 5/6 (the `req_llm` breadth evaluation was never authored); D 1/2 (`55` shipped its span vocabulary ahead of a koine clause); E a trigger-watch with 1 of 4 preconditions met · **Last updated:** 2026-09-11

> **Reconciled against the tree 2026-09-11.** `tasks/chief/completed/` holds **42** records — **41** merged (every `mergedToMain` an ancestor of `HEAD`), **1** retired by decision (`57-python-router-retirement`, 2026-09-10, no `mergedToMain` — superseded by `docs/archive/router-hand-built-behaviours.md` §5, the Phase E trigger-watch and `86`). `tasks/chief/` holds **0** active, **0** parked. *(Was 32 / 32 and 2 active, 1 parked on 2026-08-25.)*
>
> The phase rows below were re-marked against those records on **2026-09-11** (previous revision 2026-08-18). A portfolio-wide
> audit on 2026-08-25 found every roadmap here **understating** what shipped and none overstating it,
> so treat an unticked row as unverified rather than as open work. Nothing gates this file — that
> absence is the measured cause, and the drift rate is about a fortnight.

This is the single canonical roadmap for agora. It is the first consolidated roadmap for the
repo, synthesized from the README, `DESIGN.md`, `CLAUDE.md`, the `docs/` decision records, and the
four completed Chief tasklists. Component-level detail stays in each area's `README.md` and in the
reference docs linked below.

---

## Vision & Scope

agora is the **runtime half** of the koine/agora split: koine is specification-only (contracts +
ADRs, no code), and agora is where those contracts become running services. It exists so that *N*
AI systems avoid the *N²* problem — instead of hand-wiring a bridge between every pair, each
participant learns *one* set of conventions, advertises a capability manifest, and is discovered
and dialed directly.

The organizing principles (all downstream of koine **ADR-0001**):

- **Addresses, not proxies.** The registry is a phone book, not a switchboard; traffic never flows
  through agora.
- **Capability, never caller.** Nothing in the tree names a project as a literal — a participant is
  whatever publishes a KCB manifest; the cast is learned at runtime from data.
- **Always completes.** The provider-router's fallback ladder ends in a deterministic zero-spend
  tier, so a fresh install answers immediately and spends nothing.
- **Proof over promises.** The conformance console asserts guarantees against the *real*
  connections between services.

**In scope:** reference runtimes for the koine contracts (KINP · KGP · KCB · KMI · KCS · KFT), the
shared schemas/SDK, and the build-vs-adopt integrations that keep those runtimes standing on
established tools (LiteLLM, OpenTimelineIO, the W3C Reconciliation API). **Out of scope:** the
contracts themselves (they live in koine — propose changes there, never fork a copy) and any
project-specific, specialized provider (those run in each project's own repo and join the bus).

## Current State

Every component named in the README ships as a buildable unit with its own quality gate, wired
into `make check` (what CI runs):

- **provider-router** — the OpenAI-compatible model gateway implementing the "sacred ladder"
  (paid → mlx-serve → local → deterministic placeholder), per modality, with cost estimation and
  budget-ceiling enforcement. **Two implementations, one contract:** `provider-router-erl/`
  (Erlang/OTP, cowboy) is the **canonical** deploy target (ADR-0004); `provider-router/` (Python,
  FastAPI) stays in the tree as the **executable specification** the Erlang app is judged against
  byte-for-byte (`apr_conformance_SUITE.erl`).
- **discovery registry** (`registry/`, TS) — KCB `find`-returns-an-**address**, cost-ranked,
  cross-plane path-finding; never relays traffic.
- **identity resolver** (`resolver/`, TS) — KINP `resolve` (firewall-aware merge, never crosses
  `based_on`) + `reconcile` (W3C Reconciliation API + auto-apply/review-queue policy).
- **knowledge sync** (`knowledge/`, TS) — the KGP data-plane bridge: admit any producer's claims,
  gate on relation vocabulary + license/egress/dialect, deliver a content-addressed grounding pack.
- **translation engine** (`translation/`, Rust) — one core, several front-ends (WASM, native Python
  binding, HTTP), with OpenTimelineIO as the canonical media-timeline model under the koine layer.
- **conformance console** (`console/`, TS + React) — a KCS scenario runner + 3-panel UI over the
  real MCP/A2A links; content-addressed, archivable reports.
- **trainer** (`trainer/`, Python) — the **general** KFT `finetune` capability (specialized
  finetuners run as their own services; the registry disambiguates).
- **client SDK + starter** (`clients/sdk/` + `examples/participant-starter/`, TS) — `@agora/sdk`,
  the one publishable surface, plus the ~20-line copy-and-run participant.
- **schemas** (`schemas/`, TS) — `@agora/schemas`, shared manifest schemas / protocol types; the
  koine spec versions are pinned once here and asserted across every language gate.

**Chief program:** 42 records — **41 merged**, **1 retired** (`57`), **0 active** (measured 2026-09-11). The US-AG1–4 bootstrap and bands `10`–`40` built the core; `41`–`86` are the second act below; `900`/`901` are the dead-code and docs sweeps. ~~4/4 built-program tasklists merged (`10`, `20`, `30`, `40`); 19 proposed forward tasklists authored (`tasks/chief/*.json`, `passes:false`, unrun) — pending a run, not merged, of which 1 parked.~~ *(stale since 2026-08-25 — every one of them ran.)*

---

## Milestones

One list, everything: shipped, in-progress, and planned. Two axes run through agora — a
**contract-coverage** axis (a running surface for each koine spec) and a **build-vs-adopt /
platform** axis (the Chief-driven work that stands those surfaces on established tools) — so the
shipped work is shown as those two tracks; the mined-but-unbuilt "second act" follows as Phases
`A`–`H`, and the **Ongoing** and **Loose wishlist** blocks close it out. Status legend:
**✅ complete/merged · 🚧 partial / in-progress / cutover-blocked · ⬜ planned**. The Tasklist column
is the Chief tasklist that delivered a row (✅ merged), the pre-Chief bootstrap program that did
(US-AG1–4), or the *(proposed)* tasklist that would.

> The completed Chief bands are `10`–`40` (4/4 merged); the router/registry/resolver surfaces
> predate that program and were built by the **US-AG1–4 bootstrap** (see `progress.txt`), which
> has no completed `NN-*.json` record of its own. Proposed second-act tasklists are numbered
> `chief/41`, `chief/50`–`57` (Phases A–F; `58` retired as subsumed by `70`), `chief/60`–`66` (Phase G — Agora Studio),
> `chief/67`–`68` (Phase H — trust & hardening), and `chief/69`–`72` (Phase B correction + Phase B2
> verified-defect closure), chosen to not collide with the merged bands or the cross-repo
> `agora:80`/`agora:90` references in `CLAUDE.md` / `trainer/README.md`.

### Chief build program (bands 10–40) — ✅ complete (4/4 merged)

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | Leaf gateway on LiteLLM — spike + dispatch adapter behind `AGORA_LITELLM=1`; **NO-GO** on retiring the dual router (US-1/2/3) | `10-litellm-leaf-gateway` |
| ✅ | Client SDK & adoption — `@agora/sdk` stable enumerated API + the ~20-line participant starter + quickstart (US-1/2/3) | `20-client-sdk-and-starter` |
| ✅ | Translation on OpenTimelineIO — OTIO adapters, additive koine layer preserved (US-1/2), after `koine:10-kmi-adopt-otio` | `30-translation-otio` |
| ✅ | Fabric data-plane bridges — KGP knowledge sync, KFT dataset bridge (by-reference → trainer/lugh), KINP resolution + grounding-pack ingest, KCB producer surfaces (US-1/2/3/4), after `koine:40-fabric-producer-contracts` | `40-fabric-data-plane-bridges` |

### Contract-coverage surfaces — a runtime per koine spec — ✅ (telemetry + finetune + cutover tails 🚧; the DR-7/DR-8 encodings ✅ as of 2026-09-12; KCB 0.5.0 ⬜)

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | **KCB** capability-bus — `registry/` discovery (addresses, cost-ranked, cross-plane paths) + `@agora/sdk` projection | US-AG1–4 (bootstrap) |
| ✅ | **KINP** identity — `resolver/` `resolve` (identity firewall) + `reconcile` (W3C API + review policy) | US-AG1–4 (bootstrap) |
| ✅ | **KGP** grounding-pack — `knowledge/` data-plane bridge (admit claims → deliver pack, egress-gated) | `40-fabric-data-plane-bridges` |
| ✅ | **KMI** media-interchange — `translation/` engine over OpenTimelineIO, additive koine layer preserved | `30-translation-otio` |
| ✅ | Model gateway (leaf) — `provider-router-erl/` **canonical** (ADR-0004) + `provider-router/` as byte-for-byte spec-of-record | US-AG1–4 + ADR-0004 |
| ✅ | **KCS** conformance — `console/` scenario runner + UI; data plane covered, and the control-plane exchange-record reader now reads **ratified koine text**. **Phase D has run** (`55` `9ec7350`, `56` `ce365c4`) and shipped `spans.ts` **ahead of a koine clause** — `make check-gated-ships` reported `55` SHIPPED AHEAD on every run, and the proposal that would close it was [`docs/reference/koine-adr-kcs-emitted-telemetry.md`](docs/reference/koine-adr-kcs-emitted-telemetry.md) (`82`). **koine FOLDED that proposal on 2026-09-12** — KCS **0.4.0** publishes §9, the exchange record, together with §5.1, the evidence-precedence rule that makes it safe — and `910` **rewrote the surface against the ratified text** rather than re-verdicting a register over an unchanged reader. What moved: `spans.ts` → `console/src/kcs/exchange.ts` (§9(b)'s record — the `{name, version}` capability pair, `callee`, `refs`, `trace`, `ceiling`/`spend` with §9(c)'s stated unit — plus §9(d)'s CLOSED four-token `status` and §9(e)'s *tier is the provenance trust tier* rule, which this tree's own sample emitters broke by carrying KCB price tokens (`free`, `paid`) and ladder rungs (`local-model`) in that field) and `console/src/kcs/evidence.ts` (§5.1, whose ordering `assertions.ts` had **backwards** — it read an attributed record first and fell back to the runner's own observation, where §5.1(a) says a direct observation outranks a record *always*). §5.1(b) also moved one assertion: a record binds on the facts it states, never on log adjacency, so `kcs:cross-owner-posture`'s ceiling assertion moved off the subscribe leg that transported the record and onto the invoke leg it is about. The same change advanced the KCS pin 0.3.0 → 0.4.0, deleted its `DECLARED_LAGS` entry, and re-verdicted `55` `ratified` — not deleted, which measurably fails the same tasklist again as `undisclosed` | closed by Phase D **+ koine folding the emitted-telemetry clause**, rewritten in `chief/910` |
| ✅ | **KCS encodings of koine's scenarios** — every `koine/scenarios/*.md` encoded under `console/src/kcs/scenarios/`, `coverage.test.ts` holding set-equality with koine's directory, run over live links with delta-N stand-ins and committed as `console/evidence/kcs-live-run.json` (`partial-live`) — the artefact koine's ratification gate reads | `75-encode-scenarios-as-kcs` *(merged `f853240`)* · `76-run-kcs-over-live-links` *(merged `f32508e`)* |
| ✅ | **KGP §4.1 projection + round-trip fixture** — the emitter (`77`), then the reader, rule 2 re-derived from the recovered graph, four packs × three encodings and a mutation test per encoding (`84`); koine read it at `af5b7dd` to promote KGP 0.5.2 | `77-kgp-projection-and-roundtrip-fixture` *(merged `85eb207`)* · `84-kgp-projection-reader-and-roundtrip` *(merged `af5b7dd`)* |
| ✅ | **KGP manifest-less pack rejection** — `resolver/src/grounding.ts` refuses a projection that arrives without its manifest (*"not a unit of transfer (KGP §2)"*) | `78-manifestless-pack-rejection` *(merged `b1a3361`)* |
| ✅ | **KFT semantic admission** — the §3.1 `modality × method` gate (FT-F) runs only over a schema-valid job, beside the §4.2/§4.3 `{data ∪ base}` aggregation (FT-B) and the inline-header checks (FT-N…P) in `trainer/`'s `admission.py` / `bridge.py` | `79-finetune-semantic-admission` *(merged `d6d92bc`)* |
| ✅ | **KCB §4.3 autonomy posture** — `trainer/`'s `finetune` declares its `effect`, `registry/` projects the declaration onto a match without ranking on it, and `/invoke` refuses an unadmitted class `refused-policy` (see `schemas/src/versions.ts`'s KCB row) | `80-autonomy-posture-enforcement` *(merged `05a837d`)* |
| ⬜ | **The koine pins — four HELD, two CLOSED** (re-read 2026-09-12; the KCS row closed later that day, the KFT and KGP rows the day after; **re-read again 2026-11-11 at koine `5909ce9`**). **2026-11-11:** koine's 2026-10-31 publications turned `check-koine-pins` red on `main` (KGP 0.6.0 vs 0.7.0; the KCB lag declared against 0.5.8 while koine states 0.5.9), along with the `provenance.schema.json` mirror. The catch-up branch re-copied that schema into both vendored copies through `regen-koine-schemas.mjs` (which now writes the trainer's copy too), found **KGP 0.6.1** (§7.1.1, `provenance.reproduction`) already met and pinned it with data cases both validators replay (`schemas/src/conformance/cases/kgp-reproduction.json`), and **held KGP at 0.6.0 against 0.7.0** — the licence-class fold (INT-8) needs the policy file's class set, a multi-class classifier in TypeScript and Python and `kgp:holdsLicenseClass`, none of which this tree has; its `DECLARED_LAGS` entry names each by file and symbol. KCB was re-read at 0.5.9 (§4.6, `invoke`'s optional `context` operand) and re-declared, not widened. **The KGP 0.7.0 lag is unowned and needs a tasklist.** *The rest of this row is the 2026-09-13 record, when KGP 0.7.0 did not exist and three rows were held (KINP, KMI, KCB); the count today is the four above.* On one day koine published a revision of every spec this tree pins — KINP 0.5.0 (the run-activity fold), KGP 0.6.0 (the argument-type fold), KMI 0.3.6/0.3.7/0.3.8, KFT 0.8.0 (`audio-text-to-text`), KCS 0.4.0 (§9 + §5.1) and KCB 0.5.1…0.5.8 — and agora implemented none of them. **Three are no longer among them.** `910` built KCS §9's exchange record and §5.1's precedence rule against the ratified text, advanced that pin 0.3.0 → 0.4.0 and **deleted** its entry; the same branch then closed **KFT 0.8.0** the way the two 0.7.0 audio rows were closed — `audio-text-to-text` joined `agora_trainer.modality.MODALITIES` with its `knowledge + media` planes, its `audio/*` media type and its `lora`/`qlora` methods, and `manifest.availability` publishes it **`unavailable`** with the §8.1 grade on every method row, so a conformant audio-understanding job is refused **re-routably** instead of **terminally** at the vocabulary gate (koine's **AUD-5**, the one lag class that produces a *wrong answer*). agora runs no audio rung and neither row claims one. **KGP 0.6.0 closed the day after** — the argument-type fold (**INT-3**), and the one row whose lag decided BYTES rather than tolerated silence: `schemas/src/registry-schema.ts` now parses the `arg_types` column and carries it in `relationSignature`, `knowledge/src/claim.ts` selects rule 3 vs rule 5 from the registry's token and refuses every disagreement — a literal at an `id` position, a bare CURIE at a literal position, rule 5's `^^` form, and a position **nothing** types (`untyped-position`: no default, no fallback, and the value's own syntax is not evidence) — and the vendored registry snapshot was regenerated in the same change. The **three** that remain each carry a `DECLARED_LAGS` entry declared against that exact koine version, naming what is missing **in this tree** by file and symbol (`KINP_KINDS`; `translation/crates/core`'s legacy `analyzer:run/1a2b`; KCB's §7.2 reader obligation) and the change that deletes it — so three pins that would otherwise claim shapes this build does not have are three dated debts instead. **All three are unowned and need a tasklist each.** The oldest is the KCB one: 0.5.0 is a pre-1.0 minor, breaking under `isCompatibleKcbVersion`, and advancing without §7.2's new reader obligation would make every 0.4.x fixture and peer unreadable. koine records the downstream consequences as AG-1/AG-2 (`koine/docs/reference/fold-coordination-federation-versioning.md` §5.1). **This row is the OWNER of the pin half** (settled 2026-09-11): koine's Phase 2 *Memory substrate* row now points here for it, and names a second consumer — a different repo, a different lag, the standalone-manifest **shape** rather than the version — as owning the other half. Neither is koine's to fix, and the declared lag is the honest answer here until §7.2's new reader obligation is built. **`make check` was RED on `main` itself for exactly this reason, and is now GREEN on the branch that closed the last of it** — a `DECLARED_LAGS` entry greens the PIN gate and nothing else, by design, so the koine MIRRORS of the held rows stayed red until their rows closed. The three that remain own no mirror: nothing under `schemas/src/koine-schemas/` or `schemas/src/fixtures/` moved for KINP 0.5.0, KMI 0.3.6…0.3.8 or KCB 0.5.x, so the three open debts are dated declarations with no red gate behind them. **What the KFT close corrected, because it was measured rather than reasoned:** this row used to say the vendored `finetune-job.schema.json` carried *"two hunks, one per held row"* and that **closing either row alone does not green it**. That was wrong. The second hunk — the `<local-id>` respelling `ft-run/9f2a` → `ft-run.9f2a` (**KINP 0.5.0**) — is a `$defs.kinpId` **`description`** example sitting beside a byte-identical `pattern`: it admits no token and validates nothing differently, so carrying it with the enum advanced no claim, and closing **KFT alone** turned `check-trainer` green (435 passed) along with the schema mirror. A byte-identity mirror has as many owners as it has **load-bearing** hunks, which is not the same as as many as it has hunks. **The last koine-moved red is CLOSED:** `schemas/src/koine-fixture-drift.test.ts` was red because `registry/relations.tsv` gained an `arg_types` column (**KGP 0.6.0**), and the mirror was regenerated **by** the change that made a reader read it, never before. Measured rather than feared: no `claim` id this tree pins actually moved, because twenty-nine of koine's thirty-one published positions type `id` — the rule agora already applied to a bare string. What moved was the round-trip corpus, which had been **wrong**: `cine:reads` is typed `id|string` and the corpus was emitting integers, decimals, booleans and datetimes at it, which is INT-3's own defect. Those moved onto declared `fixture:` extension rows typed with the branch they exercise, the `^^` claim argument moved into a new `arg-types` corpus pack as something the gate REFUSES, and `knowledge/evidence/kgp-projection-roundtrip.json` was regenerated (15 round trips over 5 packs, 42/42 ids re-derived). The regenerator also stopped listing koine's domain files and now DISCOVERS them, which is how `relations/eval.tsv` had gone unmirrored while the drift gate passed. The second one closed on `910`: `console/src/kcs/scenarios/coverage.test.ts` was red because koine held 13 scenarios and agora encoded 12, and the missing one — `kft-audio-modalities.md`, koine's own **DR-14** — became encodable the moment the **KFT 0.8.0** row above closed, so the same branch encoded it as `kcs:audio-modalities` rather than leaving a gate red for a tasklist nobody had written. Refreshing a mirror ahead of its row would publish a schema admitting a token this build does not carry, which is precisely the failure the hold exists to prevent — which is why each of the three closes regenerated its mirror inside the change that earned it. **`make check` now exits 0**, so a branch is judged on a green baseline again rather than on introducing no regression against a red one. What KGP 0.6.0 does NOT close is koine's own downstream count for it: `kcs:worlds-to-fabric` still asserts nothing about `arg_types` (DR-7's shape on a third spec), which is a console encoding rather than a pin, is recorded unowned on both sides, and does not gate this row | `910-extend-the-two-encodings-that-predate-their-folds` (the KFT 0.8.0, `kft-audio-modalities` and KGP 0.6.0 closes) |
| ✅ | **Extend the two KCS encodings koine’s re-runs found predating their folds** (`agora` owns it, settled 2026-09-11) — both are now extended, read at koine `bcc9c48` (2026-09-12). **DR-7** — `kcs:live-schema-mutation` asserts all thirteen F-rows of the folded text’s own conformance case: **16 assertions → 44** over 72 step outcomes, carried by **12 new predicates** in the `versioning.ts` extension chapter (17 there in total), with KCS §5 left a closed list of eighteen names — koine’s **V-8** estimated ten rows would need an extension and every one of the thirteen did. **DR-8** — `kcs:multi-authority` asserts the five KINP 0.4.0 clauses that had no encoded assertion at all (the weakest-link rule, `world_aligns_with`, §4.5’s fourth branch, domain-scoped convergence, §3.4’s non-federated commons and its collision rule) and KMI 0.3.5’s `license`/`egress` pair with the §7.1 clauses that read it: **13 assertions → 27** over 49 step outcomes, `authority.ts` **4 → 15** predicates. Twelve mutations prove the new assertions can fail — nine per fold surface plus three per invariant family — so every family either encoding carries now bites, bar one declared unreachable (a `resolve` step is answered by the local resolver, and an injury edits a fixture). **What HELD is part of the result:** rows whose clause is folded but whose enforcement half is open assert in the failing direction (§4.4’s **MT-3**), and KMI’s **MA-13** — folded upstream at 0.3.8, past this tree’s 0.3.5 pin — makes its predicate **refuse to decide** and say so, rather than assert past the pin. The live-run evidence was re-measured and did not move (`26/18/44`, 59%, `partial-live`): a fold changes what a peer says, not who is in the room. **No spec is promoted here and none is claimed** — an encoding is a precondition, the status change is the owner’s act upstream, and what is unblocked there is the machine-replayable re-run behind **KINP’s** only count (DR-8) and **KCB count (ii)** (DR-7). A third encoding has since acquired the same shape upstream — KGP 0.6.0 (2026-09-12) leaves `kcs:worlds-to-fabric` asserting nothing about `arg_types` — which is **not** this row and has no tasklist either side. **The same branch also encoded koine's THIRTEENTH pressure test**, which is not an extension but the other side of the same hazard: `kft-audio-modalities.md` arrived with **no** encoding (koine's **DR-14**, filed on the day the file landed) and turned `coverage.test.ts`'s set-equality red, and its own findings **AU-1…AU-6 are all open**. So `kcs:audio-modalities` asserts only what koine recorded as HELD — §4.2's egress union over a mixed-class paired corpus, §4.3's licence union and FT-B's base-model clause, FT-J's unsatisfiable pin, §3.4/FT-S's refusal of a gating fact in `hyperparams`, §8.1's two grades, §5.4's inheritance at publication and §6's telemetry — and names, per finding, the clause that makes the rest unassertable: **16 assertions over 32 step outcomes, 4 mutations, no console extension minted** (KFT's findings claim no gap in §5, so `kcs:resume-checkpoint`'s precedent holds). The live-run evidence moved for the first time in the branch and **downward**: 26/18/44 at 59% → **27/21/48 at 56%**, because a new scenario brings four slots and only one of them is in the committed cast. A ratio that only ever rises is a ratio nobody is measuring | `910-extend-the-two-encodings-that-predate-their-folds` |
| 🚧 | **KFT** fine-tune — `trainer/`'s **general** provider implements and gates every KFT surface, and now **trains** behind the §9 seam: one `modality × method` pair (`text-generation` × `dpo`) on the bound out-of-process engine `agora-reference-dpo`, inside a stated small envelope ([ADR-0001](docs/decisions/adr-0001-trainer-engine-out-of-process.md); `81`, `85`). Every other pair still refuses in a graded §8.1 code that says which gap it is, and the **large-scale tier** is the engine work that remains (Phase A) | closed by Phase A + `74-trainer-engine-or-honest-refusal` |

> **The general trainer trains the small end — and the refusal that remains says so.** `trainer/`
> is a complete KFT *provider* — admission (§3.1/FT-F), the normative §4.2 egress gate, §4.3
> licensing, FT-J placement, the §7 estimate and ceiling, §6 telemetry with a journal and
> `subscribe`, the §5.3 export matrix with §5.4 inheritance, §8 registration, FT-K selection — and
> behind the §9 engine seam it now runs **one** pair at **one** scale: `text-generation` × `dpo` on
> `agora-reference-dpo`, out of process (`python -m agora_trainer.reference_dpo`), inside a bound
> the capability publishes rather than implies — local tier, ≤ 100 gradient steps, ≤ 256 preference
> rows, ≤ 2048 tokens per response, ≤ 65 536 trained parameters (`agora_trainer.scale.SMALL_JOB`).
> agora still imports no training framework by decision
> ([ADR-0001](docs/decisions/adr-0001-trainer-engine-out-of-process.md)); the engine is a separate
> process behind a configured launcher, and a deployment that wires a larger one declares its own
> bound.
>
> Everything outside that pair and that bound still refuses, in a code that names *which* it is:
> `engine-not-configured` where no rung is wired (the manifest also advertises that modality
> `unavailable`), `out-of-scale` where a rung **is** wired and the job outruns its envelope — the
> report naming the axis that overran. Both are re-routable §8.1 `out-of-envelope` grades. Neither
> replays a recorded run: a fixture that reads as a completed training run is indistinguishable
> from success, and lugh's refusal codes name this provider as a destination. What the shipped
> engine does **not** do is written down gap by gap in
> [`docs/reference/reference-dpo-engine-gap.md`](docs/reference/reference-dpo-engine-gap.md).

> **Reality reconciliation.** The ecosystem overview still describes the "Rust data-translation
> engine + Erlang provider-router" as *in progress / planned*. That framing is **superseded**: both
> are in the tree and gated — the Rust translation engine landed OTIO (`chief/30`) and the Erlang
> router is the **canonical** implementation (ADR-0004). What actually remains is the *cutover tail*
> (Phase E) — retiring the Python router once deployments have moved — not building either surface.

### Phase A — KFT finetune completion — 🚧 in progress, 3/4 (scale: M)

Finish the fine-tuning capability: a standalone conformance validator for the job schema, the
trainer's still-404 output endpoints turned into a live stream, and an engine behind the §9 seam.
The second row was cross-repo — it could not close until an orchestrator-side KCB *client* replaced
the `Runner::Stub`, and that client is merged. The engine row is **split by scale**, because only
one of its two halves ever needed a GPU: the launcher and a bound small-scale engine are done, and
what is deferred is the large-scale tier, not the capability.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | ajv/jsonschema validator + conformance CI for `finetune-job.schema.json` (KFT §3); semantic admission (modality×method, egress) stays in the providers — ~~a named-but-unbuilt agora tasklist~~ built since as `79` (see the contract-coverage table) · S/M | `chief/41-finetune-job-validator` *(merged `694224e`)* |
| ✅ | Un-404 the trainer's real §6 telemetry stream / §5.3 export / §8 registry, driven by the orchestrator-side KCB finetune **client** that replaces `Runner::Stub` (discover → invoke → subscribe → issue `invoke:finetune` grants) · M, cross-repo | `chief/50-finetune-live-endpoints` *(merged `ea9d6c7`)* |
| ✅ | Give the general trainer an engine at the **small** scale: the out-of-process launcher behind `run_source`, one bound engine (`agora-reference-dpo`, `text-generation` × `dpo`, standard library only) wired into the shipped ladder, per-step records streamed back on the §6 journal, and a stated envelope (`agora_trainer.scale.SMALL_JOB`) the manifest publishes per method. A job inside it **runs**; a job past it refuses `out-of-scale`, naming the axis that overran — so the refusal narrowed rather than vanished ([ADR-0001](docs/decisions/adr-0001-trainer-engine-out-of-process.md); no training framework was added as a dependency) · L | `81-the-trainer-has-no-engine` + `85-a-small-job-gets-a-real-engine` *(merged `a972e40`, `42e2b2e`)* |
| ⬜ | The **large-scale** tier behind the same `run_source` seam: a maintained training image, a config derived from the job's `hyperparams` at transformer scale, and FT-J placement actually acted on (gaps 1, 2 and 5 of [the engine gap page](docs/reference/reference-dpo-engine-gap.md)) — which is what turns the remaining `modality × method` refusals into runs. **This** is the row that needs a funded GPU deployment; the deferral is scoped to it and no longer to the capability · L | *(unscheduled)* |

> **What the small-scale row deliberately did NOT attempt**, written down so the next reader does
> not re-derive the boundary:
>
> - **A maintained training image**, and with it gaps 1, 2 and 5 of the engine gap page. Binding a
>   real framework (TRL/transformers/PEFT, LLaMA-Factory, Unsloth) would be a **new dependency** of
>   the commons, which ADR-0001 rejects by name; spawning one out of process as an optional extra
>   would honour the process boundary but leave `make check` unable to verify a run without an
>   accelerator in CI, turning the demonstration into a skipped gate. It belongs to the large-scale
>   row, with the image and the credentials that make it checkable.
> - **GPU-scale hyperparameter derivation.** Gap 4: `hyperparams.lr` is read on the reference
>   engine's own parameter scale, so a job authored for a 3B transformer (`2e-4`) trains here and
>   barely moves. Deriving a portable config across scales is either an engine at that scale or a
>   **koine** clause — agora does not invent a portability table for a contract it does not own
>   (`CLAUDE.md`: propose contract changes as edits to koine). The hand-back is already written up
>   in [the engine gap page](docs/reference/reference-dpo-engine-gap.md) §4.
> - **A supervised (`sft`/`lora`/`qlora`) engine at the small end.** Same reason as the image: there
>   is nothing in agora's dependency set that trains, so this cannot be closed by *binding*, and
>   US-1's own terms forbid writing a training loop instead.
> - **Reading lugh's local-trainer envelope at runtime.** lugh is a sibling checkout, never a
>   dependency (`trainer/pyproject.toml` says so). Its envelope informed the numbers; it is a
>   reference point, not a source the bound is loaded from.

*Depends on:* the KFT contract (`koine/specs/fine-tuning.md`; the previously-cited `koine:20-kft-finetune-profile` stem never existed — koine's `chief/20` is `20-kgp-standards-alignment`, and the KFT profile is the spec itself). The cross-repo runtime the trainer's stream dials is now **merged**: the orchestrator-side client is `cuneiform:90-finetune-client` (merged, `Runner::Kcb`), and the specialized provider is **lugh** (`lugh:30-kft-provider-manifest`, merged) — the previously-cited `pinakes:90-finetune-provider` was never authored (pinakes `90` became `90-extract-lugh`; cuneiform `102-retarget-finetune-provider-to-lugh` records the retarget). `chief/50`'s `dependsOn` encodes both. Source: `trainer/README.md` follow-up table.

### Phase B — Provider-router adapter breadth — 🚧 5/6 — the `req_llm` breadth evaluation was never authored (scale: M)

Widen vendor coverage on the **canonical** path — the hand-written Rust `wire` codec the Erlang
router drives — and adopt a maintained price map as a *source of rates* underneath
`AGORA_PRICE_TABLE`. Vendor dispatch is **not** "the one thing the router punts on": it is agora's
own codec, and it is the broader of the two paths in this tree. All of this sits **below** the
transport boundary; every differentiator stays hand-built.

**Ordered around the sender, because breadth is worthless without one.** The rows below run
transport → record → codec → adopt-or-not → superseded-side parity → prices. That order is not
cosmetic: until `chief/73` US-1 the codec rendered eight `(vendor,modality)` pairs and the router
**sent none of them**, so every pair `chief/52` might have added would have reached the same
refusal the existing ones did. *Widening what a router renders has no observable effect until
something sends it* — `52` is breadth **on top of** a transport, never instead of one.

> ⚠️ **Correction (2026-08-11, restated 2026-08-13) — the canonical dispatch path is Rust, not
> LiteLLM.** The canonical Erlang router (ADR-0004) has **no LiteLLM code path**: nothing in
> `rebar.config`, no import, no dispatch. (`grep -ril litellm provider-router-erl/` does *not*
> return nothing, as this note previously claimed — it returns four files, six lines, every one a
> prose comment attributing something to the Python side or pointing at
> `docs/archive/litellm-dispatch-adapter.md`.) It covers **all seven** native-wire vendors — anthropic,
> gemini, replicate, elevenlabs, runway, luma, minimax — through the **Rust port program**
> `translation/crates/wire` (built by `build-translator.sh`, driven by `apr_translate.erl` as a
> supervised OS process: a *port, not a NIF*, so no third-party wire code can take down the node).
> LiteLLM lives only in the **superseded Python router**, behind `AGORA_LITELLM=1`, where it makes
> **3 of 7** vendors dialable (2 when this note was written; `chief/51` US-1 added runway video).
> So the canonical path is **ahead** of the borrowed one — 8
> `(vendor,modality)` pairs to 3 — and `chief/52`, not `chief/51`, is the vendor-breadth path of
> record. **The code is right**: LiteLLM cannot embed in the BEAM without a Python sidecar or a
> NIF, and either costs a differentiator — and **LiteLLM 1.82.7/1.82.8 were backdoored on PyPI in
> March 2026**, which is why the optional extra stays optional, pinned, and off. `chief/69` lands
> this correction across the docs.
>
> **Coverage is not dispatch.** The codec *renders* each vendor's native request; the *sender* is
> a separate concern, and it was missing — the shipped default returned `no live transport
> configured` and there was no HTTP client in `provider-router-erl/src/` at all. `chief/73` US-1 is
> that story and it has landed: `apr_transport.erl`, one TLS-verified POST over OTP's own `httpc`,
> returned by `apr_router:default_transport/0` and proven end to end by `apr_transport_SUITE`
> (`docs/explanation/canonical-router-transport-decision.md` §5 records why `httpc` over `req_llm`
> and `gun`). Widening what the router renders was work with no observable effect until then, which
> is why `73` sequenced ahead of `52`.
>
> **Read every count below as coverage unless it says dispatch.** The two are tabulated side by
> side in [§6 of the transport decision record](docs/explanation/canonical-router-transport-decision.md#6-coverage-is-not-dispatch--how-to-read-the-two-numbers),
> which also records why the `pending-adapter` / undialed-attempt degrade is the router **reporting
> honestly that it did not dial** and never evidence that it could — a suite asserting only "a
> response came back" passes identically either way, which is exactly how this sat unnoticed for
> two tasklists. `chief/73` US-2 closes that: `apr_router:dispatch_state/0` reports the router's own
> dispatch state and `apr_dispatch_state_tests.erl` asserts it, so "can it dial" is answerable from
> the suite rather than by reading source.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | **The sender — first, because nothing below it is observable without one.** A live transport for the canonical router: `apr_transport.erl`, one TLS-verified POST over OTP's own `httpc`, shipped as `apr_router:default_transport/0` (US-1); the wording correction that kept the gap invisible, coverage ≠ dispatch, plus `apr_router:dispatch_state/0` so the suite can answer "can it dial" (US-2); **image and speech dialed end to end at both of each one's vendors** (`apr_media_SUITE`), written down per modality in [the live matrix](docs/reference/live-modalities.md) so a consumer repo can check rather than assume — which is what unblocks formant's image-ladder consolidation and the D9 finetune routing claim (US-3) · M | `chief/73-canonical-router-live-transport` *(merged `562fe4b`)* |
| ✅ | **Correct the dispatch record** — the docs still read as if LiteLLM were the router's dispatch path; state that the canonical router has zero LiteLLM and renders via the Rust port program, record why the code is right (BEAM-embedding cost + the March 2026 PyPI backdoor), and record **`agentjido/req_llm`** as the untried option for canonical-side breadth · S | `chief/69-router-dispatch-record-correction` *(merged `199e072`)* |
| ✅ | Erlang/Rust `wire` codec widens past its 8 `(vendor,modality)` pairs (`translation/crates/wire/src/lib.rs`) — **the vendor-breadth path of record, and breadth *on top of* the transport above, not instead of it**: each new pair is only worth adding because `chief/73`'s sender exists to dial it, and its acceptance criteria should be provable against a real dial rather than against a rendered request nobody sends — **8 → 16 pairs** · M | `chief/52-wire-codec-vendor-breadth` *(merged `a6c9db7`, after `73`)* |
| 🚧 | **Evaluate `agentjido/req_llm` as the adopt half of the build-vs-adopt call** — 558★, Apache-2.0, **v1.20.0** (2026-08-10), **1,205 models / 21 provider integrations**, native BEAM, normalized tokens + USD cost (facts re-verified 2026-08-13). Judge it on the six criteria in [`docs/explanation/prior-art.md`](docs/explanation/prior-art.md#provider-router--an-openai-compatible-model-gateway): below the transport boundary, always-completes intact, `unpriced` never passes a ceiling, Elixir-in-a-rebar3-build, KCB manifest unchanged, maintainer pool. 21 maintained integrations against 7 hand-written codecs is the asymmetry that decides it · S — **Corrected 2026-09-11: this row was ticked and never ran.** No `75-req-llm-breadth-evaluation` was ever authored (the stem `75` went to `75-encode-scenarios-as-kcs`). `73` answered the **transport** half against these six questions and chose `httpc` ([transport decision §5](docs/explanation/canonical-router-transport-decision.md#5-the-client-otps-own-httpc--not-req_llm-not-gun)), and `52` hand-widened the codec — but the **breadth** call that §5 explicitly leaves open was never made, and `prior-art.md` still records `req_llm` as *unevaluated* | ~~`chief/75-req-llm-breadth-evaluation`~~ *(never authored — no tasklist owns the breadth half; transport half: `73`)* |
| ✅ | Python/LiteLLM adapter widens past the 2-of-7 native-wire vendors it dials today (anthropic/gemini text) — **superseded-router scope only**, and it is chasing parity the canonical path already has; do it only to keep the byte-for-byte corpus meaningful, or not at all · M | `chief/51-litellm-adapter-vendor-breadth` *(merged `18a61ba`, re-scoped)* |
| ✅ | Adopt LiteLLM's maintained price map as an `AGORA_PRICE_TABLE` source, layered *under* the `unpriced`/`budget_units`/non-text `measure()` rules, never replacing them · S | `chief/53-litellm-price-map-source` *(merged `63e5e23`)* |

*Depends on:* `73` (a live transport) before `52` — rendering more vendors changes nothing observable until something dials — and `69` before `51`/`52`/`75` so breadth work is scoped against the corrected record. Both have landed, so `52`/`75`/`51`/`53` are unblocked in that order. *(2026-09-11: `52`, `51` and `53` merged; the `req_llm` evaluation was never authored — see its row.)* `75` and `73`/US-1 are **one decision, not two**: `req_llm` would be both the sender and the breadth, so whichever runs first records the call for both. Sources: `provider-router-erl/src/apr_translate.erl`, `provider-router-erl/src/apr_router.erl`, `translation/crates/wire/src/lib.rs`, `docs/archive/litellm-dispatch-adapter.md`, `docs/explanation/prior-art.md`, `docs/explanation/spike-litellm-leaf.md` §5.

### Phase B2 — Verified-defect closure (prior-art sweep, 2026-08) — ✅ complete, 3/3 (scale: S–M)

Three defects found by direct inspection of this tree, independent of any strategic call. Each is
small, concrete, and fixable now; two of them are the kind that go green while asserting the wrong
thing.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | **`schemas/src/versions.ts` lags koine on 4 of 6 specs** — kcb `0.2.0` vs **0.3.0**, kinp `0.2.0` vs **0.2.1**, kgp `0.4.0` vs **0.5.0**, kft `0.3.0` vs **0.4.0** — and **`kmi` is absent entirely** though `translation/` ships a KMI runtime. The three language constants are asserted only against **each other**, never against koine. Repin all six in lockstep, record the candidate-version policy, and add the **drift gate** that reads koine's spec headers · M · **subsumed + retired `chief/58`** | `chief/70-spec-pin-repin-and-drift-gate` *(merged `3263695`)* |
| ✅ | **Hard budget ceilings are no longer a differentiator** — LiteLLM now ships dollar-denominated pre-call budgets with `fail_closed_budget_enforcement`, so the N4 finding is superseded. Re-date it rather than delete it, and restate the four claims that **do** survive: the **`unpriced`-never-passes-a-ceiling rule** (LiteLLM's `cost_per_token` returns `(0,0)` for an unmapped model — *free* where it means *unknown*, i.e. fail-**open**), **`budget_units` denomination**, **non-text `measure()`**, and the **always-completes terminal rung** (no surveyed gateway has one) · S | `chief/71-budget-differentiator-honesty` *(merged `5c9886c`)* |
| ✅ | **KCB extension URI migration** — `https://koine.dev` is **unregistered** (verified 2026-08-11) and is the manifest extension URI; koine moves it to `w3id.org/koine/…` with a dual-accept window. agora pins the old string in **six** places, including the **byte-for-byte conformance corpus** that must be regenerated, not hand-edited · M, cross-repo | `chief/72-kcb-extension-uri-migration` *(merged `9d3d07e`, after `koine:75`)* |

*Depends on:* `72` is parked on `koine:75-w3id-namespace-migration` (migrating to a guessed URI would be a second defect) — *unparked and done: `koine:75` merged `dcc0ec3`, `72` merged `9d3d07e`.* `70` subsumed `chief/58`, which is now **retired** (file removed). `70` and `72` both move pinned constants across all three languages, so they share a conflict domain and must not co-schedule. Source: the 2026-08 prior-art sweep's *Verified defects* table.

### Phase C — KCB endpoint surface (MCP / A2A) — ✅ complete, 1/1 (scale: M)

The router manifest advertises **no** `mcp`/`a2a` keys "until they exist" (an advertised address is
a promise a peer will dial directly, ADR-0001 §3). Stand up the MCP/A2A server endpoints **and**
advertise them **atomically** — `test_manifest.py` pins the endpoint key set precisely so a future
story must add the server and the advertisement together.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | Serve MCP/A2A endpoints on the provider-router and add them to the KCB manifest in the same change, re-pinning the manifest key set · M | `chief/54-mcp-a2a-endpoint-surface` *(merged `33c9b33`)* |

> ⚠️ **Name the target revisions before building this.** **MCP's 2026-07-28 revision is a breaking
> change** — stateless core (no `initialize`, no session id, per-request `_meta`) plus a mandatory
> **`server/discover`** — and MCP's own suite treats the two wires as non-interchangeable. Likewise
> **A2A v1.0** replaced the v0.x top-level `"url"` with **`supported_interfaces[]`**
> (`AgentInterface{url, protocol_binding}`). Both belong in `chief/54`'s acceptance criteria as an
> explicit target revision, not an implicit one; koine's contract-side pin table is
> `koine:76-upstream-standards-pins`.

*Depends on:* none in-repo. Source: `progress.txt` US-AG3.

### Phase D — Conformance / telemetry rewrite — ✅ 2/2 — `56` done; `55`'s clause folded and the surface rewritten against it (scale: M)

The console's exchange-record reader is the one piece that expects to be *rewritten against a spec*
rather than to define one. It shipped ahead of its clause, koine folded the clause on 2026-09-12
(KCS **0.4.0** §9 + §5.1), and the reader was rewritten against the ratified text:
`console/src/kcs/exchange.ts` reads §9's fields and no others, `console/src/kcs/evidence.ts` is
§5.1's evidence precedence, and `spans.ts` is gone.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | Rewrite the exchange-record reader + the §5 assertion vocabulary against a ratified KCS emitted-telemetry (observability) extension, so the control-plane view is complete and predicates can pass · M — **Corrected 2026-09-11, CLOSED 2026-09-12.** `55` merged ahead of its own gate: no ratified extension existed, so the `ObservedSpan` shape and the control-plane reading `55` shipped were agora's own. `82` sorted the uncontracted surfaces ([`docs/reference/uncontracted-surfaces.md`](docs/reference/uncontracted-surfaces.md) §1.1), proposed the vocabulary to koine as a [draft ADR](docs/reference/koine-adr-kcs-emitted-telemetry.md), and made `make check-gated-ships` report the ship on every run. koine **ratified the proposal** as KCS 0.4.0 §9 (the exchange record) + §5.1 (evidence precedence), read at `bcc9c48`, and `910` rewrote the surface against it: `spans.ts` → `exchange.ts` + `evidence.ts`, the precedence inverted to observation-outranks-record, records bound on their own facts instead of on log adjacency, the sample emitters' off-axis `tier` tokens corrected, the KCS pin advanced 0.3.0 → 0.4.0 with its `DECLARED_LAGS` entry deleted, and the `55` entry re-verdicted `ratified` rather than deleted | `chief/55-kcs-observability-rewrite` *(merged `9ec7350`)* · `82-take-the-span-vocabulary-back-to-koine` *(merged `23fa9c2`)* · `chief/910-extend-the-two-encodings-that-predate-their-folds` |
| ✅ | KCS §5 `media_map_complete` predicate to read KMI delta-I's asset-id ↔ path media map · S | `chief/56-kmi-media-map-complete-predicate` *(merged `ce365c4`)* |

*Depends on:* koine (a ratified KCS observability extension + the KMI delta-I media map). Sources: `DESIGN.md` console runtime-notes, `console/README.md`.

### Phase E — Erlang cutover / Python-router retirement — ⬜ planned (scale: L, external — may never trigger)

Retire `provider-router/` (Python) to its own repo and freeze its conformance corpus as the frozen
contract record — but **NO-GO today**. The four preconditions below are the definition-of-done; until
*all four* hold, the byte-for-byte equality `apr_conformance_SUITE` asserts is the cheaper guarantee
and both routers stay green.

| Status | Milestone | Tasklist |
|---|---|---|
| ⬜ | **Retire the Python router once all four Phase-E preconditions hold.** The four are NOT restated here — they live in [`docs/archive/router-hand-built-behaviours.md` §5](docs/archive/router-hand-built-behaviours.md), which is their single home of record and carries the dated re-checks. Standing **2026-09-10**: #1 unmet (LiteLLM raises `BudgetExceededError` when a fallback chain exhausts, and through the proxy an exhausted chain answered `HTTP 500` — a chain that ends, not a terminal rung) · #2 **advanced**, still unmet (the fall-through half is now met by Budget Fallbacks; the caps are money, not the caller's `budget_units`) · #3 unmet (an unmapped model still costs `0.0`), watch [`BerriAI/litellm#30198`](https://github.com/BerriAI/litellm/issues/30198) · #4 **MET (first branch), MEASURED 2026-09-10** against `litellm[proxy]==1.100.1` — the proxy is a wire-reachable sidecar, and nothing 1-3 asks for is available to a library caller and withheld from the wire ([the spike](docs/explanation/spike-litellm-proxy-wire.md)). **One of four is not a gate**: #1, #2 and #3 still block, and ADR-0004 is untouched. **No tasklist is queued for the retirement**, deliberately: the three that remain are upstream facts, and a re-check is not work · L | **Trigger-watch — not a tasklist.** `chief/57-python-router-retirement` was **retired 2026-09-10** (it was a third copy of §5, a month stale). Its one answerable part ran as `chief/86-the-proxy-question` *(merged `21bc253`)* — which answered #4 and **deliberately unparked nothing** |

*Depends on:* four external preconditions (none in agora's gift). Source: `docs/archive/router-hand-built-behaviours.md` §5.

### Phase F — Contract-version pin advances — ✅ **folded into Phase B2**, done (scale: S)

This phase was scoped to one lagging pin (`SPEC_VERSIONS.kgp` at `0.4.0` vs koine's `0.5.0`). The
2026-08 sweep found **four** lagging pins plus a missing sixth spec, and — the real hole — that no
gate anywhere compares agora's pins to **koine**; the three language constants are asserted only
against each other, so they can agree perfectly on a version koine left behind. All of it is
`chief/70`'s work; nothing is left in this phase of its own.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | Repin all six specs in lockstep + record the candidate-version policy + add the koine-reading drift gate — the superset of this phase | `chief/70-spec-pin-repin-and-drift-gate` *(merged `3263695`, Phase B2)* |
| ✅ | ~~Decide + apply the KGP pin advance (0.4.0 → 0.5.0)~~ — **retired as subsumed** by `chief/70` (tasklist file removed; the KGP row moved to `0.5.2` with the other five, and the decision it asked for is the policy below) | ~~`chief/58-kgp-version-pin-advance`~~ *(retired)* |

**The candidate-version policy — track-current, ratified or candidate alike.** Stated in full next
to the pins (`schemas/src/versions.ts`), summarized here because it governs every future row of this
phase: each pin names the version in koine's spec header **today**, whatever that spec's status is —
four of six are Candidate and are pinned exactly as the two Ratified ones are. A mixed table would
state no rule at all, leaving nobody able to tell a decision from an oversight. The reasoning: koine
publishes exactly one text per spec (a hold-at-ratified pin names a document no reader can
retrieve); each candidate spec's re-ratification path *is* runtime work, so a commons that waits for
ratification blocks the ratification waiting on it; and candidate means "not yet re-validated", not
"unstable draft". The cost — a candidate can still move, and each move is a lockstep bump across
four languages plus fixtures — is accepted, and the drift gate is what makes it land on the next
`make check`. Enforcement is **not** uniform, and the policy says where: KGP pack ingest forgives
everything but a different major (`resolver/src/grounding.ts`), so a producer that moved first is
never rejected; KCB manifests and KCS scenarios refuse a different pre-1.0 *minor*
(`isCompatibleKcbVersion` / `isCompatibleKcsVersion`), so those rows move their fixtures in the same
change; KINP/KMI/KFT have no predicate at all, so their pins govern what agora emits. One deliberate
deviation is on the register: agora still emits the legacy KCB extension-URI root, ending when
`chief/72` lands and no later than KCB 0.6.0.

*Depends on:* nothing — KGP re-ratification is explicitly *not* a precondition under the policy
above. Sources: `progress.txt` US-1/US-2, the 2026-08 prior-art sweep's *Verified defects* table.

### Phase G — Agora Studio (the default topology/observability UI) — ✅ complete, 7/7 (scale: L)

Agora ships a default UI **backbone** that visualizes the networked AI apps/services in a user's
setup — both **internal** (an Insimul/Cuneiform/Lugh/Formant setup wired via rosetta) and
**external** (any outside MCP/A2A connection). The backbone ships with **NO preconfigured
participants**: the cast is learned at runtime (capability, never caller — the ADR-0001 rule the
whole tree obeys), discovered through the KCB `registry/` and resolved through `resolver/`, and it
renders koine contracts and AgentCards it is *told about*, never a hard-wired roster. It is a new
source-first TS + React surface alongside the conformance `console/` (observer, never a hub — traffic
never flows through it). Every row below reads from an existing agora surface — `registry/` find,
`resolver/` resolve, `console/src/kcs/exchange.ts` exchange records, `schemas/` manifests — rather than
inventing a new control plane.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | UI shell / backbone — the app scaffold with **no preconfigured apps/services/connections**; participants come only from the user's own config (rosetta is the internal dogfood, per rosetta's roadmap); source-first TS + React alongside `console/` · M | `chief/60-studio-ui-backbone` *(merged `e9ac708`)* |
| ✅ | Live topology graph — nodes = AI apps/services, edges = MCP/A2A connections (internal + external), discovered via the KCB `registry/` (addresses, cross-plane paths) and `resolver/` KINP identities · L | `chief/61-studio-topology-graph` *(merged `e3ce875`)* |
| ✅ | Connection monitoring — per-connection health/status, uptime, and error surfaces over the real MCP/A2A links (never relayed) · M | `chief/62-studio-connection-monitoring` *(merged `bc9b9d7`)* |
| ✅ | On-the-wire message viewer **with animation** — messages flowing between services animated along the graph edges in real time, with payload inspection, read from the `console/src/kcs/exchange.ts` exchange-record reader — **after `chief/55`** (Phase D), so the viewer is built on the ratified emitted-telemetry shape, not the provisional `ObservedSpan` shape Phase D replaces · L — *built on `55`'s `ObservedSpan`, which is agora's own shape, not a ratified one (see Phase D)* | `chief/63-studio-message-viewer-animated` *(merged `e8ee2ca`)* |
| ✅ | Analytics & reporting dashboards — traffic, latency, cost (router cost-estimation), and capability-usage across the network — **after `chief/55`** (Phase D), same rationale as the message viewer · M — *same caveat as the viewer* | `chief/64-studio-analytics-dashboards` *(merged `55bc456`)* |
| ✅ | Spec-definition viewer — render the koine contracts each participant advertises (KINP/KGP/KCB/KMI/KCS/KFT) plus its AgentCard/manifest, validated by `@agora/schemas` · M | `chief/65-studio-spec-viewer` *(merged `47da5cc`)* |
| ✅ | Runnable example setups — several example topologies with *thin* AI app/service examples (barely more than local-inference wrappers) so a user sees Studio populated without wiring their own; consumes the published `@agora/sdk`, never imported by it · M | `chief/66-studio-example-setups` *(merged `9042002`)* |

*Depends on:* rosetta (the internal/proprietary test setup that dogfoods this UI — see rosetta's roadmap) and koine specs (the KINP/KGP/KCB/KMI/KCS/KFT contracts the spec-definition viewer renders). The telemetry-reading rows (`63`, `64`) additionally depend on `chief/55-kcs-observability-rewrite` (Phase D) so Studio never ships on a provisional shape — which is now true rather than pending: it reads KCS 0.4.0 §9's `ExchangeRecord`. Reads existing surfaces: `registry/`, `resolver/`, `console/src/kcs/exchange.ts`, `schemas/`.

### Phase H — Control-plane trust & local-tier hardening — ✅ complete, 2/2 (scale: M)

Two runtime-commons gaps promoted from prose. The **grant issuer** is the missing service half of
koine KCB §5: agora holds the relying-party half everywhere (`apr_grant.erl`, the trainer's
`Grant`, the `grants_required` manifest shape) while issuance/rotation/ceiling policy — which KCB
places in "the control-plane host's infra" — has no reference runtime anywhere; downstream
enforcement (`pinakes:111-grant-enforcement-and-budget-ceilings`) explicitly waits on it. The
**local-backend hardening** row is the wishlist's Ollama-default item made executable — it touches
the always-completes ladder's correctness, so it re-proves the §2.3 guards on every path it touches.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | **KCB grant issuer** — issuance / rotation / ceiling-policy service per KCB §5, minting the exact `<verb>:<scope>` + `budget_units` shape the relying parties already parse; key rotation with overlap, expiry, published verification material, attenuation that only narrows; consumed cross-repo by `pinakes:111` · M | `chief/67-kcb-grant-issuer` *(merged `15265a9`)* |
| ✅ | **Local-backend (Ollama/mlx-serve) hardening** — no dispatch path inherits LiteLLM's `http://localhost:11434` default (a local rung exists only by explicit config), explicit auth/bind posture, and failure modes proven inside the always-completes ladder, in both routers in lockstep · M | `chief/68-local-backend-hardening` *(merged `08d0ef2`)* |

*Depends on:* none in-repo (`67` is consumed by, not dependent on, pinakes; `68` re-proves existing guards). Sources: `koine/specs/capability-bus.md` §5, `docs/explanation/spike-litellm-leaf.md` N2/N3, `docs/archive/router-hand-built-behaviours.md` §2.3.

### The router streams — ⬜ authored 2026-09-23

Insimul is building a chat surface in its editor and its engine plugins, and a chat is tokens
arriving. Measured 2026-09-23: every generation route here answers a whole JSON body, the MCP GET
stream is refused `405` by design, and downstream `insimul/pipelines/server/config/llm-router.ts`
implements a streaming provider interface that yields exactly one chunk with a comment saying why.
The alternative to streaming here is a second model client downstream holding vendor keys — which
every repo in this ecosystem is currently measured NOT to do. The stream belongs here, once.

| Status | Milestone | Tasklist |
|---|---|---|
| ✅ | **The router streams a completion** — OpenAI-shaped SSE on `/v1/chat/completions`, opt-in per request, with the routing report, the budget ledger and the tier ladder all surviving it; a non-streaming backend re-emitted as one chunk rather than failing · `feature` | `86-the-router-streams-a-completion` *(merged `8c8bf7b`)* |
| ✅ | **A request can demand a local tier** — per-request tier declaration, so a caller holding `local-only` content can require a rung on this host instead of expressing privacy as a budget of zero; refused honestly when no such rung is configured · `feature` | `87-a-request-can-demand-a-local-tier` *(merged `3fb4c8f`)* |

### Ongoing — steady-state, not a phase — 🚧 continuous

| Status | Milestone | Tasklist |
|---|---|---|
| 🚧 | **Cutover readiness watch** — both routers stay byte-identical green (a change to the router's external contract lands in both or neither) and the conformance corpus stays *live*, until Phase E's four preconditions trigger. The preconditions' state is read from [`§5`](docs/archive/router-hand-built-behaviours.md), never restated here — **one of the four (#4, the wire-reachable sidecar) is now MET by measurement rather than by waiting, as of 2026-09-10; the other three are not, so the watch continues unchanged** | — |
| 🚧 | **Vendor/adapter breadth** — keep widening the canonical Rust `wire` codec, or adopt `req_llm` instead if the Phase B evaluation (`chief/75`) says the maintained 21-provider tree beats hand-writing the eighth codec; either way the differentiators stay hand-built (feeds Phase B). *(2026-09-11: that evaluation was never authored — see Phase B; `52` took the hand-written road to 16 pairs without it)* | — |
| 🚧 | **Re-verify the competitive claims** — every dated comparison in `docs/explanation/prior-art.md`, `docs/explanation/spike-litellm-leaf.md` and `docs/archive/router-hand-built-behaviours.md` is re-checked **every 90 days, and before any tasklist that cites one** (last sweep 2026-08-11 → **next due 2026-11-11**), and each claim is then **re-dated or retired** — an undated comparison in those three docs is a defect. The LiteLLM budget claim already went stale once (Phase B2 `chief/71`). The outward-facing twin of *Contract-version tracking* below: that row tracks the contracts agora implements, this one tracks the field agora measures itself against, and both fail the same way — silently, by a fact moving while the prose sits still | — |
| 🚧 | **Contract-version tracking** — as koine specs revise, bump `schemas/src/versions.ts` and keep every language gate asserting against it in lockstep (feeds Phase F). Paired with *Re-verify the competitive claims* above; the difference is that this one is **gated** (`make check-koine-pins` fails on a lagging row) where the comparisons are re-checked on a cadence, because no gate can read somebody else's release notes | — |
| 🚧 | **Gate-declaration tracking** — every tasklist that says it is gated on koine gets a verdict once it ships, in `GATE_DECLARATIONS` (`schemas/src/conformance/gated-ship-report.ts`, `make check-gated-ships`): RATIFIED, SHIPPED AHEAD (reported loudly, never blocked — with the proposal that closes it), or NOT A SURFACE GATE. The third member of the family above: *Contract-version tracking* watches a **version** that outran koine, this one watches a **clause that was never written** — agora:55 declared its gate and shipped `ObservedSpan` anyway, unnoticed for weeks (`docs/reference/uncontracted-surfaces.md` §1.1) | `chief/82-take-the-span-vocabulary-back-to-koine` |

### Loose wishlist — ⬜ not yet phased

Smaller open threads noted across the docs, each with a known site, none big enough to anchor a phase:

- ✅ **Ids in the §7.2 egress report** — `inspectPackEgress` reports a violating entity record *without* an id, because `EgressBearing` reads `record.id` while a KGP §2 entity record is keyed by `csid`; section + index still locate it, so it was left alone in `schemas/` (`progress.txt` US-1). *(promoted to a tasklist 2026-08-25: `chief/83-the-egress-report-loses-the-id` — a diagnosed defect in the containment-enforcement path is not a thread too small to anchor a phase — **merged `a6edc07`**: the report now identifies the record it reports, and the same confusion was looked for everywhere else)*
- ✅ **Harden the Ollama localhost default** — *promoted to a tasklist*: now Phase H's `chief/68-local-backend-hardening` (the default must be overridden, not inherited, plus auth/bind posture and ladder failure modes; `docs/explanation/spike-litellm-leaf.md` N2/N3).
- **Re-prove the guards on any new dispatch path** — `resolve_all` never raising and `unpriced` never passing a ceiling must be re-asserted whenever a Phase-B adapter adds a rung (`docs/archive/router-hand-built-behaviours.md` §2.3).

---

## Chief Tasklist Status

- **Measured 2026-09-11, not carried forward.** [`tasks/chief/completed/`](tasks/chief/completed/) holds **42** records: **41 merged**, every `mergedToMain` an ancestor of `HEAD` — bands `10`–`40` (4), `41`, `50`–`56`, `60`–`86`, `900`, `901` — and **1 retired**, `57-python-router-retirement` (2026-09-10, no `mergedToMain`, superseded by §5 of the preconditions doc, the Phase E trigger-watch and `86`). `tasks/chief/` holds **0** active, **0** parked. Named nowhere else on this page: `900-dead-code-paydown` (`d3e17c7`) and `901-docs-tell-the-truth` (`673d6f8`). The one row this page had ticked without a tasklist behind it is Phase B's `req_llm` evaluation — the stem `75` it cited belongs to `75-encode-scenarios-as-kcs`.
- ~~**4/4 built-program tasklists merged**; 22 proposed forward tasklists authored (`tasks/chief/*.json`, `passes:false`, unrun) — pending a run, not merged, of which **0 are now parked**~~ *(stale — superseded by the line above)* — this line claimed 2 and both halves had gone stale. `72-kcb-extension-uri-migration` MERGED at `9d3d07e`, and `57-python-router-retirement` was **retired 2026-09-10** as a duplicate of the Phase-E preconditions doc, its one answerable story split out as `86-the-proxy-question` (runnable). Re-measured with `chief status`, not carried forward; `58-kgp-version-pin-advance` was **retired as subsumed** by `70` and its file removed. Records live in **[CORRECTED 2026-08-25 — these merged; see the reconciliation block at the top of this file.]**
  [`tasks/chief/completed/`](tasks/chief/completed/): `10-litellm-leaf-gateway`,
  `20-client-sdk-and-starter`, `30-translation-otio`, `40-fabric-data-plane-bridges` — each with a
  `mergedToMain` commit and all user stories `passes: true`.
- Two tasklists carried cross-repo `dependsOn` into koine (`koine:10-kmi-adopt-otio`,
  `koine:40-fabric-producer-contracts`); both dependencies were satisfied before the agora work
  merged.
- **22 proposed tasklists** (`chief/41`, `chief/50`–`57`, `chief/60`–`66`, `chief/67`–`68`,
  `chief/69`–`72`) back the planned Phases A–H above — ~~**now authored** (`tasks/chief/*.json`,
  `passes: false`, unrun)~~ *(2026-09-11: 21 merged; `57` retired)*; they are numbered to not collide with the merged bands or the cross-repo
  `agora:80`/`agora:90` references. `chief/50` additionally encodes its now-merged cross-repo closure deps
  (`cuneiform:90-finetune-client`, `lugh:30-kft-provider-manifest`), and `chief/63`/`64` depend on
  `chief/55` so Studio is never built on the provisional telemetry shape.
- **`chief/69`–`72` are the 2026-08 prior-art sweep's verified-defect closure**, not speculative
  breadth work: the LiteLLM-vs-Rust dispatch record correction (`69`), the six-spec repin + koine
  drift gate (`70`, which subsumed and retired `58`), the budget-differentiator restatement (`71`), and the
  cross-repo KCB extension-URI migration (`72`, parked on `koine:75`). Each was found by direct
  inspection of this tree — `grep -ril litellm provider-router-erl/` returning nothing, four stale
  pins in `schemas/src/versions.ts`, and an unresolvable `koine.dev` — and each has a checkable
  fix rather than a judgement call.
- No open *autonomous* work remains in this repo. The second-act phases are cutover/follow-up and
  breadth work; several rows are cross-repo (`koine`, the orchestrator, `pinakes`) or gated on
  external preconditions (Phase E), so they are proposals, not queued tasklists.

---

## Related Docs

There are **no superseded roadmap documents** — this is agora's first canonical roadmap, so
`docs/roadmap/` is intentionally empty. All of agora's forward-looking and reference material lives
in well-integrated docs kept in place:

**Architecture & decision records** (living reference):
- [`DESIGN.md`](DESIGN.md) — the architecture and the *why*: the always-completes supervision tree,
  the polyglot stack, and the registry/resolver/translation/console surfaces.
- [`docs/explanation/prior-art.md`](docs/explanation/prior-art.md) — how each component relates to existing tools (LiteLLM,
  agent registries, the W3C Reconciliation API): what agora reuses versus adds.
- [`docs/explanation/spike-litellm-leaf.md`](docs/explanation/spike-litellm-leaf.md) — the LiteLLM leaf-gateway spike
  (US-1 evidence) · [`docs/archive/litellm-dispatch-adapter.md`](docs/archive/litellm-dispatch-adapter.md) — what
  US-2 borrowed · [`docs/archive/router-hand-built-behaviours.md`](docs/archive/router-hand-built-behaviours.md) —
  the US-3 record of what stays hand-built (why the router is not retired).

**Guides:**
- [`docs/tutorials/quickstart.md`](docs/tutorials/quickstart.md) — install the SDK to first call, ~5 minutes.
- [`docs/guides/walkthrough-wiring-a-project.md`](docs/guides/walkthrough-wiring-a-project.md) — run → discover →
  prove, end to end.

**Contracts (in koine, the source of truth):**
[koine](https://github.com/danieldekerlegand/koine) specs — Identity (KINP), Grounding-Pack (KGP),
Capability-Bus (KCB), Media-Interchange (KMI), Conformance-Scenario (KCS) — and
[ADR-0001](https://github.com/danieldekerlegand/koine/blob/main/decisions/ADR-0001-control-plane-topology.md),
the control-plane-topology decision that created this repo. The deployment-history ADRs
(ADR-0002/0003/0004, incl. the Erlang router) live in the private integration repo.
