/**
 * The koine spec versions this build of the commons implements.
 *
 * ## Where the pins live
 *
 * Read off koine's own spec headers (`../koine/specs/<spec>.md`, the `**Spec version:**` line) —
 * never from memory and never from another agora file, because the pins exist in FOUR languages:
 * here; as `agora_provider_router.KCB_VERSION` and `agora_trainer.KCB_VERSION` + `KFT_VERSION` in
 * Python; as `apr:kcb_version/0` in Erlang; and as `KMI_VERSION` in `translation-core` and `KCB_VERSION` in
 * `translation-service` (Rust).
 * `provider-router/tests/test_skeleton.py`, `trainer/tests/test_skeleton.py` and
 * `apr_conformance_SUITE` read this file and assert the others agree with it (the translation
 * service's through the card `registry/src/crawl.test.ts` indexes) — that keeps the
 * polyglot split honest, but only against ITSELF. Bump them all together, and take each value from
 * koine's header when you do.
 *
 * What compares this table to KOINE is the drift gate, `conformance/koine-pin-drift.ts`: it reads
 * the `**Spec version:**` header out of each spec named in the register below and fails the schemas
 * gate when a row disagrees (loudly SKIPPED, never silently passed, where no koine sibling is
 * checked out). So a row that lags koine has to be a deliberate entry in that register — it can no
 * longer be an oversight nobody notices.
 *
 * ## The policy — TRACK-CURRENT, ratified or candidate alike
 *
 * Every row below names the version in koine's spec header **today**, whatever that spec's status
 * is — or, where it cannot honestly, HOLDS with a declaration that names both versions (see
 * `DECLARED_LAGS`, whose keys are the rows held today). All six are **Candidate** — KINP joined at
 * its 0.3.0, KCS at its own, and KGP, the last **Ratified** row, at its 0.6.0, which narrowed
 * conformance — and the rule was written to be indifferent to that: a ratified row would be pinned
 * exactly as these are.
 * The rule is uniform on purpose — a mixed table (one row current, another held at its last
 * ratified version) states no rule at all, so nobody can tell a decision from an oversight.
 *
 * Why track-current rather than hold-at-ratified, or pin-forward-only-when-additive:
 *
 * 1. **koine publishes exactly one text per spec.** There is no archive of superseded versions, so
 *    a pin to a last-ratified version names a document no reader can retrieve. The pin would stop
 *    meaning *what this build implements* and start meaning *what it once implemented*. koine
 *    states the same rule for its own cross-spec pins (`fine-tuning.md`'s header, "track-current,
 *    `MAJOR.MINOR.x`") — agora's pins on koine follow koine's pins on koine.
 * 2. **The commons is what candidacy is waiting on.** Each candidate spec's status note names its
 *    re-ratification path, and those paths are runtime work — scenario re-runs against the new
 *    shape (KCB §2's AgentCard extension, KMI §4's OTIO model). A commons that waits for
 *    ratification blocks the ratification that waits on the commons.
 * 3. **Candidate here means "not yet re-validated", not "unstable draft".** The status notes name
 *    what re-opened validation and what closes it, so the risk a candidate pin carries is bounded
 *    and legible rather than open-ended.
 *
 * The cost, stated rather than wished away: a candidate spec can still move, and each move costs a
 * lockstep bump across four languages plus every fixture that stamps the version. That is accepted
 * deliberately — and the drift gate that reads koine's own headers is what makes that cost land on
 * the next `make check` rather than at the next audit.
 *
 * What track-current does **not** mean:
 *
 * - **It is not a claim to a shape this build has not implemented.** A pin says *this build
 *   implements that text*. When a revision requires a shape change agora has not made, the row
 *   advances only if the spec's own transition clause keeps the old shape conformant meanwhile;
 *   otherwise the row holds and records the reason + the condition that moves it (see the register
 *   below — that is what a deliberate lag looks like, and every key of `DECLARED_LAGS` is one,
 *   re-checked against koine's headers on every run). KFT 0.6.0 is the worked example of the
 *   *other* branch: §3.4 says in its own text that an absent `resume` leaves every clause it folded inert, so the
 *   old shape stays conformant, and the rules that bind even a non-resuming provider are
 *   implemented — the row advances on the transition clause PLUS the work, never on the clause
 *   alone.
 * - **It is not auto-following a MAJOR.** A major is breaking by definition, so it lands as its own
 *   change alongside the shape work, never as an edit to this table.
 *
 * ## The tolerance — where a version difference is already forgiven, and where it is not
 *
 * The pins are not all enforced the same way, so "the pin moved" costs different things per row:
 *
 * - **Majors only (forgiving).** KGP pack ingest — `resolver/src/grounding.ts` reads the §2
 *   envelope and refuses only a different *major*, because that module's envelope + §4.2 link
 *   relations are unchanged across 0.x minors. A conformant producer that moved to koine's newest
 *   KGP before agora did is admitted either way; the pin advance changes what agora *emits*
 *   (`knowledge/src/pack.ts`), not what it accepts.
 * - **A stated range of minors.** KCB manifests at the index (`isCompatibleKcbVersion`,
 *   `manifest.ts`) are read from 0.3 through 0.5 (`KCB_READABLE_MINORS`), whatever this table pins.
 *   KCB §2 names the payload's shape family in the extension URI, which has not moved since 0.3.0,
 *   and says readers and cards across those minors interoperate in both directions. A minor nobody
 *   here has read is still refused. So the KCB pin says what agora implements and emits, and moving
 *   it makes no peer unreadable.
 * - **Major AND minor (strict, pre-1.0).** KCS scenarios (`isCompatibleKcsVersion`, `scenario.ts`)
 *   refuse a different minor below 1.0, pre-1.0 minors being breaking by convention. Advancing that
 *   row makes every fixture still declaring the old minor unreadable, so a KCS bump moves its
 *   fixtures in the SAME change or the gates go red. The relation registry's
 *   own `registryVersion` follows the same rule (`isCompatibleRegistryVersion`) but is
 *   declared by each deployment's own predicate mapping, not by this table.
 * - **No predicate at all.** KINP, KMI and KFT have no compatibility check in this build: KINP is
 *   reported in `resolver` health, KMI is stamped onto emitted OTIO metadata (`translation/`), and
 *   KFT is stamped on a finetune job — where `trainer` echoes the caller's `kft_version` when it
 *   sent one. For these three the pin is a statement of what agora emits, so a moved row changes
 *   bytes rather than admissions, and Studio reports a peer's mismatch as UNJUDGED
 *   (`studio/src/checks.ts`) — the honest verdict when `@agora/schemas` states no rule to judge by.
 *
 * ## Per-row register — status, and any deliberate deviation with the condition that ends it
 *
 * | Row | koine status | Tracks koine's current version | Note |
 * |---|---|---|---|
 * | **KCB** | Candidate | no | **Held at 0.4.9** — the declaration is in `DECLARED_LAGS`, and this row is current through 0.4.9. The one deliberate implementation lag this row used to record — agora emitting the *legacy* manifest-extension namespace root where KCB §2.3b requires the `w3id.org` root of a producer — ended when `chief/72-kcb-extension-uri-migration` moved the emitted string and re-emitted the byte-for-byte conformance corpus. agora is inside §2.3's dual-accept window: it emits the `w3id.org` root and still *accepts* the legacy one, which §2.3a requires of a consumer until **KCB 0.6.0** (§2.3e) — that is a conformance obligation, not a lag. The acceptance is `isKcbManifestExtensionUri` (`agent-card.ts`), and it EXPIRES: `agent-card.test.ts` fails the moment this row reaches `0.6.0`, so the bump that closes the window is also the bump that forces the tolerance to be deleted. 0.4.6 then adds **§3.1**, registry federation (peering registries) applying ADR-0012. Additive and classified a patch by koine: no manifest field added, no verb changed, and a deployment running exactly one registry (§3) is conformant unchanged — which is `registry/`'s shape, so the row advances. §3.1b restates ADR-0001's route-by-lookup-not-proxy rule rather than reinterpreting it, so the invariant `registry/` already enforces is the one §3.1 relies on. 0.4.7 (§4.2, subscription backpressure) and 0.4.8 (§4.3, autonomy posture across an ownership boundary) are both classified **patch** by koine on the same test, and both pass it here: every field they add is optional on read AND on write, so a subscription that declares no `volume`/`max_rate` and a dispatch that declares no `effect`/posture behave exactly as they did at 0.4.6, and neither adds a verb, plane, port kind or media type or disturbs §7.2's compatibility table. agora was a conformant *silent* participant in both — and §4.3i is explicit that silence costs the declarant: an absent `effect` reads **unknown**, never harmless, so nothing here was being read as a permission it did not grant. Both are therefore an advance with no shape debt, not a lag. What they used to leave unbuilt is now built: `console/`'s KCS encodings of the two legs that gate them are `console/src/kcs/scenarios/subscription-firehose.ts` and `.../cross-owner-posture.ts`, each a re-run of its leg against the folded text, with the predicates §5 cannot say declared as console extensions (`kcs/flow.ts` for §4.2 per BP-6, `kcs/posture.ts` for §4.3 per AP-1/AP-7). That discharges koine's DR-12 and DR-13 downstream, which is the count gate those two sections lost. The *optional* half — declaring, rather than merely tolerating — is no longer owed for §4.3 either, because `chief/80-autonomy-posture-enforcement` built it: `trainer/`'s `finetune` capability now declares its §4.3a `effect` (`irreversible`/`external`, `manifest.FINETUNE_EFFECT`), `registry/` projects that declaration onto a match so a caller can read it before dispatching (AP-1's whole point) without ever RANKING on it (§4.3b states no total order), and `trainer/src/agora_trainer/posture.py` is the §4.3 vocabulary both halves run on — `/invoke` refuses a class the effective posture does not admit with §4.3h's `refused-policy` and an empty `route_to[]`, and the dataset bridge refuses a peer before dialling it and presents the intersection on the leg it does dial (§4.3e). None of that was owed by this pin and none of it moves the pin: every field stays optional on read and on write, and a deployment that declares no standing posture and a caller that sends no operand still get the byte-identical 0.4.7 service §4.3b promises. Declaring `volume` on `knowledge/`'s subscribe ports is the §4.2 half and is still not owed. 0.4.9 is the federation fold's control-plane half (MA-6/MA-8/MA-9) and advances with the work MA-6 binds: a grant now names its **issuing host** by KINP id — `IssuedGrant.issuer`, inside the signature, stamped in `createGrantIssuer`'s single `mint` so no path can omit it — a relying party refuses an issuer outside its stated `auth.accepted_issuers[]` (§2, added optional here in `manifest.ts`) with a 403, and a ceiling crossing an authority-domain boundary states its unit or the call is refused **for want of one** rather than read as the provider's own (`createGrantVerifier`'s `acceptedIssuers` / `domain`). MA-8's `find` response shape (`served_by`, `observed_at`, `incomplete[]`) and MA-9's forwarded-query horizon are emitted **only by a federating deployment**: `registry/` replicates registrations to peers (`replication.ts`) and never forwards a `find`, so no query leaves this node, no peer is asked, and there is nothing to attribute or to bound — the single-registry reading koine's own patch classification names. **0.5.0 is HELD — see `DECLARED_LAGS` above, the first entry this register has ever carried.** It is the capability-versioning fold, and the reason is not that it is large: it is that advancing the row claims an implementation, and this build so far only **reads** 0.5.x (2026-12-24, `KCB_READABLE_MINORS`). **Re-read at 0.5.8 (2026-09-12):** eight further publications now sit on the held fold — 0.5.1 (ADR-0014's clause), 0.5.2 (MA-12, §4.5's named `fetch` outcomes), 0.5.3 (V-9/V-11), 0.5.4 and 0.5.5 (BP-8/AP-9/V-10 under §7.2's table), 0.5.6 and 0.5.7 (MT-1, a path plan checked against what was served) and 0.5.8 (BP-7, an adjustment owed an answer and silence not being one) — none implemented here, all of them on surface this build has not built. The declaration is re-declared against 0.5.8 rather than widened: they enlarge the debt, they do not change its shape. **Re-read at 0.5.9 (2026-11-11, koine `5909ce9`)** and re-declared against it on the same terms: 0.5.9 is a patch adding **§4.6**, the optional `invoke` operand `context` — a flat map of namespaced keys carried in MCP `_meta`, A2A `metadata` or one `KCB-Context` header, never read for authorization. This build carries no `context` and recognises no key, which §4.6(b) and §7.2 make conformant (an unrecognised key is ignored); the `x-agora-grant` header the router reads carries a grant, which is authorization and so outside §4.6 by its own (b), not a context key; the `x-agora-budget-*` pair, `x-agora-accept-tiers` and `x-agora-posture` are operands their services act on (what may be spent, which rungs may serve, which effect is admitted) rather than caller context, so §4.6 does not reach them either. Building the carrier (and §4.6(b)'s `context refused` for a recognised key it cannot honour) belongs to the work this row waits on, so 0.5.9 enlarges the debt without changing its shape. **Re-read at 0.5.10 (2026-12-25, koine `2dd5c96`)** and re-declared: this patch does change the shape, because five of its clauses reach what agora already ships (world grants, an ended grant, unknown query members, port comparison, and where a `fetch` outcome is named). The declaration lists them. |
 * | **KINP** | Candidate | no | **0.6.0 is HELD (read 2026-12-25, koine `2dd5c96`): see `DECLARED_LAGS` above.** **Held at 0.4.0**: the declaration is in `DECLARED_LAGS`, and nothing is outstanding through 0.4.0. 0.3.0 moved this row's status Ratified -> Candidate: it applies ADR-0012 to §11 decision 1, so the canonical identity-authority role MAY be held by federated, independently operated authorities. Additive by its own changelog — a deployment that designates ONE authority is conformant unchanged, and §6's offline-first local minting still reaches no authority — which is exactly what `resolver/` does, so the row advances rather than lags. Candidate on one count: the cross-authority break test, encoded here as `console/src/kcs/scenarios/e2e-multi-authority.ts`. 0.4.0 is the federation fold of that very test — a **minor**, five deltas — and it advances on the transition clause PLUS the work, never the clause alone. **MA-2** is why: §4.5's new fourth branch binds a *single*-authority resolver too, and `resolver/src/policy.ts` fell straight through the hole it names. `worldFor` substituted `defaultWorld` for any id naming no world, so a candidate one namespace over resolved into *our* consensus reality, `inheritsIdentity` then compared it equal, and a high-confidence match yielded **`same_as`** — the firewall absent rather than over-merged. `resolveWorld` now resolves the default only inside this authority's own namespace and flags every substitution; `decideLink` refuses `same_as` on a missing operand irrespective of the score, emitting `based_on` and queueing. **MA-1** is implemented in `authority.ts`: links carry their §4.2 `src` and confidence, the closure walk carries the **weakest issuer and lowest confidence** on the widest path it reached each id by (`ResolvedIdentity.closure`), and §4.1's two permitted treatments of an imported link are the `closureAcrossAuthorities` policy — `cut` (default) reports what it withheld rather than returning a silently short closure, `re-evaluate` judges the imported link against **our** threshold and fails closed on one that states no confidence. **MA-4** holds by construction and is now pinned by test: worlds compare by full id so two authorities' `…:world:consensus-reality` stay two worlds, and `world_aligns_with` reaches no entity — the walk crosses `same_as` only, which is §4.3's firewall surviving the new relation. **MA-3** binds `knowledge/`, where it changes no code and corrects a docstring that promised more than §6 now does: convergence is domain-scoped, so two domains minting one fact mint two claim ids and that is conformant, pinned by `claim.test.ts`. **MA-7** is inert here — the prefix-disjointness obligation fires before merging a result set attributed **by namespace**, and `registry/` merges no such set. **0.5.0 was declared first.** It is the run-activity fold (IMP-7): §3.1's closed `<kind>` enum gains `activity` and the run-activity spelling becomes normative, with the `<local-id>` charset deliberately unwidened. Both halves are unbuilt here — `KINP_KINDS` (`schemas/src/identity.ts`) is still the closed six, so every conformant `…:activity:…` id is rejected by the reader the widened enum binds; and this tree still mints the two spellings §3.1 forbids, in the Rust §2 `produced_by` source, in `knowledge/`'s `prov.activity` and in the `finetune-job` fixtures and in `console/`'s `kcs:resume-checkpoint` encoding (the vendored schemas already carry koine's spelling). The lag names the ending condition, and it is one change with the KMI 0.3.6 half. |
 * | **KGP** | Candidate | no | **0.8.1 is HELD (read 2026-12-25, koine `2dd5c96`): see `DECLARED_LAGS` above.** **0.7.0 was declared first; 0.6.1 is met and carried, and is not pinned on its own.** Read 2026-11-11 at koine `5909ce9`. **0.6.1** (patch) adds §7.1.1 and the optional `provenance.reproduction` object: `license` stays the single admission field and the object is never an admission input. That is this build's shape already — `knowledge/src/admission.ts` and `resolver/src/grounding.ts` decide a record on `classifyLicense(license)` and read no `reproduction` member anywhere — and §7.1.1's last rule, that a projection carries the object or reports it and never drops it, holds through `projection.ts`'s `provRecord` / `readProvRecord`, which carry any provenance member outside the §4.1 vocabulary as a JSON literal and read it back. The schema half is carried: both vendored copies of `provenance.schema.json` were refreshed **by the regenerator** (which now writes the trainer's copy too) in the change that wrote this note, and the data cases in `schemas/src/conformance/cases/kgp-reproduction.json` (replayed by the ajv and the Python `jsonschema` validators alike) pin it. **0.7.0** (minor, INT-8, the licence-class fold) is not met, and the entry names what is missing by file and symbol. The row does not stop at 0.6.1: koine publishes one text per spec (rule 1 above), so a pin to 0.6.1 would name a text no reader can retrieve, and it would re-stamp `kgp_version` across the fixtures and the round-trip evidence for a version koine has already superseded. **This column read `Ratified` until 2026-11-11.** koine's 0.6.0 returned KGP to **candidate** (it narrowed conformance — a producer conforming to 0.5.2 could mint a claim id 0.6.0 refuses), and the row advanced to 0.6.0 without the column following; the version gate compares versions, never statuses, so nothing caught it. The majors-only ingest above means this row's advance was never load-bearing for admission — it is load-bearing for what `knowledge/` emits. **This column read `Candidate` until 2026-09-11**, when it was re-read against `grounding-pack.md`'s own header: koine promoted the spec to **ratified** and this table had not followed. The pin is unaffected — 0.5.2 was the version the header names either way, which is why the version gate never noticed. **0.6.0 was held for one day and closed on 2026-09-13, which deleted the entry it had; the `kgp` entry there now was a new one, first for 0.7.0 and now for 0.8.1.** The argument-type fold (INT-3, blocking) moves which canonicalization rule an argument is emitted under from the producer's judgement to the registry's `arg_types`, and forbids inferring the type from the value's syntax — the exact inference `knowledge/src/claim.ts` used to make. All four halves of the `until` clause landed in one change. `schemas/src/registry-schema.ts` parses the ninth column, validates it positionally parallel to `arg_roles` against the closed six-token set, and carries it in `relationSignature` — so re-typing a published position is now a signature change `diffSignatures` refuses, on the same grounds as re-ordering the roles: it moves the bytes of every claim over it. `canonicalArgument` takes the token and refuses every disagreement rather than coercing one — a literal at an `id` position, a bare CURIE at a literal position, rule 5's `^^` form (which "cannot arise for a claim argument"), and a position **nothing** types, which is `untyped-position`: no default, no fallback, and the value's own syntax is not evidence. The vendored snapshot was regenerated from koine's own files in the same change (and the regenerator now DISCOVERS koine's domain files rather than listing four, which is how `relations/eval.tsv` had gone unmirrored while the drift gate passed). No `claim` id this tree pins moved: twenty-nine of koine's thirty-one published positions type `id`, which is the rule agora already applied to a bare string, so the re-derivation is byte-identical everywhere except where the corpus was **wrong** — `cine:reads` is typed `id|string` and the round-trip corpus was emitting integers, decimals, booleans and datetimes at it. Those moved to declared `fixture:` extension rows typed with the branch they exercise, the `^^` claim argument moved into the new `arg-types` corpus pack as something the gate REFUSES, and `knowledge/evidence/kgp-projection-roundtrip.json` was regenerated: 15 round trips over 5 packs, 42/42 ids re-derived. koine's own editorial restates one downstream count still unmoved — extend `kcs:worlds-to-fabric` for the 0.6.0 fold, DR-7's shape — and records it unowned; it is a console encoding, not a pin, and this row does not wait on it. |
 * | **KMI** | Candidate | no | 0.3.4 adds **§7.1**, CAS federation (per-project stores replicating on reference) applying ADR-0012. Additive and classified a patch by koine: no envelope field, no lineage relation, no verb or grant changed, and a single-shared-store deployment conformant at 0.3.3 is conformant unchanged — which is `translation/`'s shape, so the row advances. §7.1a's load-bearing property is one this build already has: the `asset` id IS the hash of the bytes, so it is byte-stable across stores. 0.3.5 folds **MA-5** (§2's optional `license` / `egress` pair, excluded from the id, with (d)'s travels-with-the-bytes carve-out and (e)'s not-served-onward rule) and **MA-10** ((f)'s three-valued *not held, and not expected*). Both are **inert here, and inert for a stronger reason than the single-store argument koine's patch classification offers**: agora hosts no CAS store and serves no asset bytes at all. `translation/` models the §2 envelope only in the two parts the analysis→knowledge bridge reads (`AssetEnvelope`: the world the bytes depict and the entities they attach to) and stamps `kmi_version` onto emitted OTIO metadata; there is no `fetch:asset` provider, so (d)/(e)'s serving participant and (f)'s answering store are roles nothing in this tree plays. What that owes: the day agora serves bytes across a domain boundary, MA-5's pair and (e)'s fail-closed gate are owed **in the same change**, because a store that serves a copy without evaluating the asset's own policy is the failure MA-5 exists to close. KMI **0.4.0** *removes* `application/vnd.koine.edl+json` (§4.4), and `translation/` has no such path to drop: it names the type only to refuse it. **0.4.0 is HELD — see `DECLARED_LAGS` above.** Not on §7.1's serving role, which agora still does not play, but on 0.3.6: it respells §2's `produced_by` run activity to KINP 0.5.0's form, and `translation/crates/core` is the participant that emits that field here and still carries `analyzer:run/1a2b`. 0.3.7 (MA-12, §7.1(f) delegating its three answers to KCB §4.5) is inert here on the grounds above and is named so the re-read covers it. 0.3.8 (MA-13) moves §7.1(d) under an encoding already written against the 0.3.5 text, so advancing would convert `kcs:multi-authority`'s two egress assertions into claims about text they were not read against. **Re-read at 0.4.0 (2026-12-25, koine `2dd5c96`)**: 0.3.9 has a copy travel with a set of attributed pairs rather than one, and 0.4.0 requires `prov.method` on a perceptual match and the refusal of an OTIO schema version or clip form the pinned release cannot read, neither of which `translation/` does. |
 * | **KFT** | Candidate | no | **0.9.0 is HELD (read 2026-12-25, koine `2dd5c96`): see `DECLARED_LAGS` above.** KFT's own header pins the five planes it composes track-current too, so this row moving is normally downstream of the others moving. 0.7.0 is a **minor** that adds two `modality` tokens (`text-to-audio`, `audio-to-audio`) to §3.1's **closed** vocabulary, and this row advances because the obligation an additive vocabulary creates for a general provider is discharged: `trainer/`'s `agora_trainer.modality` carries both, its vendored `finetune-job.schema.json` carries both, and — the point of declaring a token you do not run — a conformant audio job is now refused **`out-of-envelope`** (re-routable, per method, with the engine ladder's own code) rather than **`invalid`** at the syntactic gate, which is koine's AUD-5 finding in `docs/reference/generative-audio-modalities-downstream.md`: a stale enum makes a conformant job terminally refused, "the one place where a vocabulary lag produces a *wrong answer*". agora runs **no** audio rung and does not claim to: `manifest.availability` publishes both rows `unavailable` with the §8.1 grade on every method, so a caller reads the refusal before dispatching. koine's AUD-6 recorded that no scenario walked an audio job. `scenarios/kft-audio-modalities.md` now does, and says it settles AUD-6 halfway; the encoding it still wanted (DR-14) is `console/src/kcs/scenarios/audio-modalities.ts`. 0.6.0 before it was the same shape — a **minor**, folded from its own pressure leg (`scenarios/kft-resume-checkpoint.md`), adding the optional top-level **`resume`** object (§3.4) as a first-class gating input plus the §4.2/§4.3/§5.2/§5.4/§6/§7 clauses that read it. Two reasons this row advances rather than lags. First, §3.4 states its own transition clause outright — absent `resume` ⇒ the job is a **cold** run and *every* clause it folded is inert, so every 0.5.0 manifest stays conformant and §4 admits and refuses a cold job on exactly the inputs it did before — which is the condition the rule above requires. Second, the half that is NOT inert for a silent implementation is implemented: `trainer/` refuses a resume ref smuggled through `hyperparams` **`invalid`** and a checkpoint also named as corpus **`invalid`** (§3.4's two universal slot rules, `agora_trainer.validate`), and refuses a job it cannot continue **`out-of-envelope`** with code `resumption-unsupported` rather than silently dropping the field and running it cold (`agora_trainer.engine.ResumptionUnsupported`). What agora does NOT do is *perform* a continuation leg, and that is declared rather than discovered: every `finetune` capability row that runs publishes `resumes: false`, so a caller reads it before dispatching. The remaining §5.2 `continues` edge, the §6 curve-join and §7's chain-cumulative netting are unreachable while no rung resumes, and each is listed in `docs/reference/reference-dpo-engine-gap.md`. koine's own DR-11 recorded that this version's gating leg had no KCS encoding downstream either; it now does — `console/src/kcs/scenarios/resume-checkpoint.ts` walks Steps 2-6 clean where FT-R…FT-V broke and leaves the `continues` edge, the §6 curve-join and §7's chain netting encoded-but-unasserted, each naming the clause that makes it unassertable. 0.8.0 is the **third** audio row and it lands the same way, which is why this row was then held for exactly one day and became current again at 0.8.0. §3.1's closed vocabulary gains `audio-text-to-text` — audio *understanding*, the fourth member of the `…-text-to-text` family rather than a third audio-generation row, so its training set rides `knowledge + media (KMI audio)` and its methods are `lora | qlora`. The hold existed because koine's AUD-5 names a stale enum as the one lag class that produces a *wrong answer*: the job is refused `unknown-modality` at the vocabulary gate, before §4.2's placement gate, so the refusal is terminal and blocks the whole audio-understanding arm rather than one `modality × method` pair. It is discharged on the same terms as the two 0.7.0 rows and claims no more than they do: `agora_trainer.modality.MODALITIES` carries the token, both vendored copies of `finetune-job.schema.json` carry the enum, and `manifest.availability` publishes it **`unavailable`** with the §8.1 grade on every method row, so a caller reads the re-routable refusal before dispatching. agora runs no audio rung and this row does not claim one. |
 * | **KCS** | Candidate | no | **0.5.0 is HELD (read 2026-12-25, koine `2dd5c96`): see `DECLARED_LAGS` above.** It is a runner's whole contract, and a version is implemented whole or not at all. Strict minor rule above: the scenario library moves with it. **This column read `Ratified` until 2026-09-11**, and that was a stale reading of a *previous* version rather than a lag: KCS 0.2.0 was Ratified, and **0.3.0 (2026-08-20) returned the spec to Candidate** for re-validation — its own changelog says the determinism fold "returns KCS to candidate", and `conformance-scenario.md`'s header has read `Candidate` at 0.3.0 ever since. The pin is unaffected (0.3.0 either way), which is exactly why `check-koine-pins` could not catch it: the gate compares **versions**, never statuses. **0.4.0 was HELD, and that hold is CLOSED** — the declaration that carried it was deleted, per the rule above that a lag entry dies in the change that ends it. The fold is §9, the exchange record, plus §5.1, the evidence-precedence rule published with it, and both are built. §9 is read as written by `console/src/kcs/exchange.ts` — the `kind: "exchange"` discriminator, KCB §7.1's `{ name, version }` pair rather than a bare name, `callee`/`refs` under koine's own field names, the CLOSED four-token `status` with an unrecognised token reading `unknown` and never mapped onto a neighbour, §9(c)'s spend-denominates-its-unit rule (an un-denominated amount is *unstated*, never *within* and never zero), §9(e)'s `tier` as the **provenance trust tier** and no other axis, and §9(g)'s never-synthesize rule — with every departure kept as the emitter stated it and REPORTED rather than corrected. §5.1 governs the replay from `console/src/kcs/evidence.ts`: a record is bound to a step on the facts it states (§5.1b) and never on log adjacency, which is what the old reader did; a direct observation outranks an attributed record and never the reverse (§5.1a), which the old reader had backwards; a disagreement FAILS and carries both readings (§5.1d); and §5.1(c)'s last row is honoured, so an assertion with neither an observation nor a bound record now fails instead of passing on the ground that nothing refused it. One clause of the old `until` was **wrong and is recorded as wrong rather than quietly dropped**: it said §9 had to be modelled in `schemas/src/scenario.ts`, and §9(i) says the opposite in terms — §9 adds no schema twin, no step, no participant field and no binding, and §9(f) puts a record in the §4 observation log, which is `console/src/kcs/log.ts`. The migration of every literal `0.3.0` stamp landed in the same change, as the strict minor rule requires.
 *
 * A row that ever stops tracking koine writes its reason and its ending condition into this table
 * in the same change that holds it — a lag with no entry here is a bug, and the drift gate reports
 * it as one.
 */
