# What agora ships that koine does not specify — the sorted register

> **Status:** Current · **Updated:** 2026-09-23 · **Owner:** agora

`koine specifies, agora implements` is the rule (ADR-0001,
`../../../koine/decisions/ADR-0001-control-plane-topology.md`). Where agora ships a behaviour no
koine clause covers, the rule has been bent — but **not always wrongly**. A runtime is entitled
to internal detail; a *reference* runtime that two organizations read to learn what the contracts
mean is not entitled to invent contracts in the same breath.

So this page **sorts** rather than sweeps. Every uncontracted surface gets exactly one of three
verdicts, and the ones that are fine are said to be fine, by name, so a reader can tell the
difference between a surface that was examined and one that was missed.

| Verdict | Means |
|---|---|
| **BELONGS IN KOINE** | Cross-organizational. Another implementation must agree with agora on this or the two cannot interoperate. The repair is a koine ADR + spec change, not a deletion here. |
| **AGORA-LOCAL BY DESIGN** | A runtime detail of *this* implementation. Correctly uncontracted — koine specifying it would over-constrain every other implementation. |
| **SELF-DECLARED EXTENSION** | Already governed as an extension: named as such in code, mapped to the koine finding it discharges, reported to a reader as "this is not §5". |

A second axis matters as much as the verdict, and is carried in its own column below:

**Does anything outside agora already read it?** A shape koine's own gate cites is a live contract
change; a shape nothing external reads is a proposal that can be argued at leisure. Exactly one
entry is in the first class today.

---

## 1. BELONGS IN KOINE

| # | Surface | Where | Read outside agora? |
|---|---|---|---|
| 1 | ~~The emitted-exchange (span) vocabulary~~ — **CLOSED 2026-09-12**: koine folded it as KCS 0.4.0 §9 + §5.1, and the surface was rewritten against the ratified text | was `console/src/kcs/spans.ts`; now `console/src/kcs/exchange.ts` + `console/src/kcs/evidence.ts` | No — and there is nothing left to read that koine does not specify |
| 2 | The KCS run-evidence document and its content address | `console/evidence/kcs-live-run.json`, `console/src/live/evidence.ts`, `console/src/kcs/archive.ts` | **YES — koine's ratification gate cites the path and quotes the `sha256-…`** |
| 3 | The §5 vocabulary drift: `media_map_complete` in, `structure_matches` out | `console/src/kcs/assertions.ts:58` | **YES — koine wrote it down as finding DR-10 and named the fix as downstream work** |
| 4 | How a spend ceiling travels, and how spend is reported back | `clients/sdk/src/openai.ts:40`, `schemas/src/manifest.ts:97`, `provider-router/src/agora_provider_router/router.py:110` | Exported on the one publishable SDK surface; no known external consumer |
| 5 | The minted-grant wire document | `grants/src/grant.ts:219` | No — the three relying parties are all agora's |
| 6 | Which key identifies a **provenance** record in a KGP §2 pack | `schemas/src/axes.ts` (`PACK_ID_KEYS.provenance`), `knowledge/src/pack.ts` (`PackAgent.id`) | No known external reader — but any peer's pack is read through it |
| 7 | How a request says **where it may be computed** — the `accept_tiers` operand | `provider-router/src/agora_provider_router/ladder.py` (`parse_accept_tiers`), `router.py` (`TierRefusal`) | No — request-side only, on the router's own surfaces |

### 1.1 The span vocabulary — argued explicitly

This one is different in kind from the other four, and the difference is the whole finding.

`tasks/chief/completed/55-kcs-observability-rewrite.json:6` states its own gate verbatim:

> koine has no emitted-telemetry contract yet (KCB §4 fixes discover/describe/invoke/subscribe/fetch
> and nothing about observability) … When koine ratifies a KCS emitted-telemetry (observability)
> extension, rewrite `spans.ts` and the §5 control-plane assertion vocabulary against it … **Cross-repo:
> gated on the ratified koine extension.**

The extension was never ratified. `grep -rni 'telemetry\|observab\|\bspan\b' ../koine/specs/*.md`
returns KFT §6's *training*-telemetry stream (a different thing — training progress on a
`subscribe`, not an exchange record) and nothing else. `conformance-scenario.md` contains none of
the three words. The tasklist shipped anyway.

