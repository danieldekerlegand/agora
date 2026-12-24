# The emitted-exchange record — agora's proposal to koine (ratified as KCS 0.4.0)

> **Status:** **Ratified by koine 2026-09-12** as KCS 0.4.0 §9 (the exchange record) and §5.1
> (evidence precedence). Below is the proposal as written on 2026-08-26, kept as the record; agora
> now reads koine's text (`console/src/kcs/exchange.ts`), not this one · **Owner:** agora

**What this is.** The contract half that
[the sorted register](uncontracted-surfaces.md) §1.1 found missing: agora ships an observability
vocabulary — `console/src/kcs/spans.ts`'s `ObservedSpan`, its recognition rule, and three KCS §5
control-plane predicates evaluated off it — whose own tasklist declared it *"gated on the ratified
koine extension"* and shipped without one. This document proposes that vocabulary **to koine**, as
the KCS extension it always claimed to be.

**What this is not.**

- **Not an agora ADR.** It takes no number in [`../decisions/`](../decisions/) and decides nothing
  here. If koine accepts it, koine files it under its own numbering — the next free *agnostic*
  number, **ADR-0015** as of 2026-08-26 (`koine/decisions/README.md` reserves 0002–0004 for the
  downstream deployment records, and ADR-0014 is the highest agnostic record).
- **Not applied.** agora does not edit koine's specs. `koine specifies, agora implements`
  (`../../../koine/decisions/ADR-0001-control-plane-topology.md`), and an implementation that
  patches a contract gap in its own tree has forked the contract and told nobody — which is the
  finding this document exists to repair, so committing it in the same style would be absurd.
- **Not a request to delete anything.** The vocabulary is real, in use, and the rewrite that
  produced it was sound work. What is proposed is the missing half.

**The deliverable's other half** is [`koine-tasklist-kcs-emitted-telemetry.json`](koine-tasklist-kcs-emitted-telemetry.json)
— the koine-side tasklist this needs, in koine's own `tasks/chief/` shape, ready to copy. §7 below
summarises it.

**Reads with:** [the sorted register](uncontracted-surfaces.md) (which surface this is, and the four
it is not) and [the KFT findings](kft-findings-for-koine.md) (the same discipline applied to a
different spec: state it here, raise it in koine, patch neither).

---

## 1. Context — what shipped, and against what

### 1.1 The gate that was declared and passed through

`tasks/chief/completed/55-kcs-observability-rewrite.json` states its own precondition verbatim:

> koine has no emitted-telemetry contract yet (KCB §4 fixes discover/describe/invoke/subscribe/fetch
> and nothing about observability), so today `spans.ts` reads a **PROVISIONAL** `ObservedSpan` shape
> and any future-KCS control-plane predicate reports `pending` and never passes … When koine
> ratifies a KCS emitted-telemetry (observability) extension, rewrite `spans.ts` and the §5
> control-plane assertion vocabulary against it … **Cross-repo: gated on the ratified koine
> extension.**

Neither half held. koine ratified nothing — `grep -rni 'telemetry|observab|\bspan\b'` over
`koine/specs/*.md` returns KFT §6's *training*-telemetry stream (training progress on a `subscribe`,
a different thing) and nothing else; `conformance-scenario.md` contains none of the three words. And
the predicates do not report `pending`: three of them pass, or fail, on this shape.

### 1.2 What is on the wire, exactly

**The record** (`console/src/kcs/spans.ts:27`) — thirteen fields, all optional but `entities`:

| Field | Type | As implemented |
|---|---|---|
| `id` | string | the emitter's own id for the exchange |
| `provider` / `caller` | string | the two parties; stamped into the observation log's KINP entity index (`idsInSpan`) |
| `verb` | string | doc-cited as *"the KCB §4 verb: invoke / fetch / subscribe / emit"* |
| `capability` | string | a bare name |
| `world` | string | a KINP world id |
| `tier` | string | *"the rung of the provider's ladder that served it"* |
| `status` | string | *"`ok`, `refused`, `error` — whatever the emitter called it, not normalised"* |
| `budget_units` | number \| null | the ceiling the caller carried; `null` is the positive "none" |
| `actual_units` | number | what it cost |
| `started_at` / `duration_ms` | string / number | when, and how long |
| `entities[]` | string[] | KINP ids the exchange touched |

**The recognition rule** — a frame is an exchange record iff it carries `kind: "exchange"`
(`SPAN_KINDS`) **or** nests its fields under a `span` key (`SPAN_CONTAINERS`), *and* names a `verb`
or a `capability`. Two carriers, one meaning.