/**
 * One row's **deliberate lag** — declared, reasoned, and dated to the koine version it was
 * declared against.
 *
 * The policy above has always had two branches, and until now only one of them was reachable.
 * The prose said a row that cannot advance "holds and records the reason + the condition that
 * moves it"; the drift gate's own failure message says "or record the deliberate lag in its
 * per-row register entry" — and `specPinDrift` failed on any mismatch, full stop, so there was
 * no entry it would read. A hold was therefore documentable and never green, which means the
 * only move that ever cleared the gate was to advance the pin. That is pressure in exactly the
 * wrong direction for a rule whose whole point is that a pin must not claim a shape this build
 * has not implemented.
 *
 * This is that entry, and it is deliberately hard to leave lying around:
 *
 * - It names **both** versions. A declaration is made against one koine text, so koine moving
 *   again invalidates it and the gate re-opens — a lag can never quietly widen to cover a fold
 *   nobody read.
 * - It names what ends it. A hold with no ending condition is an abandonment.
 * - It is an error on a row that is **not** lagging, so a declaration outlives its lag by exactly
 *   one `make check`.
 * - It never silences anything: the gate prints every declared lag on every run, in the same
 *   breath as the pins that match.
 */
export interface DeclaredLag {
  /** The version agora pins while the lag stands — must equal this row's {@link SPEC_VERSIONS}. */
  pinned: string;
  /** The koine version this lag was declared against. koine past it ⇒ the declaration is stale. */
  koine: string;
  /** The shape this build has not implemented. Not "we did not get to it" — what is missing. */
  reason: string;
  /** The condition that ends the lag. */
  until: string;
}