What shipped:

- **`ObservedSpan`** (`spans.ts:27`) — thirteen fields: `id`, `provider`, `caller`, `verb`,
  `capability`, `world`, `tier`, `status`, `budget_units`, `actual_units`, `started_at`,
  `duration_ms`, `entities[]`.
- **A recognition rule** — a frame is an exchange record iff it carries `kind: "exchange"`
  (`SPAN_KINDS`, `spans.ts:53`) or nests its fields under a `span` key (`SPAN_CONTAINERS`,
  `spans.ts:56`), *and* names a `verb` or a `capability`.
- **Three of KCS §5's five control-plane predicates evaluated off it.** `tier_resolved`,
  `cost_within_ceiling` and `refused` called `context.log.spansForStep(id)`. §5 is ratified text and its predicates are koine's.
  **Corrected 2026-08-26** (this entry first said the shape was the *only* evidence agora accepts —
  it is not): each predicate falls back to the step's own outcome when no record is present, but
  where a record **is** present it *dominates*, and a record missing the operand fails the assertion
  outright. So the same scenario can be graded differently against two participants that differ only
  in whether they emit — see [the draft ADR](koine-adr-kcs-emitted-telemetry.md) §3f, which proposes
  making that precedence rule normative rather than downstream-invented.

Three things make this the sharpest instance rather than one more item on a list:

1. **It named its own gate and passed through it.** A surface nobody claimed was contracted is a
   gap; a surface whose own tasklist said "gated on the ratified koine extension" and then shipped
   un-gated is a fork with a paper trail. Nothing noticed for weeks. (`US-3` of this tasklist is
   the check that would have.)
2. **It is a reader with no writer.** Nothing in agora *emits* a span. `apr_router`, `apr_mcp`,
   `apr_subscribe` and the trainer emit no `kind: exchange` frame and no `span` envelope; every
   occurrence outside `spans.ts` is a test fixture. So the shape is not a description of traffic
   agora produces — it is a **demand agora makes of every other participant**, published only as
   TypeScript. A provider in another organization that wants its exchanges observable by a KCS
   console has to read `spans.ts` to find out what to emit.
3. **It is already hardening.** `ObservedSpan` has left the console: `studio/src/analytics.ts:1`,
   `studio/src/App.tsx:23`, `studio/src/messages.ts:8` and `studio/src/MessageViewer.tsx:3` all
   import the type across a package boundary, and Studio's cost, latency, traffic and
   capability-usage panels are computed from it. Every consumer that reads the shape from agora
   rather than from koine makes the reconciliation more expensive.

**Verdict: BELONGS IN KOINE — and it went there. CLOSED 2026-09-12.**

Not "delete it" then, and not deleted now: this register's own maintenance rule is that *the entry
stays and gains the clause that closed it; an entry is deleted only when the surface is*. Everything
above stands as the record of what was true until koine ratified the clause, and what follows is the
close.

koine published **KCS 0.4.0** on 2026-09-12 (read here at `bcc9c48`), folding
[the proposal](koine-adr-kcs-emitted-telemetry.md) as **§9, the exchange record**, together with
**§5.1, the evidence-precedence rule** — which koine published *with* it, on the argument §3f of
that draft makes: §9 is unsafe without a stated precedence, because two conformant runners resolving
one disagreement differently produce different conformance reports from one run.