**The recognition point** — the subscribe stream, and only there. `link.ts:417` reads a span per
stream frame on a live link; `standin.ts:197` does the same over fixture frames. No `invoke`,
`fetch` or `describe` response is ever read for one. A provider that reports an exchange anywhere
but on a stream it publishes is invisible to this reader.

### 1.3 A reader with no writer

**Nothing in agora emits one.** `apr_router`, `apr_mcp`, `apr_subscribe` and the trainer emit no
`kind: exchange` frame and no `span` envelope; every occurrence outside `spans.ts` in this tree is a
test fixture (`console/src/fixtures/monitor/processor.json`,
`.../koine/subscription-firehose/worldsim.json`, `.../koine/cross-owner-posture/analyzer.json`).

That is the argument for taking this to koine rather than leaving it. A shape agora only *reads* is
not a description of agora's own traffic — it is **a demand agora makes of every other
participant**, published only as TypeScript. A provider in another organization that wants its
exchanges visible to a KCS console has to read `spans.ts` to learn what to emit, and has no clause
to conform to, no version to declare, and no refusal to expect if it guesses wrong.

---

## 2. What already depends on it

This is a live contract change, not a greenfield one. In dependency order, nearest first:

1. **Three ratified KCS §5 predicates.** `tier_resolved`, `cost_within_ceiling` and `refused`
   (`console/src/kcs/assertions.ts:112`, `:142`, `:183`) each call `log.spansForStep(id)` **first**,
   and where telemetry exists it *dominates*: a span with no `tier` fails `tier_resolved`, a span
   with no `actual_units` fails `cost_within_ceiling` (*"an unreported cost is not a zero cost"*),
   and `refused` requires every span on the step to carry the literal `status: "refused"`. Absent
   telemetry, each falls back to the step's own outcome. **So the same scenario, replayed against
   two conformant participants that differ only in whether they emit, can produce two different
   verdicts** — and no koine clause says which is right.