/**
 * Every row currently held behind koine on purpose. **Empty is the normal state.**
 *
 * A row here is a debt with a name on it, not a settled arrangement — the register table above
 * carries the long-form reasoning for each one, and the gate's output carries the short form on
 * every run so it cannot become wallpaper.
 *
 * It is **not** empty. koine published a revision of every spec in this table on 2026-09-12 —
 * KINP 0.5.0, KGP 0.6.0, KMI 0.3.6/0.3.7/0.3.8, KFT 0.8.0, KCS 0.4.0 and KCB 0.5.1…0.5.8 — and
 * this register held **all six** rows that day. Six entries is what the honest answer looks like
 * when the sibling moves six times in a day; the alternative was six pins claiming shapes this
 * build does not have, which is the exact failure the drift gate exists to catch. Each entry
 * names what is missing IN THIS TREE, by file and symbol, so none of them can be discharged by
 * re-reading koine alone — and each is deleted by the change that implements it, one row at a
 * time. KCS went first, by building §9 and §5.1. **KFT** went the way the rule intends too: not by
 * re-reading koine, but by `audio-text-to-text` joining `agora_trainer.modality.MODALITIES` with its
 * planes, its methods and its `unavailable` §8.1 envelope row. KGP closed last, and is held again
 * since koine 0.7.0 (2026-10-31), on the licence-class fold; its entry says what is missing.
 *
 * **A declaration here greens THIS gate and nothing else.** The pins are one of four
 * vendor-with-drift-gates over koine, and the other three read koine's bytes rather than its
 * headers. A schema copy that waits with a held row has its own declaration, by content hash, in
 * `conformance/held-schemas.json` (since 2026-12-25; before that it stayed red). It ends when the
 * first of its rows does. The vocabulary mirror has no such hold. The KFT close is the worked example of how a
 * mirror clears: the schema mirror (`scripts/regen-koine-schemas.mjs --check`) was red because
 * `finetune-job.schema.json` grew the `audio-text-to-text` token, and it went green **in the
 * change that made `MODALITIES` carry it** — never before. The vocabulary mirror
 * (`koine-fixture-drift.test.ts`) cleared the same way one day later: koine's
 * `registry/relations.tsv` grew the `arg_types` column the **KGP** row was held on, and the
 * snapshot was regenerated **in the change that made `registry-schema.ts` parse that column and
 * `knowledge/src/claim.ts` read the rule off it** — never before. Regenerating a mirror ahead of
 * its row would be the failure these holds exist to prevent — a vendored schema admitting a token
 * `MODALITIES` does not carry, a registry column no reader reads.
 *
 * The unit is the fold a hunk belongs to, not the row's version number. `provenance.schema.json`
 * was refreshed while **KGP** stayed held, because its one hunk is 0.6.1's `reproduction` object,
 * which this build meets; nothing of the held 0.7.0 fold is in that file.
 *
 * One consequence worth stating, because the KFT close is the first case of it: byte identity
 * admits no partial copy, so refreshing a mirror for ITS row also carries any hunk owned by
 * another held row. `finetune-job.schema.json` had two — the `modality` enum (KFT, closed here)
 * and a `$defs.kinpId` **`description`** example respelled `ft-run/9f2a` → `ft-run.9f2a` (KINP
 * 0.5.0 §3.1, still held below). Carrying the second was correct and is not a silent advance of
 * the KINP row: a doc string admits no token and changes no validation — the `kinpId` `pattern`
 * is byte-identical across the fold — so it makes no claim about this build. The claims the KINP
 * row is held on are elsewhere and unchanged, and its entry names them.
 */