**The clause that closed it, and what the rewrite had to correct.** `spans.ts` is gone.
`console/src/kcs/exchange.ts` reads §9's fields and no others — §9(b)'s `kind` discriminator (the
`span:` envelope was agora's own and koine minted none), KCB §7.1's `{ name, version }` pair rather
than the bare `capability` name, `callee` and `refs` under koine's spellings, §9(c)'s `ceiling` and
`spend` as amounts that each **state their unit**, §9(d)'s CLOSED four-token `status`, and §9(e)'s
`tier` as the **provenance trust tier** and no other axis. `console/src/kcs/evidence.ts` is §5.1.
Three of the corrections are defects this register did not have the contract to name:

1. **The precedence was backwards.** The correction dated 2026-08-26 above is the fact; §5.1(a) is
   the rule it was missing. A record *dominated* the runner's own observation, and §5.1(a) says a
   direct observation outranks an attributed record **always** and forbids the reverse ordering —
   because emission is optional and droppable, so a record is a declaration and not a measurement,
   and conformance evidence a subject can author is not evidence.
2. **The binding was by log adjacency.** `spansForStep(id)` filtered records by which step the log
   happened to be recording — the one basis §5.1(b) rules out by name. Records now bind on the facts
   they state, which moved one real assertion: `kcs:cross-owner-posture` asserted
   `cost_within_ceiling` over the *subscribe leg the record arrived on* rather than the *invoke leg
   the record is about*.
3. **agora's own sample emitters were non-conformant.** They carried KCB **price** tiers (`free`,
   `paid`) and **ladder rungs** (`local-model`) in `tier`, which §9(e) reserves for the provenance
   trust tier. §5.1(e) is explicit that such a record is not a disagreement about the tier — it is a
   non-conformant record, reported rather than compared — so the reader reports it and the fixtures
   were corrected.

The KCS pin advanced 0.3.0 → 0.4.0 in the same change, its `DECLARED_LAGS` entry was deleted, and
`GATE_DECLARATIONS`' `55` entry was **re-verdicted `ratified`** (not deleted — a deleted entry fails
the same tasklist again as *undisclosed*). Point 3 above — *it is a reader with no writer* — is
unchanged by the fold and is no longer a defect: §9(a) says in terms that a participant emitting no
record is fully conformant, and what §9 fixes is observation, not instrumentation.

*Not in scope of that ADR, and named here so it is not mistaken for part of it:* the console's
`FeedPlane` value `'control'` (`console/src/monitor/feed.ts:26`) is a fourth bucket beside KCB
§2.1's three data planes. It is a display filter in a React feed, never on a wire — **AGORA-LOCAL
BY DESIGN**, and its own doc comment already says so.

### 1.2 The run-evidence document — the urgent one

KCS §4.4 requires a conformance report to be "content-addressable and archivable" and stops there:
no field list, no canonicalization rule, no hash. agora supplied all three
(`archive.ts` — `sha256-` over canonical JSON with wall-clock excluded; `evidence.ts` — the same
split over a whole suite run), and koine now depends on the result in five places:

- `koine/CLAUDE.md:468` and `koine/ROADMAP.md:247` — cite the artifact by path;
- `koine/specs/README.md:162` — the ratification gate's evidence;
- `koine/scenarios/README.md:218` and `koine/scenarios/e2e-worlds-to-fabric.md:388` — quote the
  address, `sha256-2d9e6c43…c17bb3`, as the citable identity of the run;
- `koine/docs/reference/kcs-encoding-gate-verification.md:66` — records that it is regenerable by
  one committed command.

