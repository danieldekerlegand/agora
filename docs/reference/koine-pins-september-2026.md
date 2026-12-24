# How the September 2026 koine pins closed

> **Status:** Historical · **Updated:** 2026-12-24 · **Owner:** agora

The record as it stood on 2026-09-13, moved here from ROADMAP.md so that row can state only the
current position. Counts and tenses are that day's: three rows were held then (KINP, KMI, KCB), and
KGP 0.7.0 did not exist; "this row" is ROADMAP's koine-pins row. For today's position read `DECLARED_LAGS` in `schemas/src/versions.ts`.

On one day koine published a revision of every spec this tree pins — KINP 0.5.0 (the run-activity
fold), KGP 0.6.0 (the argument-type fold), KMI 0.3.6/0.3.7/0.3.8, KFT 0.8.0
(`audio-text-to-text`), KCS 0.4.0 (§9 + §5.1) and KCB 0.5.1…0.5.8 — and agora implemented none of
them.

**Three are no longer among them.** `910` built KCS §9's exchange record and §5.1's precedence
rule against the ratified text, advanced that pin 0.3.0 → 0.4.0 and **deleted** its entry; the
same branch then closed **KFT 0.8.0** the way the two 0.7.0 audio rows were closed —
`audio-text-to-text` joined `agora_trainer.modality.MODALITIES` with its `knowledge + media`
planes, its `audio/*` media type and its `lora`/`qlora` methods, and `manifest.availability`
publishes it **`unavailable`** with the §8.1 grade on every method row, so a conformant
audio-understanding job is refused **re-routably** instead of **terminally** at the vocabulary
gate (koine's **AUD-5**, the one lag class that produces a *wrong answer*). agora runs no audio
rung and neither row claims one.

**KGP 0.6.0 closed the day after** — the argument-type fold (**INT-3**), and the one row whose lag
decided BYTES rather than tolerated silence: `schemas/src/registry-schema.ts` now parses the
`arg_types` column and carries it in `relationSignature`, `knowledge/src/claim.ts` selects rule 3
vs rule 5 from the registry's token and refuses every disagreement — a literal at an `id`
position, a bare CURIE at a literal position, rule 5's `^^` form, and a position **nothing** types
(`untyped-position`: no default, no fallback, and the value's own syntax is not evidence) — and
the vendored registry snapshot was regenerated in the same change.

The **three** that remain each carry a `DECLARED_LAGS` entry declared against that exact koine
version, naming what is missing **in this tree** by file and symbol (`KINP_KINDS`;
`translation/crates/core`'s legacy `analyzer:run/1a2b`; KCB's §7.2 reader obligation) and the
change that deletes it — so three pins that would otherwise claim shapes this build does not have
are three dated debts instead. **All three are unowned and need a tasklist each.**

> **Update 2026-12-24.** The reader half of the KCB row is built: this build reads 0.3 through 0.5
> cards, so moving the pin no longer makes a peer unreadable. What still holds the row is in its
> `DECLARED_LAGS` entry. The paragraph below is the September account.

The oldest is the KCB one: 0.5.0 is a pre-1.0 minor, breaking under `isCompatibleKcbVersion`, and
advancing without §7.2's new reader obligation would make every 0.4.x fixture and peer unreadable.
koine records the downstream consequences as AG-1/AG-2
(`koine/docs/reference/fold-coordination-federation-versioning.md` §5.1). **This row is the OWNER
of the pin half** (settled 2026-09-11): koine's Phase 2 *Memory substrate* row now points here for
it, and names a second consumer — a different repo, a different lag, the standalone-manifest
**shape** rather than the version — as owning the other half. Neither is koine's to fix, and the
declared lag is the honest answer here until §7.2's new reader obligation is built.

**`make check` was RED on `main` itself for exactly this reason, and is now GREEN on the branch
that closed the last of it** — a `DECLARED_LAGS` entry greens the PIN gate and nothing else, by
design, so the koine MIRRORS of the held rows stayed red until their rows closed. The three that
remain own no mirror: nothing under `schemas/src/koine-schemas/` or `schemas/src/fixtures/` moved
for KINP 0.5.0, KMI 0.3.6…0.3.8 or KCB 0.5.x, so the three open debts are dated declarations with
no red gate behind them.

**What the KFT close corrected, because it was measured rather than reasoned:** this row used to
say the vendored `finetune-job.schema.json` carried *"two hunks, one per held row"* and that
**closing either row alone does not green it**. That was wrong. The second hunk — the `<local-id>`
respelling `ft-run/9f2a` → `ft-run.9f2a` (**KINP 0.5.0**) — is a `$defs.kinpId` **`description`**
example sitting beside a byte-identical `pattern`: it admits no token and validates nothing
differently, so carrying it with the enum advanced no claim, and closing **KFT alone** turned
`check-trainer` green (435 passed) along with the schema mirror. A byte-identity mirror has as
many owners as it has **load-bearing** hunks, which is not the same as as many as it has hunks.

**The last koine-moved red is CLOSED:** `schemas/src/koine-fixture-drift.test.ts` was red because
`registry/relations.tsv` gained an `arg_types` column (**KGP 0.6.0**), and the mirror was
regenerated **by** the change that made a reader read it, never before. Measured rather than
feared: no `claim` id this tree pins actually moved, because twenty-nine of koine's thirty-one
published positions type `id` — the rule agora already applied to a bare string. What moved was
the round-trip corpus, which had been **wrong**: `cine:reads` is typed `id|string` and the corpus
was emitting integers, decimals, booleans and datetimes at it, which is INT-3's own defect. Those
moved onto declared `fixture:` extension rows typed with the branch they exercise, the `^^` claim
argument moved into a new `arg-types` corpus pack as something the gate REFUSES, and
`knowledge/evidence/kgp-projection-roundtrip.json` was regenerated (15 round trips over 5 packs,
42/42 ids re-derived). The regenerator also stopped listing koine's domain files and now DISCOVERS
them, which is how `relations/eval.tsv` had gone unmirrored while the drift gate passed.

The second one closed on `910`: `console/src/kcs/scenarios/coverage.test.ts` was red because koine
held 13 scenarios and agora encoded 12, and the missing one — `kft-audio-modalities.md`, koine's
own **DR-14** — became encodable the moment the **KFT 0.8.0** row above closed, so the same branch
encoded it as `kcs:audio-modalities` rather than leaving a gate red for a tasklist nobody had
written. Refreshing a mirror ahead of its row would publish a schema admitting a token this build
does not carry, which is precisely the failure the hold exists to prevent — which is why each of
the three closes regenerated its mirror inside the change that earned it.

**`make check` now exits 0**, so a branch is judged on a green baseline again rather than on
introducing no regression against a red one.

What KGP 0.6.0 does NOT close is koine's own downstream count for it: `kcs:worlds-to-fabric` still
asserts nothing about `arg_types` (DR-7's shape on a third spec), which is a console encoding
rather than a pin, is recorded unowned on both sides, and does not gate this row