export const DECLARED_LAGS = {
  kcb: {
    pinned: '0.4.9',
    koine: '0.5.10',
    reason:
      "KCB 0.5.0 is the capability-versioning fold — seven folds of new normative surface " +
      "(V-1…V-7: §2.1's `payload_schema_id`, §2.4's transport `binding`, §4.4's `version` and " +
      "`quoted_cost` operands with §5's granted major, §7.1's `kcb2` canonicalization rule id, " +
      "§7.3c's per-axis dual-service floors and §7.3g's three in-band lifecycle frames) plus the " +
      'due-dated **removal** of §2.2\'s standalone `/.well-known/kcb-manifest.json`. Every field ' +
      'is optional, so silence stays conformant, but advancing the row claims a build that ' +
      'implements them. This one READS them (2026-12-24): `parseManifest` takes a 0.3 to 0.5 card, ' +
      'its identity and addresses off the card itself (§2), the new entry and port fields, and a ' +
      'port on a plane it does not know. The registry crawls the card and nothing else, and no ' +
      'agora service serves the old file (§2.2; the routers only redirect it, which §2.2 permits). ' +
      'It does not yet match or rank on ' +
      "`version`, pass on or rank by `deprecated` (§7.3d), recompute a `schema_id`, honour §4.4's operands or emit §7.3g's frames. RE-READ " +
      'at koine 0.5.8 (2026-09-12): eight ' +
      'further publications now sit on top of the held fold and not one of them is implemented ' +
      "here — 0.5.1 writes ADR-0014's merge-merges-attributions clause, 0.5.2 folds MA-12 (§4.5 " +
      'gains the named `fetch` response vocabulary KMI §7.1(f) now delegates its three answers ' +
      'to), 0.5.3 folds V-9/V-11 (the payload cross-check), 0.5.4 and 0.5.5 fold BP-8/AP-9/V-10 ' +
      "(§7.2's table governing the two operands 0.5.0 minted), 0.5.6 and 0.5.7 fold MT-1 (a path " +
      'plan states what it planned and is checked against what was served) and 0.5.8 folds BP-7 ' +
      '(a producer MUST answer a live subscription adjustment `applied` / `cannot-honour` / ' +
      '`unsupported`, and silence is not one of them). Every one of them lands on §4.2, §4.5 or ' +
      '§7.2 surface this build has not built, ' +
      'so they widen the debt rather than change its shape. RE-READ at koine 0.5.9 (2026-11-11): ' +
      "0.5.9 is a patch adding §4.6, `invoke`'s optional `context` operand (namespaced keys to " +
      'printable strings, carried in MCP `_meta`, A2A `metadata` or a `KCB-Context` header, never ' +
      'read for authorization). Nothing here carries or recognises a `context` key, which §4.6(b) ' +
      'and §7.2 keep conformant, and the carrier plus its `context refused` outcome land on the ' +
      'same invoke surface as the held fold — re-declared, not widened. RE-READ at koine 0.5.10 ' +
      '(2026-12-25): a patch that says where everything on the held fold travels (§4.7) and defines ' +
      "§3.2's query and answer documents. Unlike the nine before it, it also reaches what agora " +
      "already ships. §5's `subscribe:world/` takes a whole KINP world id, which `grants/` refuses " +
      "to mint because it contains a colon; §5's `expires_at` ends a grant, and `apr_grant` does not " +
      'read it; §3.2 forbids ignoring a member of a query, and `registry/` ignores every one it does ' +
      "not know; §2.1's world patterns and §3.2's port comparison differ from `ports.ts` and its " +
      "Rust twin; and §4.5a's outcome names have a fixed place the asset route does not fill. Those " +
      'five are defects to fix ahead of the pin, not fields to be silent about.',
    until:
      'the seven folds are implemented or declared-absent where §7.1 lets them be, ' +
      'and 0.5.1…0.5.10 are read on the same terms: `grants/` mints whole world ids, every relying ' +
      "party here refuses an ended grant, `registry/` answers §3.2's documents and refuses a member " +
      "it does not know, §2.1's world patterns and §3.2's port comparison hold in both path engines, " +
      "`fetch` names its outcome, and §4.7's carriers land with the §4 operands " +
      'they carry. The reader came first, so each ' +
      'half can land on its own; the pin and the version agora emits move together, last.',
  },
  kinp: {
    pinned: '0.4.0',
    koine: '0.6.0',
    reason:
      'KINP 0.5.0 is the run-activity fold (IMP-7), and it is a **minor** because §3.1\'s ' +
      '`<kind>` enum — closed at six, mirrored here as `KINP_KINDS` in `schemas/src/identity.ts` ' +
      '— gains a seventh member, `activity`, which widens what a conformant participant must ' +
      'RECOGNISE. §3.1 also states the run-activity spelling normatively, ' +
      '`<namespace>:activity:<local-id>`, and leaves the `<local-id>` charset deliberately alone ' +
      'so a solidus is not admitted. This build implements neither half. `KINP_KINDS` is still ' +
      'the closed six, so `parseKinpId` / `kindOf` reject every conformant `…:activity:…` id ' +
      'outright — and agora is the reader that obligation binds. It also still MINTS both ' +
      'spellings §3.1 now forbids a minting participant to emit: `translation/crates/core` ' +
      'carries `analyzer:run/1a2b` as the §2 `produced_by` source it documents and round-trips ' +
      '(`media/koine.rs`, `tests/koine_additive_layer.rs`), `knowledge/src/roundtrip.ts` spells ' +
      'a run `analyzer:agent:run-1a2b` under the wrong kind, and the `finetune-job` fixtures ' +
      'this tree authors — `schemas/src/conformance/fixtures/finetune-job.json` and the ' +
      '`trainer/tests/` corpus — spell it `orchestrator:activity:ft-run/9f2a`, whose local-id ' +
      'carries the solidus §3.1 declined to admit, as does `console/`\'s `kcs:resume-checkpoint` ' +
      '(`scenarios/resume-checkpoint.ts` and its `fixtures/koine/resume-checkpoint/`), whose koine ' +
      'original now reads `ft-run.7c3d`. ' +
      'A third form files a run under the `src` kind, `analyzer:src:run-1a2b`: `console/`\'s ' +
      '`kcs:worlds-to-fabric`, `kcs:format-stress` and `kcs:multi-authority` encodings, its ' +
      '`sample-pipeline` and `standin-producer` fixtures, and `resolver/src/authority.test.ts`. ' +
      '`src` is a valid kind, so those parse today and no reader will flag them. ' +
      'The two VENDORED copies of `finetune-job.schema.json` carry none of these forms, and that is not this row advancing: the KFT ' +
      '0.8.0 close refreshed both mirrors and byte identity admits no partial copy, so §3.1\'s ' +
      'respelling came with the `modality` enum. What it carried is a `$defs.kinpId` ' +
      '**`description`** example — the `pattern` beside it is byte-identical across the fold — ' +
      'so it admits no token, validates nothing differently, and states nothing about what ' +
      'this build mints. Advancing this row would claim a build that recognises `activity` and ' +
      'emits no legacy spelling; this one does the opposite, in three languages. ' +
      'RE-READ at koine 0.6.0 (2026-12-25). 0.5.1 compares claims by the hash in their id, which ' +
      'this build does. **0.6.0** (§3.5) gives identifiers one grammar and forbids a reader to ' +
      'repair one that breaks it. Here the reader (`identity.ts`) refuses a conformant ' +
      'percent-encoded id, and the writer (`knowledge/src/claim.ts`) lowercases or hashes ids the ' +
      "grammar refuses. `projection.ts` spells an id's IRI by turning every `:` into `/`, which is " +
      "not §3.5's form, and §7.1's `embedding_model` is not checked to be an entity id.",
    until:
      '`activity` joins `KINP_KINDS` with §3.1\'s transition implemented in ' +
      '`schemas/src/identity.ts` — MAY accept either spelling on read, MUST return the ' +
      '`activity` form as canonical, MUST NOT mint either legacy form — and every run-activity ' +
      'id this tree emits or stamps is respelled inside §3.1\'s charset: the Rust §2 ' +
      '`produced_by` source, `knowledge/`\'s `prov.activity`, the `console/` encodings and ' +
      'fixtures named above with their live-run evidence, `resolver/`\'s test, and the ' +
      '`finetune-job` fixtures this tree authors (searching the tree for `run/` and `:run-` ' +
      'finds them all; the vendored schemas already carry koine\'s spelling, having been ' +
      'refreshed by the KFT 0.8.0 close), in one change with the KMI 0.3.6 half below that ' +
      'corrects the same spelling in §2\'s own examples; and one §3.5 grammar in `identity.ts` serves ' +
      'the reader and the claim writer alike, with the IRI form and `embedding_model` following it.',
  },
  kgp: {
    pinned: '0.6.0',
    koine: '0.8.1',
    reason:
      'KGP 0.7.0 is the licence-class fold (INT-8), a **minor**: §7.1 now defers the class set, ' +
      "the mapping and the default allowlist to koine's `policy/license-classes.json` " +
      '(`policyVersion` 0.2.0), adds a NORMATIVE multi-class rule, and §4.1 mints ' +
      '`kgp:holdsLicenseClass` to supersede `kgp:licenseClass`. This build implements none of ' +
      "it. `knowledge/src/license.ts`'s `LICENSE_CLASSES` still carries `permissive`, which 0.7.0 " +
      'removed (`MIT` and `Apache-2.0` are `attribution`), and lacks `personal` (it files ' +
      '`PERSONAL` under `proprietary`); `DEFAULT_LICENSE_ALLOWLIST` names `permissive`, which the ' +
      "policy file's default (`public-domain` + `attribution`) does not. `classifyLicense` returns " +
      'ONE class, so the multi-class rule — an id listed under two classes holds both, is admitted ' +
      'only if every class it holds is allowlisted, and is counted under each — has nowhere to ' +
      'live: `CC-BY-NC-SA-4.0` reads `non-commercial` alone, and `CC-BY-NC-3.0`, `CC-BY-NC-SA-3.0` ' +
      'and `CC-BY-NC-ND-4.0` are unclassified and fail closed to `proprietary` rather than holding ' +
      "the policy file's `non-commercial`. Failing closed to a CLASS is itself short of 0.7.0, whose " +
      '§7.1 makes a record whose `license` is blank, unknown or listed under no class **invalid** at ' +
      'every boundary. `knowledge/`, `resolver/` and the trainer\'s record headers refuse a ' +
      'missing license (`license-missing`), but the trainer classes an unlabelled base, pack, ' +
      'media input or resume checkpoint `proprietary` and records `NOASSERTION` for it. An unlisted id is classed ' +
      '`proprietary` everywhere, so a consumer that allowlists `proprietary` admits either, and the ' +
      'trainer admits every class by default. The id tables ' +
      'disagree with the policy file in both directions: they class ids it lists nowhere ' +
      '(`PUBLIC-DOMAIN`, `Unlicense`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, the `GPL-3.0` pair, ' +
      '`AGPL-3.0-only`), the first five of which the default allowlist admits today, and lack ids ' +
      'it does list (`CC-PDM-1.0`, `US-GOV-PD` and its `source_url` rule, `ODbL-1.0`, ' +
      '`GFDL-1.3-only`, the registered `LicenseRef-` ids). The same single-class table is duplicated in Python ' +
      "(`trainer/src/agora_trainer/licensing.py`), `resolver/src/grounding.ts`'s allowlist and " +
      "`knowledge/src/roundtrip.ts`'s `censusOf` read it, and `knowledge/src/projection.ts` still " +
      'emits `kgp:licenseClass` (`TERMS.licenseClass`), the term a 0.7.0 producer no longer ' +
      'emits. Advancing the row would claim a §7.1 consumer and a §4.1 producer this tree is not. ' +
      '0.6.1 (§7.1.1, `provenance.reproduction`) is NOT part of the debt: it is met, and its ' +
      'schema half is carried in both vendored copies (see the register row). RE-READ at koine 0.8.1 ' +
      '(2026-12-25). 0.8 makes a claim id and a pack id reproducible from the text. The claim ids ' +
      "computed here match koine's fixture; the pack id does not, because `pack.ts` hashes JSON " +
      'where §2.1 hashes the canonical TSV. The rest is unbuilt: the §2.2 record shape (`subject`, ' +
      '`object`, one record per assertion per participant, where `mergeConverged` collapses them); a ' +
      "consumer's duty to recompute a pack id and refuse a pack that fails it (`resolver/` takes " +
      "koine's altered pack); two of the eight link relations; §5's rule that a fact is never " +
      'refused for the tier of its relation, which `admission.ts` does; §6.1 withdrawals; the ' +
      "§3.2 spellings of large numbers and datetimes; §4.1's record nodes and its `w3id.org` root; " +
      "and §5's rule that a pack of facts declares `grounding-only`, where `dialectOf` declares the " +
      'highest tier it carries.',
    until:
      '§7.1 is implemented against the policy file: the class set and default allowlist are ' +
      "koine's (`permissive` gone, `personal` present), the id map is the policy file's, a blank, " +
      'unknown or unlisted id is refused as invalid rather than classed (the trainer\'s ' +
      'unlabelled base, pack, media and resume-checkpoint inputs included), `US-GOV-PD` without a ' +
      '`source_url` is treated as unlabelled, the classifier answers the SET of classes ' +
      'an id holds in TypeScript and in Python alike, admission refuses a record unless every ' +
      'class it holds is allowlisted, the census counts a multi-class record under each class (a ' +
      "manifest's `license_policy` counts by identifier), and `projection.ts` emits one " +
      '`kgp:holdsLicenseClass` per class held in place ' +
      'of `kgp:licenseClass` (reading the old term only from ≤ 0.6.x graphs) — with the round-trip ' +
      "evidence re-taken over a two-class record, the leg koine's 0.7.0 changelog records as " +
      'unowned; and the 0.8 rules above are built, so that koine\'s golden pack reproduces its own ' +
      'id here and its altered pack is refused, in the change that advances this pin.',
  },
  kft: {
    pinned: '0.8.0',
    koine: '0.9.0',
    reason:
      "KFT 0.9.0 is most of a provider's duties written down, and `trainer/` breaks several. It " +
      'mints `agora:model:` and `agora:org:`, two of the four spellings §3 now forbids. A media ' +
      'asset, base or checkpoint that states no policy is treated as `exportable`, where §4.2 reads ' +
      'silence as `local-only`, and the new `asset_policy` field is not read. A missing licence is ' +
      'recorded as `NOASSERTION`, where §4.3 refuses the job. The policy that arrives with the bytes ' +
      'is not compared on `/invoke`. A record header with no `recordCount` is priced at zero and ' +
      'a paired job counts its media as well as its rows, both against §7. A full-parameter run is labelled an adapter, and an export ' +
      'nobody made is given an id. An admission refusal carries a local code and not a §8.1 grade. The run record ' +
      'is written only on success and kept in memory, where §5.2 wants it opened before the work ' +
      'starts, durable, and closed whatever happened. `kcs:audio-modalities`, ' +
      '`kcs:resume-checkpoint` and `kcs:producer-exhaust-finetune` were written against 0.8.0.',
    until:
      'those duties and the rest of 0.9.0 (`adaptation`, `resume.other_legs`, and the earlier id ' +
      'spellings still accepted on read) are met by `trainer/`, using the slices of KINP §3.5, KGP §7.1 and KMI §7.1 ' +
      'they rest on; the three scenarios are re-read; and the pin, the `finetune-job`, ' +
      "`dataset-jsonl-header` and `provenance` mirrors in both languages, and every job fixture " +
      'move in one change, together with the KINP and KGP pins and the other schema copies.',
  },
  kmi: {
    pinned: '0.3.5',
    koine: '0.4.0',
    reason:
      'Five versions sit above this pin and the first is a shape debt this tree owns. **0.3.6** ' +
      'corrects the run-activity spelling in the two places KMI shows it, §2\'s `produced_by` ' +
      "among them, to KINP 0.5.0's `<ns>:activity:<local-id>`; `translation/crates/core` is the " +
      'participant that emits that field here and it still carries the legacy ' +
      '`analyzer:run/1a2b` — in the doc comment on the field, in the RDF-star and Prolog ' +
      'projections, and across `tests/koine_additive_layer.rs` — so this row cannot advance ' +
      'without the KINP fold above. **0.3.7** folds MA-12 by pointing §7.1(f)\'s three answers ' +
      'at KCB §4.5\'s named `fetch` outcomes (KCB 0.5.2, a version this tree also does not ' +
      'hold); it is inert here on the grounds the register already states for (d)/(e)/(f) — ' +
      'agora hosts no CAS store and serves no asset bytes — and is named so the re-read that ' +
      'ends this hold covers it rather than inherits it. **0.3.8** folds MA-13, and it moves a ' +
      'clause agora has already encoded against the 0.3.5 text: (d) now sources the travelling ' +
      'pair from the party that must have evaluated it and makes the restriction monotone along ' +
      'a chain, while `console/src/kcs/scenarios/multi-authority.ts`\'s ' +
      '`policy_travelled_with_the_copy` and `egress_refused_on_its_own_policy` were written ' +
      "against 0.3.5's single-pair reading and say MA-13 in their own verdicts. Advancing the " +
      'pin would silently convert those into claims about text they were never read against. ' +
      'RE-READ at koine 0.4.0 (2026-12-25). **0.3.9** has a copy travel with the SET of attributed ' +
      'pairs, each of which must pass alone, so that scenario is now two readings behind. **0.4.0** ' +
      'removes `application/vnd.koine.edl+json`, which costs nothing here: `translation/` never read ' +
      'or wrote it and names it only to refuse it. What 0.4.0 adds is owed: §3 requires `prov.method` ' +
      'on `media:perceptual_match`, which `LineageLink` cannot carry, and §4.1/§4.2 require refusing ' +
      'an OTIO schema version the pinned release cannot read and a clip whose references are in the ' +
      "other version's form, while the Rust reader checks the class name only.",
    until:
      'the KINP 0.5.0 respelling lands in `translation/crates/core` (0.3.6), the KCB row ' +
      'advances far enough to carry §4.5\'s named `fetch` outcomes that §7.1(f) delegates to ' +
      '(0.3.7), and `kcs:multi-authority` is re-read and re-asserted against §7.1(d)\'s ' +
      'rule for the set of pairs, so MA-13 stops being cited as unfolded (0.3.8, 0.3.9), and ' +
      "`LineageLink` carries the matcher's CURIE and the Rust reader refuses unreadable schema " +
      'versions and mismatched clip forms by name (0.4.0).',
  },
  kcs: {
    pinned: '0.4.0',
    koine: '0.5.0',
    reason:
      'KCS 0.5.0 says what a runner owes, and a runner implements a version whole (§4). `console/` ' +
      'lacks: the `validate` step, the `artifacts` map and the predicates over them (`conforms_to`, ' +
      '`violates`, `normalizes_to`); `structure_matches`, now that §5.2 gives it a basis; the check of ' +
      'the whole document before anything is contacted, and the `broken` result it gives; a report ' +
      'that states its pins, one entry per assertion with its clause, and the log whole. It also ' +
      'does some things 0.5.0 changes. `runner.ts` skips a step whose dependency failed, where §4 ' +
      'now runs it, and evaluates an assertion when it reaches it rather than once after the log ' +
      'closes. `completes` and `always_completes` want a step that succeeded, where §5 wants one that ' +
      'ended in time. `cost_within_ceiling` takes a bare number, where §5 takes an amount and its ' +
      'unit. `evidence.ts` binds a record by `refs` and `world`, which §5.1(b) forbids, and not by ' +
      "version, caller or trace. The scenarios' ceilings and two fixtures' callers rest on the old " +
      'rules.',
    until:
      'the document check, the scheduling and evaluation rules, §5.1(b) binding, ceilings ' +
      'with a unit, `structure_matches`, the report, and `validate` with its three predicates are implemented, `kcs:format-stress` ' +
      "gains koine's attempts 4 to 6, every scenario states a `timeout_ms` and the two fixtures name the " +
      "runner as caller, and the pin, every scenario's `kcs_version` and the live-run " +
      'evidence move together, last. `normalizes_to` and the pack half of `validate` need the KGP ' +
      'row first.',
  },
} as const satisfies Partial<Record<keyof typeof SPEC_VERSIONS, DeclaredLag>>;

export const SPEC_VERSIONS = {
  /** Capability bus — `koine/specs/capability-bus.md` (Candidate) */
  kcb: '0.4.9',
  /** Identity / naming — `koine/specs/identity.md` (Candidate) */
  kinp: '0.4.0',
  /** Grounding packs — `koine/specs/grounding-pack.md` (Candidate since its 0.6.0; governs the relation registry) */
  kgp: '0.6.0',
  /** Media interchange — `koine/specs/media-interchange.md` (Candidate; governs `translation/`, the OTIO engine) */
  kmi: '0.3.5',
  /** Fine-tuning — `koine/specs/fine-tuning.md` (Candidate; governs the finetune-job manifest) */
  kft: '0.8.0',
  /** Conformance-scenario format — `koine/specs/conformance-scenario.md` (Candidate) */
  kcs: '0.4.0',
} as const;