koine is promoting specs on the strength of a document format agora invented and koine never
specified, and the address it quotes is only stable because of a canonicalization rule that lives
in one TypeScript file. A second console would mint a different id for the same run, and koine's
citation would not resolve against it. **This is the entry that cannot wait**, and it is the same
question KCS §7 open question 3 already carries (*"a report-shape question as much as a
payload-retention one"*) — so koine has the slot open.

### 1.3 The §5 vocabulary drift

`ASSERTION_PLANES` (`assertions.ts:58`) declares `media_map_complete`, which KCS §5 names nowhere,
and omits `structure_matches`, which is what KCS 0.3.0's determinism fold *is*. `assertions.test.ts:90`
guards the list with `toHaveLength(18)` — and eighteen is coincidentally the size of both lists, so
the guard passes on a vocabulary that has drifted in two directions at once, while every encoded
document declares `kcs_version: 0.3.0`.

This is not a discovery. koine already recorded it as **DR-10**
(`koine/scenarios/kcs-format-stress.md:190`, restated in `conformance-scenario.md:165`), graded it
**High**, and named the repair: *"Fixing the count gate into a drift gate against koine's §5 is
downstream work (ADR-0001); unowned today."*

Listed as BELONGS IN KOINE because the *reconciliation* is koine's call, and there are two
directions it could go: §5 adopts `media_map_complete`, or agora demotes it to a declared console
extension beside the four in §3 below and implements `structure_matches`. Either way the count gate
becomes a drift gate against koine's text — the same shape as `check-koine-pins`. **Unowned here
too**: this register does not claim it, and no story in this tasklist fixes it.

### 1.4 How a ceiling travels, and how spend comes back

KCB §5 fixes `budget_units` as a number a grant carries, and §3 fixes a projected cost the registry's
path search returns. Neither says how a ceiling reaches a provider on an invoke, nor how a provider
reports what the call actually cost. agora answered both:

- **Request side.** `auth.budget_units.{supported, header, request_key}` — a sub-block agora hangs off KCB §2's
  `auth`, which `schemas/src/manifest.ts:97` leaves open (`[key: string]: unknown`). The default
  header name is `X-Agora-Budget-Units` (`clients/sdk/src/openai.ts:40`), and a provider that
  publishes its own wins. This is the *good* version of an invention — self-describing, defaulted,
  and `honorsBudgetUnits` tells a caller the ceiling will be ignored *before* it spends. It is still
  a shape koine does not define, on agora's one publishable surface.
- **Response side.** The `cost` block — `currency`, `budget_units`, `projected_units`,
  `actual_units` (`router.py:121`), read back by `console/src/kcs/wire.ts:234`. KCB has no
  actual-cost report at all; §4.4d's `quoted_cost` (0.5.0) is request-side.
- **Which ceiling this is (agora:80 US-2).** KCB §5 gives the ceiling a *scope* — the grant —
  and `conformance-scenario.md` says `cost_within_ceiling` is "a KCB property accumulated across
  a chain of invocations". Neither gives the wire an operand naming that scope on an `invoke`,
  so nothing on the request says *these two calls spend the same money*. agora added one:
  `budget_id` / `X-Agora-Budget-Id`, declared on the card beside the ceiling as
  `auth.budget_units.{accumulates, id_header, id_request_key}` and enforced by the router's
  spend ledger (`provider-router/src/agora_provider_router/budget.py`, `apr_budget.erl`). A
  request that declares none is bounded per request exactly as before. The **outcome** side of
  it is uncontracted too — a `budget` block carrying `spent_units`, `remaining_units`,
  `completed` and an `exhausted` flag, so a consumer can render a spent budget as a state rather
  than as a failure.

**Verdict: BELONGS IN KOINE.** A ceiling that crosses an authority boundary is exactly MA-6's
subject, and two governance domains that spell the ceiling differently do not have a ceiling.
The accumulation operand is the same argument one turn further on: a ceiling koine says is
accumulated across a chain, with no way on the wire to say which chain, is accumulated by
whoever happens to hold the calls — which is a per-deployment answer to a normative question.

### 1.5 The minted-grant document

KCB §5 fixes what a grant *means* — verb + scope + `budget_units` — and explicitly leaves issuance
to the host's infrastructure. agora's issuer mints a concrete wire document (`grants/src/grant.ts:219`):
`IssuedGrant` adds the issuing host's KINP id, the principal, a **mandatory** expiry, a
`GrantSignature` (base64url over canonical grant bytes, ed25519), and — on an attenuated grant — a
fingerprint of the parent.

The reasoning is good and written down (no ledger means no revocation list, so ageing out is the
only withdrawal there is). The problem is scope: KCB 0.4.9's MA-6 made grants a **federation**
concern, and a grant that crosses an authority boundary must be verifiable by a relying party
agora did not write. Today all three relying parties are agora's own, pinned to each other by
`grants/src/relying-party.test.ts`, so nothing is broken — which is exactly why this can be argued
without urgency.

### 1.6 The provenance record's identifier — a key nobody wrote down

koine's `grounding-pack.schema.json` is exact about three of the four §2 record sections and
silent about the fourth. `entities` are keyed by a required `csid` ("never a producer-local ad-hoc
id"); `assertions` and `links` by a required content-addressed claim `id` (§3). `provenance` is
modelled as a bare `{"type":"object"}` — no key, no requirement, nothing.

agora reads that section's identifier as `id` (`PACK_ID_KEYS.provenance`), which is what agora's
own producer emits (`PackAgent.id`). It is a **guess dressed as a contract**, and since agora:83 it
is a load-bearing one: both halves of the §7.2 egress report — `EgressViolation` on the consumer
side, `WithheldRecord` on the producer side — now name a violating record by its section's key.
Point that at a conformant peer whose provenance records key on something else and the report names
a column that peer does not have, which is exactly the operator-facing failure agora:83 fixed,
arriving from the other direction.

Cross-organizational by construction: the whole point of a pack is that agora reads someone else's.
`pinakes` feeds both `lugh` and `insimul`, and its `contracts/egress-policy.json` sets
`"onViolation": "reject-with-report"` — a report is half of that contract, and this is the one
section where agora cannot say what a report should call a record.

**Proposed fold — koine's call which:**

1. **`provenance[]` items gain a required identifier**, the way the other three sections have one.
   PROV-shaped records already carry an agent/activity identity in every serialization agora has
   seen; naming it in the schema costs nothing and makes the section addressable.
2. **koine states that provenance records are *not* independently addressable**, and are only ever
   reached through the assertion that references them. Then agora's row is wrong in a different
   way — the fix is to report a provenance violation by its *referring assertion*, and
   `PACK_ID_KEYS` loses the row rather than gaining a contract.

Either answer closes it. What cannot hold is agora shipping a key koine never named, on the path
that decides whether knowledge may leave a tier. Argued in full, with the sweep that found it, in
[the pack-record identifier sweep](pack-record-identifier-sweep.md) §4.

### 1.7 How a request says where it may be computed (agora:87)

KGP §7.2 classes a fact `exportable` or `local-only`, and a `local-only` fact MUST NOT cross a
boundary. A consumer that classifies its content before building a prompt — which is the right
place to classify — then has to **say so on the call**, and koine gives it no operand to say it
with. KCB §5's `budget_units` is the nearest thing on the wire, and it is the wrong thing: a
ceiling of `0` lands on this router's free placeholder rung, which is a deterministic stand-in
rather than a model running on this host. Answering "may not leave the host" with "may not spend"
is a coincidence of one gateway's ladder, not a contract.

So agora added one: `accept_tiers` / `X-Agora-Accept-Tiers`, a set of tiers a request will be
served from, honoured per request, composed with the ceiling by intersection, and **refused**
(`TierRefusal`, HTTP 503) when this host has no rung inside the declared set — rather than
downgraded to a hosted rung or answered by the placeholder.

Two things make this a finding rather than a detail:

- **The question is koine's and the vocabulary is agora's.** The tokens are the tier ladder, and
  §2 of this register already says the ladder is correctly agora-local — a conformant peer may
  have one backend or none. A caller therefore has to know *this gateway's rung names* to express
  a KGP §7.2 constraint, and two peers that spell "compute this here" differently do not have the
  constraint. KCB §4.3b is the precedent and the warning at once: koine made autonomy posture a
  set of admitted **effect classes** with no rung names and no total order, precisely so a boundary
  declaration would not be a vendor's topology. A boundary-of-computation declaration wants the
  same treatment and does not have it yet.
- **It names a tier, not a network.** `local-only` means "the mlx-serve and Ollama rungs", and a
  local rung an operator pointed at a non-loopback address is still reached over a network
  (`Backend.bind`, [local-backend-posture.md](local-backend-posture.md)). That is reported and not
  judged, here as everywhere — but it is the gap between what the operand is called and what a
  KGP §7.2 caller wants, and it exists because the operand can only speak the vocabulary agora has.

The operand is declared where a caller can read it before dialing — the manifest body carries its
shape (`supported`, both spellings, the tokens, the aliases, and `unserved: "refused"`) and
`/doctor` carries what this host can honour, per modality. Those declarations inherit this
finding: they are agora's vocabulary in a KCB document a peer indexes, and the shape a *contracted*
version would take is koine's to choose. The full surface, both declarations and the refusal, is
in [the tier-declaration reference](router-tier-declarations.md).

**Verdict: BELONGS IN KOINE.** The refusal is the part that must be agreed: a peer that answers a
`local-only` request from a hosted model has not failed a preference, it has crossed a boundary.

---

## 2. AGORA-LOCAL BY DESIGN

Uncontracted, and correctly so. koine specifying any of these would tell every other implementation
how to be agora.

| Surface | Where | Why it is not koine's |
|---|---|---|
| The tier ladder — `paid → mlx → local → placeholder`, the unconditional terminal tier, `AGORA_<MODALITY>_LADDER`, `AGORA_PREFER_LOCAL` | `provider-router/src/agora_provider_router/ladder.py`, `provider-router-erl/src/apr_ladder.erl` | koine has no ladder concept. This is one gateway's answer to "which backend next"; a conformant peer may have one backend or none. |
| The out-of-band routing report and its headers — `X-Agora-Tier`, `X-Agora-Provider`, `X-Agora-Cost-Units`, `X-Agora-Model`, and `routing.attempts[]` | `router.py:110`, `apr_*_handler.erl` | An OpenAI-compatible gateway's own story about a call it served. Nothing in KCB asks for it and nothing outside the router reads it. (`X-Agora-Budget-Units` is **not** here — see §1.4.) |
| `/doctor` and `apr_router:dispatch_state/0` | `provider-router*/` | Operator introspection, pinned byte-for-byte between the two routers by `apr_conformance_SUITE` — an agora-internal contract, deliberately. |
| The SSE surface on `POST /v1/chat/completions` — the `"stream": true` opt-in, the chunk shape, the routing-report trailer — **and the `streaming` block the manifest declares it with** (agora:86) | `provider-router/src/agora_provider_router/streaming.py`, `manifest.py`, `provider-router-erl/src/apr_streaming.erl` | The route is OpenAI's, not koine's: KCB §4 `invoke` is request/response on MCP and A2A, and this router's SSE lives on neither. A declaration *about* a surface koine does not specify is not koine's to specify either. **Caveat:** the capability block does ride in a KCB manifest a peer indexes, so the general question — how a KCB capability says an invocation may be delivered incrementally — is real; it belongs with KCB §4.2 subscription flow, not with this key, and is not raised as a finding on the strength of one gateway's OpenAI route. |
| The `AGORA_*` env prefix and `RouterConfig.env`'s retain-only-that-prefix rule | `config.py` | Deployment configuration, plus a secrets-hygiene rule about `repr`. |
| `agora.studio.config/v1` | `studio/src/config.ts:57`, `examples/local-inference/src/topologies.ts:48` | **Excluded from this sweep by name** (see §4). A UI shell's own document for "which peers am I looking at"; Studio ships with no cast and this is how a user supplies one. |
| Studio's topology / health / analytics model | `studio/src/{backbone,checks,analytics}.ts` | An observer's view model. *Caveat:* `analytics.ts` is typed on `ObservedSpan` and therefore inherits §1.1 — the view model is local, the shape it reads is not. |
| The console's `ObservationLog` entry record and `Sighting` | `console/src/kcs/log.ts` | KCS §4.2 fixes what an entry must *stamp* (participant, plane, KINP ids, transaction time) and agora stamps all four. The record type is the executor's, in-process, never on a wire. |
| `FeedPlane`'s `'control'` value | `console/src/monitor/feed.ts:26` | A display bucket, not a KCB §2.1 plane. Its own comment says so. |
| The stand-in mechanism's *implementation* | `console/src/kcs/standin.ts` | The concept is **contracted** — KCS §2 delta N. What is local is how a fixture is matched and stamped. |
| `SPEC_VERSIONS`, `DECLARED_LAGS`, the pin-drift gate and the hold policy | `schemas/src/versions.ts`, `schemas/src/conformance/koine-pin-drift.ts` | agora's governance of agora's own claims about koine. koine has no business specifying how a downstream tracks it. |
| `SDK_API`, `KOINE_PLACEHOLDER_AUTHORITIES`, the cross-language fixtures under `registry/src/fixtures/` | `clients/sdk/src/index.ts`, `console/src/scenarios/library.test.ts` | Repo hygiene devices — an enumerated export surface, an allow-list, and capture files that pin two languages to one artifact. |
| The trainer's `modality × method` dispatch key, and engine-out-of-process refusal | `trainer/src/agora_trainer/manifest.py`, [agora ADR-0001](../decisions/adr-0001-trainer-engine-out-of-process.md) | KFT §3.1 gives both facets; that agora *dispatches* on the pair is its implementation. The engine boundary is already an ADR — the correct home for an agora-local decision. |
| The Rust `path-index` crate | `registry/` | A data structure behind a contracted surface. |

---

## 3. SELF-DECLARED EXTENSION

Four console extension chapters, merged by `console/src/kcs/extensions.ts`. Every one is a
predicate KCS §5 provably cannot express, each mapped to the koine finding it discharges, each
filed as **evidence for KCS §7 open question 1** (*"fixed core + an escape hatch"*) rather than as a
demand on ratified text. §5 stays a closed citation; a name in both lists fails
`assertions.test.ts`; an unknown predicate still fails and a declared-but-unimplemented one is still
pending.

| Chapter | Discharges | koine finding |
|---|---|---|
| `versioning.ts` | KCB §7 capability lifecycle | `e2e-live-schema-mutation.md` **V-8** |
| `authority.ts` | KCB §3.1 / KMI §7.1 authority boundary | `e2e-multi-authority.md` **MA-11** |
| `flow.ts` | KCB §4.2 subscription flow | `kcb-subscription-firehose.md` **BP-6** |
| `posture.ts` | KCB §4.3 autonomy posture | `kcb-cross-owner-posture.md` **AP-1 / AP-7** |

This is the governed shape, and it is what §1.1 is missing. koine's own §7 open question 1 records
the mechanism working: *"both sets were built as declared console extensions and reported as such
rather than smuggled into §5 … that is the leaning working, produced by construction rather than by
argument."*

**Note the asymmetry that makes §1.3 a real finding:** the extension chapters are scrupulous about
not touching §5, while §5's own list has quietly gained a name and lost one.

---

## 4. Deliberately excluded from the sweep

Named so a reader does not have to wonder whether they were missed:

- **`console/src/kcs/versioning.ts` and `console/src/kcs/authority.ts`** — self-declared and
  well-governed. Listed in §3 for completeness; not findings.
- **`console/src/kcs/flow.ts` and `console/src/kcs/posture.ts`** — the same class, and **not** named
  in this tasklist's exclusion list. Swept, and they land in §3 with the other two: same declaration
  discipline, same koine-finding mapping, same reporting. No action.
- **`studio/`'s `agora.studio.config/v1`** — agora-local by design. Listed in §2; not a finding.
  (Its `ObservedSpan` dependency *is* — §1.1.)
- **The tier ladder and `X-Agora-Tier`** — agora's own. Listed in §2; not findings.

---

## What this register does and does not commit to

It commits to a verdict per surface, and to the urgency ordering: **§1.2 first** (koine already
depends on it), then §1.1 (the one that declared a gate and shipped through it), then §1.3, §1.4,
§1.5, §1.6 at leisure.

It does **not** fix anything. §1.1's repair is
[a draft ADR proposed to koine](koine-adr-kcs-emitted-telemetry.md) — a *proposal*, because agora
does not edit koine's specs (ADR-0001). The offline check that reports when a tasklist declares a
koine gate and ships without it now exists: `schemas/src/conformance/gated-ship-report.ts`
(`make check-gated-ships`), whose `GATE_DECLARATIONS` register carries `55` as **SHIPPED AHEAD**
and re-checks the claim against `koine/specs/conformance-scenario.md` on every run — printing it
red *or* green, and going red the day koine folds the clause so the disclosure cannot outlive its
gap. §1.2, §1.3, §1.4 and §1.5 are recorded
here and unowned; recording an unowned debt is the point of a register, and the alternative is the
`55` pattern again.

Maintenance rule, same as `kft-findings-for-koine.md`: when koine folds one of these, the entry
stays and gains its resolution and the clause that closed it. An entry is deleted only when the
surface is.
