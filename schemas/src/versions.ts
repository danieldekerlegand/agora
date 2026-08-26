/**
 * The koine spec versions this build of the commons implements.
 *
 * ## Where the pins live
 *
 * Read off koine's own spec headers (`../koine/specs/<spec>.md`, the `**Spec version:**` line) —
 * never from memory and never from another agora file, because the pins exist in FOUR languages:
 * here; as `agora_provider_router.KCB_VERSION` and `agora_trainer.KCB_VERSION` + `KFT_VERSION` in
 * Python; as `apr:kcb_version/0` in Erlang; and as `KMI_VERSION` in `translation-core` (Rust).
 * `provider-router/tests/test_skeleton.py`, `trainer/tests/test_skeleton.py` and
 * `apr_conformance_SUITE` read this file and assert the others agree with it — that keeps the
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
 * is. Five of the six are **Candidate** (KINP joined them at 0.3.0); they are pinned exactly as the
 * one **Ratified** row is.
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
 *   below — that is what a deliberate lag looks like; there is currently none, the last one having
 *   ended with the KCB extension-URI move). KFT 0.6.0 is the worked example of the *other* branch:
 *   §3.4 says in its own text that an absent `resume` leaves every clause it folded inert, so the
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
 * - **Major AND minor (strict, pre-1.0).** KCB manifests at the index (`isCompatibleKcbVersion`,
 *   `manifest.ts`) and KCS scenarios (`isCompatibleKcsVersion`, `scenario.ts`) refuse a different
 *   minor below 1.0, pre-1.0 minors being breaking by convention. Advancing either row therefore
 *   makes every fixture still declaring the old minor unreadable — so a KCB/KCS bump moves its
 *   fixtures and sample manifests in the SAME change or the gates go red. The relation registry's
 *   own `registryVersion` follows the same rule (`isCompatibleRegistryVersion`) but is versioned by
 *   koine's registry data, not by this table.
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
 * | **KCB** | Candidate | yes | Nothing outstanding. The one deliberate implementation lag this row used to record — agora emitting the *legacy* manifest-extension namespace root where KCB §2.3b requires the `w3id.org` root of a producer — ended when `chief/72-kcb-extension-uri-migration` moved the emitted string and re-emitted the byte-for-byte conformance corpus. agora is inside §2.3's dual-accept window: it emits the `w3id.org` root and still *accepts* the legacy one, which §2.3a requires of a consumer until **KCB 0.6.0** (§2.3e) — that is a conformance obligation, not a lag. The acceptance is `isKcbManifestExtensionUri` (`agent-card.ts`), and it EXPIRES: `agent-card.test.ts` fails the moment this row reaches `0.6.0`, so the bump that closes the window is also the bump that forces the tolerance to be deleted. 0.4.6 then adds **§3.1**, registry federation (peering registries) applying ADR-0012. Additive and classified a patch by koine: no manifest field added, no verb changed, and a deployment running exactly one registry (§3) is conformant unchanged — which is `registry/`'s shape, so the row advances. §3.1b restates ADR-0001's route-by-lookup-not-proxy rule rather than reinterpreting it, so the invariant `registry/` already enforces is the one §3.1 relies on. 0.4.7 (§4.2, subscription backpressure) and 0.4.8 (§4.3, autonomy posture across an ownership boundary) are both classified **patch** by koine on the same test, and both pass it here: every field they add is optional on read AND on write, so a subscription that declares no `volume`/`max_rate` and a dispatch that declares no `effect`/posture behave exactly as they did at 0.4.6, and neither adds a verb, plane, port kind or media type or disturbs §7.2's compatibility table. agora declares none of them, which is a conformant *silent* participant in both sections — and §4.3g is explicit that silence costs the declarant: an absent `effect` reads **unknown**, never harmless, so nothing here is being read as a permission it did not grant. Both are therefore an advance with no shape debt, not a lag. What they used to leave unbuilt is now built: `console/`'s KCS encodings of the two legs that gate them are `console/src/kcs/scenarios/subscription-firehose.ts` and `.../cross-owner-posture.ts`, each a re-run of its leg against the folded text, with the predicates §5 cannot say declared as console extensions (`kcs/flow.ts` for §4.2 per BP-6, `kcs/posture.ts` for §4.3 per AP-1/AP-7). That discharges koine's DR-12 and DR-13 downstream, which is the count gate those two sections lost. Declaring `volume` on `knowledge/`'s subscribe ports or an `effect` class on `trainer`'s `finetune` is the *optional* half and is still not owed by this pin. |
 * | **KINP** | Candidate | yes | Nothing outstanding. 0.3.0 moved this row's status Ratified -> Candidate: it applies ADR-0012 to §11 decision 1, so the canonical identity-authority role MAY be held by federated, independently operated authorities. Additive by its own changelog — a deployment that designates ONE authority is conformant unchanged, and §6's offline-first local minting still reaches no authority — which is exactly what `resolver/` does, so the row advances rather than lags. Candidate on one count: the cross-authority break test, encoded here as `console/src/kcs/scenarios/e2e-multi-authority.ts`. |
 * | **KGP** | Candidate | yes | The majors-only ingest above means this row's advance was never load-bearing for admission — it is load-bearing for what `knowledge/` emits. |
 * | **KMI** | Candidate | yes | 0.3.4 adds **§7.1**, CAS federation (per-project stores replicating on reference) applying ADR-0012. Additive and classified a patch by koine: no envelope field, no lineage relation, no verb or grant changed, and a single-shared-store deployment conformant at 0.3.3 is conformant unchanged — which is `translation/`'s shape, so the row advances. §7.1a's load-bearing property is one this build already has: the `asset` id IS the hash of the bytes, so it is byte-stable across stores. Watch KMI **0.4.0**: it *removes* `application/vnd.koine.edl+json` (§4.4), so that bump is a deletion rather than an addition — `translation/` drops the EDL path in the same change or the row must hold with the reason recorded here. |
 * | **KFT** | Candidate | yes | KFT's own header pins the five planes it composes track-current too, so this row moving is normally downstream of the others moving. 0.6.0 is the exception — a **minor**, folded from its own pressure leg (`scenarios/kft-resume-checkpoint.md`), adding the optional top-level **`resume`** object (§3.4) as a first-class gating input plus the §4.2/§4.3/§5.2/§5.4/§6/§7 clauses that read it. Two reasons this row advances rather than lags. First, §3.4 states its own transition clause outright — absent `resume` ⇒ the job is a **cold** run and *every* clause it folded is inert, so every 0.5.0 manifest stays conformant and §4 admits and refuses a cold job on exactly the inputs it did before — which is the condition the rule above requires. Second, the half that is NOT inert for a silent implementation is implemented: `trainer/` refuses a resume ref smuggled through `hyperparams` **`invalid`** and a checkpoint also named as corpus **`invalid`** (§3.4's two universal slot rules, `agora_trainer.validate`), and refuses a job it cannot continue **`out-of-envelope`** with code `resumption-unsupported` rather than silently dropping the field and running it cold (`agora_trainer.engine.ResumptionUnsupported`). What agora does NOT do is *perform* a continuation leg, and that is declared rather than discovered: every `finetune` capability row that runs publishes `resumes: false`, so a caller reads it before dispatching. The remaining §5.2 `continues` edge, the §6 curve-join and §7's chain-cumulative netting are unreachable while no rung resumes, and each is listed in `docs/reference/reference-dpo-engine-gap.md`. koine's own DR-11 recorded that this version's gating leg had no KCS encoding downstream either; it now does — `console/src/kcs/scenarios/resume-checkpoint.ts` walks Steps 2-6 clean where FT-R…FT-V broke and leaves the `continues` edge, the §6 curve-join and §7's chain netting encoded-but-unasserted, each naming the clause that makes it unassertable. |
 * | **KCS** | Ratified | yes | Strict minor rule above: the scenario library moves with it. |
 *
 * A row that ever stops tracking koine writes its reason and its ending condition into this table
 * in the same change that holds it — a lag with no entry here is a bug, and the drift gate reports
 * it as one.
 */
export const SPEC_VERSIONS = {
  /** Capability bus — `koine/specs/capability-bus.md` (Candidate) */
  kcb: '0.4.8',
  /** Identity / naming — `koine/specs/identity.md` (Candidate) */
  kinp: '0.3.0',
  /** Grounding packs — `koine/specs/grounding-pack.md` (Candidate; governs the relation registry) */
  kgp: '0.5.2',
  /** Media interchange — `koine/specs/media-interchange.md` (Candidate; governs `translation/`, the OTIO engine) */
  kmi: '0.3.4',
  /** Fine-tuning — `koine/specs/fine-tuning.md` (Candidate; governs the finetune-job manifest) */
  kft: '0.6.0',
  /** Conformance-scenario format — `koine/specs/conformance-scenario.md` (Ratified) */
  kcs: '0.3.0',
} as const;