2. **The shipped scenario library, measurably.** Deleting one field from one fixture
   (`actual_units` from `subscription-firehose/worldsim.json`'s exchange frame, 2026-08-26) turns
   `kcs:subscription-firehose` red:
   `the-stream-was-metered-at-delivery: failed firehose-stream emitted exchange telemetry without
   actual cost`. The green replay of a koine-authored scenario rests on a field koine never
   specified.
3. **The committed run evidence, and therefore koine's own gate.** That scenario is in the run
   `console/evidence/kcs-live-run.json` records (`evidence_id`
   `sha256-eb8fdc9c…36dd5`, `green: true`, `kcs_version: "0.3.0"`), and koine cites that artifact in
   five places — `koine/CLAUDE.md`, `koine/ROADMAP.md`, `koine/specs/README.md`,
   `koine/scenarios/README.md` and `koine/scenarios/e2e-worlds-to-fabric.md`, the last two quoting
   the address. Two of the run's scenarios assert `cost_within_ceiling` / `refused` on steps whose
   frames carry the shape. **koine's ratification evidence is computed, in part, off an
   agora-invented vocabulary.**
4. **The console feed** — `monitor/feed.ts:97` files spans as `control`-plane rows and renders
   `summariseSpan`.
5. **Studio, across a package boundary.** `studio/src/{analytics,messages}.ts`,
   `App.tsx`, `Analytics.tsx`, `Stage.tsx` and `MessageViewer.tsx` import `ObservedSpan` from
   `console/src/kcs/spans.ts`. Studio's cost, latency, traffic and capability-usage panels are
   computed from it, and Studio takes `spans` as a **prop supplied by its host** — so the demand on
   other participants has already been re-exported to whoever embeds Studio.
6. **agora's own documentation asserts the ratification.** `console/README.md` called `spans.ts` a
   *"strict reader for the **ratified** KCS emitted exchange telemetry contract"*, and
   `studio/README.md` deferred two panels to *"`chief/55`'s ratified telemetry shape"*. Corrected in
   the same change as this proposal — noted here because a reader who checks agora first would
   otherwise be told the contract exists.

---

## 3. Decision (proposed)

**Fold the emitted-exchange record into KCS as an OPTIONAL extension section — a new §9 — plus one
normative evidence-precedence rule in §5.** Seven parts:

**a. It is a KCS extension, not a KCB verb.** Nothing here adds a verb, a plane, a port kind or an
authority role. An exchange record is a *report about* traffic KCB §4 already fixes, published by
the participant that served it on a stream it already publishes — so it belongs with the format that
defines the observation model (§4) and the vocabulary that reads it (§5), not with the bus.

**b. Emission is OPTIONAL; observation is what is specified.** A participant that emits nothing
stays fully conformant, exactly as KCB §4.3g requires of posture (*"a participant with no console at
all is fully conformant"*). What the clause fixes is: *if* you report an exchange, this is the shape
and this is what each field means. koine has never made telemetry a duty and this must not become
one by accident — a spec that quietly requires emission would make every headless provider
non-conformant overnight.

**c. One carrier.** The flat `kind: "exchange"` frame is normative. The `span:` envelope is
**deprecated at the moment of folding**, with a removal version declared in the same breath, under
ADR-0009's deprecation discipline (*"a deprecation names its own end … at least one minor out, dual
served until then"*). Two carriers for one meaning is exactly the drift ADR-0009 exists to stop, and
the reader already accepts both, so nothing breaks on the day.

**d. The field table, with the six reconciliations §4 argues.** `verb`, `capability`(+ version +
`schema_id`), `provider`/`caller` as KINP ids, `world`, `tier` as an opaque provider label,
`status` as a closed enum, `budget_units` **with its unit**, `actual_units`, `started_at`,
`duration_ms`, `entities[]`, `id`. Absent ≠ zero, and absent ≠ null, normatively.

**e. A record declares the vocabulary version it was written against.** KCS §7.1's second half asks
whether a *runner* must declare its vocabulary version and reject a document declaring one it does
not implement; an emitted record raises the same question one layer down, and the answer should be
the same on both. This is the cheap half of the DR-10 hazard, paid on the way past.

**f. §5 gains an evidence-precedence rule (NORMATIVE).** When a step carries both an emitted record
and an outcome the console observed itself, which one decides `tier_resolved`,
`cost_within_ceiling` and `refused` — and what happens when they disagree — MUST be stated. agora
implements *telemetry wins, and a telemetry frame missing the operand fails the assertion*; that
rule is defensible (silence is not zero) but it is a **verdict-changing** rule invented downstream,
and two conformant runners that choose differently produce different conformance reports from the
same run. This is the part of the proposal that cannot be left informative.

**g. It lands as Candidate, gated by a pressure test and by one real emitter.** koine's own
discipline is that a clause folds with a pressure-test scenario; ADR-0013 adds a
second-implementation condition on *ratification*. Here the equivalent bar is sharper and easy to
state: **the fold ratifies when a participant that is not this console emits a record over a live
link and a scenario asserts on it.** Until then the vocabulary is one reader's guess, however
well-argued — see §1.3.

**Classification: a minor revision** (0.3.0 → 0.4.0). Additive by section, but (f) changes how
existing §5 predicates evaluate, which is not editorial and must not be filed as a patch.

---

## 4. Where the implementation diverges from what a clean contract would specify

Stated plainly, because an ADR that presents the current shape as what anyone would have designed is
worth less than one that admits the constraint. Each is what agora ships, why it is wrong or
under-specified, and the reconciliation proposed. **koine should fold the repair, not the artifact.**

**D-1 — spend is reported un-denominated, beside a grant that must denominate.** KCB §5 (MA-6) is
explicit: *"a spend ceiling denominates in a stated unit, or the cross-domain call is refused …
never convert silently"*, and agora's own grant carries `budget_unit` for it
(`grants/src/grant.ts:244`). The span carries `budget_units` and `actual_units` as bare numbers with
**no unit at all** — so a cross-domain exchange whose *ceiling* had to be denominated reports its
*spend* in a quantity nobody can interpret. **Reconciliation:** the record carries `budget_unit`,
and a consumer that cannot interpret it reports the exchange as unpriced rather than assuming its
own — the same fail-closed shape, one layer over.

**D-2 — `status` is documented as free-form and consumed as a closed enum.** The field's own comment
says *"whatever the emitter called it, not normalised"*, while `refused` (`assertions.ts:183`)
demands the literal `"refused"` from every span on the step. An emitter that says `"rejected"`,
`"denied"` or `"refusal"` produces a red verdict against a correct refusal. **Reconciliation:**
`status` is a closed enum — `ok` | `refused` | `error` — and a KCB §4.3d/§5 refusal MUST report
`refused`. A value outside the enum is *unrecognised*, never *ok*.

**D-3 — `capability` is a bare name, after ADR-0009 decided identity is not a name.** ADR-0009 fixed
a capability as `(name, semver version)` with an algorithm-prefixed `schema_id` so a forgotten bump
is detectable. A record naming only `capability: "compose"` cannot be attributed to a major, which
is exactly the attribution a spend or refusal report needs — and Studio's cost panel already resolves
a span against `manifest.capabilities.find(name === name)` (`studio/src/analytics.ts:116`), which is
the pre-ADR-0009 lookup. **Reconciliation:** `capability_version` and `schema_id` alongside the name,
OPTIONAL to emit and normative in meaning when present.

**D-4 — `tier` leaks one implementation's ladder into a shared vocabulary.** agora's tier ladder is
agora-local by design (the register, §2). As a koine field, `tier` must be an **opaque label whose
values are the provider's own**, tied to that provider's KCB §2.1 `cost.tier`, and never an
ecosystem-wide enum. Otherwise the clause quietly standardises one runtime's rungs — the failure
ADR-0013 avoided by refusing to name postures after a console's ladder. **Reconciliation:** specify
`tier` as provider-scoped and self-consistent with its own manifest; `tier_resolved` compares against
a value the *scenario* names, which is already how agora uses it.

**D-5 — the two consumers already disagree about absence.** The console fails
`cost_within_ceiling` when `actual_units` is absent (*"an unreported cost is not a zero cost"*);
Studio substitutes the manifest's `est_units` and counts the exchange as *estimated*
(`studio/src/analytics.ts:88`). Both are reasonable and they cannot both be the contract. Two
consumers of one vocabulary have already diverged **inside one repo**, which is the strongest
available evidence that absence semantics are a contract question. **Reconciliation:** absent means
*not reported* and MUST NOT be read as zero; a consumer MAY substitute a projection **only if it
reports the substitution**, as Studio does.

**D-6 — `verb` mis-cites its own vocabulary.** The field is documented as *"the KCB §4 verb:
invoke / fetch / subscribe / emit"*. KCB §4's verbs are discover / describe / invoke / subscribe /
fetch — `emit` is a **KCS §3 step**, not a bus verb. **Reconciliation:** the extension enumerates its
own domain explicitly (the five KCB §4 verbs plus KGP `emit`) rather than citing a section that does
not contain it.

**D-7 — the recognition point is narrower than the vocabulary.** Only stream frames are read
(§1.2), so an exchange reported on an `invoke` response cannot be observed at all, while the record
itself is transport-neutral. **Reconciliation:** state where a record may appear. If the answer is
*only on a stream the emitter publishes*, that is a real constraint with a real reason (ADR-0001
decision 7: an observer may not tap the wire between two other peers) and it belongs in the text; if
it is not, agora's reader is under-built and that is agora's bug, not koine's.

**D-8 — no correlation across a chain, beside a chain rule that already exists.** KCB §4.3e makes a
delegated leg ordinary traffic and binds it (*"a re-dispatch MUST NOT present a posture wider than
the effective posture it was invoked under"*), and agora already reads a **separate** delegated-leg
shape (`ObservedDispatch`: `dispatched_by`, `capability`, `admits[]`, `effect` —
`console/src/kcs/facts.ts:186`). The span's `id` is emitter-local with no parent, so two records for
the two halves of one dispatch cannot be joined. **Reconciliation:** either the record carries a
parent/exchange correlation, or the extension states that §4.3e's dispatch report is the carrier for
the chain and the record stays per-leg. What must not happen is two overlapping ways to say *this
call happened*, which is where D-1's unit rule and §4.3e's effect rule start disagreeing per-hop.

**D-9 — the fields ADR-0013 minted are missing.** `effect` (the class an invocation causes) and the
admitted set are the operands a posture gate decides on, and they are absent from the record — so an
exchange record cannot evidence a posture decision, which is the one control-plane property koine
folded most recently. **Reconciliation:** OPTIONAL `effect` and `admits[]`, defined by reference to
KCB §4.3a/§4.3b, never re-specified here.

**And the one that is not a divergence but a hole:** §1.3's reader-with-no-writer. No amount of
specification fixes it; the fold's own gate (§3g) is what does.

---

## 5. Alternatives considered

| Alternative | Why not |
|---|---|
| **Leave it as it is.** | It is already hardening: one package boundary crossed inside agora, one koine gate citing a run computed off it, and every new consumer raises the reconciliation cost. This is the *"behaviour with no contract"* pattern the portfolio's prior-art register already worries about, inside the reference implementation. |
| **Delete `spans.ts` and the three predicates' telemetry branch.** | Deletes working behaviour to restore a rule, and would turn a koine-cited green run red. The gap is a missing contract, not surplus code. |
| **Demote it to a declared console extension** beside `versioning.ts` / `authority.ts` / `flow.ts` / `posture.ts`. | Correct as an **interim** (§6) and insufficient as an end state: an extension is agora saying *"this is not §5"*, which is honest but leaves every other participant with no clause to emit against — and it cannot govern the §5 predicates it feeds, which are koine's. |
| **Add the fields to §5's predicates directly.** | Rejected the same way koine's own §7.1 evidence rejects it: the escape hatch works *because* §5 stays a closed, cited list. |
| **Adopt an existing telemetry format wholesale as the wire shape.** | Not rejected — **not yet decided**, and it is US-1 of the tasklist rather than a paragraph here. See §6.1. |

### 5.1 Prior art must be swept before this folds — dated, by koine

koine's method is not optional here. ADR-0010 records what it costs to discover *after the fact*
that a minted vocabulary stood on occupied ground, and ADR-0011 states the converse rule — *"with
nothing to profile, specifying would be inventing."* An exchange record with a start time, a
duration, a status, a caller and a callee is the most heavily prior-arted object in this whole
proposal: distributed-tracing span models and trace-context propagation are mature, standardised
work, and `grep -rni 'opentelemetry|otel|trace context|traceparent'` over koine's markdown returns
**nothing** — the sweep has never been run in this repo.

This document deliberately does **not** run it. agora is offline of the relevant sources here and a
sweep whose data points cannot be dated is worse than none (KCS §8's own convention is to state
every data point with its date so the claim ages visibly). What agora asserts is only the shape of
the question:

- If a standard vocabulary covers the record, koine should **profile by reference** and mint only
  the fabric-specific operands (KINP ids, `world`, the KCB verb, the ceiling and its unit) — the
  ADR-0006/ADR-0010 projection discipline.
- If it does not, koine mints, and says in the ADR *what it read and on what date* — so the next
  reader can check whether the answer still holds.
- Either way, the sweep is a **gate on the fold**, not a footnote after it.

---

## 6. Consequences

**For koine.** One ADR, one minor KCS revision, one pressure-test scenario, one changelog entry —
and DR-10's neighbourhood gets tidier: §7.1's *"does a runner declare its vocabulary version"* half
gains a second instance (§3e), and §7.3's report-shape question gains a defined control-plane record
to report.

**For agora.** `spans.ts` is rewritten against folded text — which is what `55` said it would do
when it merged on 2026-08-21 — the interim declaration (§6.1) is deleted in the same change, and the
divergences in §4 are reconciled in the reader, the console's predicates and Studio's panels
together. A `55`-shaped follow-up tasklist is the last story of §7's tasklist and is agora's, not
koine's.

**For everyone else.** A provider that wants its exchanges observable gets a clause to emit against
instead of a TypeScript file to read, and a second console gets a vocabulary to implement instead of
a reference implementation to copy.

**Cost of not doing it.** Every consumer added before the fold is another reconciliation, and the
next one is not inside agora — Studio already takes `spans` from its host.

### 6.1 The interim, until koine decides

While this is un-ratified, agora holds the line the register drew rather than widening the surface:

- The vocabulary is described as **proposed, not ratified**, wherever agora documents it — done in
  this change for `console/README.md` and `studio/README.md`.
- No new field, no new consumer, and no new emitter is added on the strength of this draft.
- The three §5 predicates keep their current behaviour, which is now written down (§3f) rather than
  merely implemented.

---

## 7. The koine-side tasklist

[`koine-tasklist-kcs-emitted-telemetry.json`](koine-tasklist-kcs-emitted-telemetry.json) — koine's
`tasks/chief/` shape, `project: "koine"`, ready to copy into that repo unchanged. Five stories, in
dependency order:

| Story | What it is |
|---|---|
| **US-1** | The dated prior-art sweep (§5.1). Its outcome decides *mint* vs *profile by reference*, so it runs first and nothing else may pre-empt it. |
| **US-2** | The ADR is filed in koine, next free agnostic number, deciding §3a–§3g including what US-1 found. |
| **US-3** | KCS gains the section and the §5 evidence-precedence rule; the version moves 0.3.0 → 0.4.0 with the classification stated; the nine divergences of §4 are each folded or explicitly declined. |
| **US-4** | A pressure-test scenario exercises it — including the negative paths: un-denominated spend, absent cost, an out-of-enum status, and a record declaring a vocabulary version the runner does not implement. |
| **US-5** | The downstream marker (agora's work, per ADR-0001): `spans.ts` rewritten against folded text, one real emitter over a live link, the interim declaration deleted. |

**Maintenance rule**, as for [`kft-findings-for-koine.md`](kft-findings-for-koine.md): when koine
folds this, the page stays and gains its resolution and the clause that closed it. It is deleted
only if the vocabulary is.
