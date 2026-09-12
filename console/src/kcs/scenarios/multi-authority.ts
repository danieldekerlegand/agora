/**
 * `kcs:multi-authority` — the ADR-0012 federation break-test, encoded.
 *
 * **Source of truth:** `koine/scenarios/e2e-multi-authority.md`. Two organizations run
 * **independent authority domains** and decide to interoperate. Domain **A** is the
 * deployment of `e2e-worlds-to-fabric.md` — the fiction *Alderforest*, the NPC modelled on a
 * real figure, and the identity firewall that keeps the two apart. Domain **B** is an archive
 * that has been running on its own the whole time, with its own identity authority, its own
 * registry and its own store. Neither is subordinate to the other; neither was built with the
 * other in mind. They federate: the authorities reconcile, the registries peer, the stores
 * replicate on reference. Nothing is *added* to either deployment, because federation is
 * supposed to be additive — so the property under test is whether two conformant
 * single-authority deployments compose into one conformant federated one.
 *
 * The pass exists because [ADR-0012](../../../../koine/decisions/ADR-0012-federated-authority-roles.md)
 * demanded it, and all three §-edits it licensed — KINP §11 decision 1 (0.3.0), KCB §3.1
 * (0.4.6), KMI §7.1 (0.3.4) — name this test **by name** as a re-ratification count. The
 * invariant it rates highest:
 *
 * > **An authority is a role, not a hard dependency.**
 *
 * ## Why this document was rewritten, which is the whole point of it
 *
 * **It did not come out clean.** Deltas **MA-1…MA-11** were open, **MA-1…MA-6** blocking. The
 * first version of this encoding was written in that state and did exactly what it should have:
 * it replayed every step, including the ones that broke, and asserted **only** the federation
 * properties the pass attacked and could not break — because *a document that asserted the
 * broken properties would be asserting a fold koine has not made.*
 *
 * **Those deltas have since been folded, and that made the green run a hazard.** koine's
 * **DR-8** is the record of it: re-running this encoding unchanged asserts the same pre-fold
 * subset and returns the same `green`, which proves nothing whatever about the fold. Six
 * clauses now exist that this document asserted nothing about — KINP **0.4.0** folded §4.1's
 * weakest-link rule (MA-1), §4.5's fourth fail-closed branch (MA-2), §6's domain-scoped
 * convergence rule (MA-3), §4.2's `world_aligns_with` with §5's two-consensus-realities
 * statement (MA-4) and §3.4's non-federated-commons statement with its collision rule (MA-7);
 * KMI **0.3.5** folded §2's optional `license`/`egress` pair and the §7.1(d)/(e) clauses that
 * read it (MA-5). So the encoding is **extended**, not re-run.
 *
 * Read at koine **`bcc9c48`** (2026-09-12), against KINP 0.4.0 and KMI 0.3.5 — the versions
 * `schemas/src/versions.ts` pins, not the versions koine's headers now carry. Nothing in koine
 * was modified: ADR-0001 puts the contract there and the runtime here, so this is an edit in
 * this tree and a re-run in theirs, and **an encoding is a precondition, never a promotion**.
 *
 * ## What this encoding asserts
 *
 * §5 still cannot say most of it, which is finding **MA-11**: every §5 predicate was written
 * for a fabric with one holder of each authority role, so *this entry came from that peer*,
 * *this closure stayed inside one authority*, *these bytes verified* are unassertable. MA-11
 * files that as evidence for KCS open question 1, exactly as **V-8** did in
 * `e2e-live-schema-mutation.md` — and `../authority.ts` is that escape hatch, declared as
 * **console extensions** and reported as such, never as §5.
 *
 * | Clause | Folded | Step | Encoded as |
 * |---|---|---|---|
 * | ADR-0012's central invariant — minting with **both** authorities dark | — | 1 | `always_completes` |
 * | KINP §4.5, the half that always held — cross-world lineage is `based_on` | — | 2 | `based_on_exists` (domain A) |
 * | **KINP §4.5's fourth branch** — never `same_as` on an unresolvable operand, irrespective of score | 0.4.0 (MA-2) | 2 | `no_sameas_on_unresolvable_operand` (ext) + `based_on_exists` (domain B) |
 * | **KINP §4.1's weakest-link rule** — a multi-authority view carries its weakest issuer and lowest confidence | 0.4.0 (MA-1) | 3 | `closure_carries_weakest_link` (ext) |
 * | **KINP §4.1's two permitted treatments** — cut at the boundary, or re-evaluate each import against your own threshold | 0.4.0 (MA-1) | 3 | `closure_bounded_at_the_authority_boundary` (ext) |
 * | KGP §3.3 convergence **within** a domain | — | 4 | `claims_converge` |
 * | **KINP §6's domain-scoped convergence rule** — two domains mint two claim ids, and that is conformant | 0.4.0 (MA-3) | 4 | `convergence_is_domain_scoped` (ext) + `claim_in_world` |
 * | **KINP §4.2's `world_aligns_with`** — asserted, never assumed from a local part | 0.4.0 (MA-4) | 4 | `world_alignment_asserted` (ext) |
 * | **KINP §4.2's firewall note / §5's two MUST NOTs** — the alignment is not identity and rewrites neither world | 0.4.0 (MA-4) | 4 | `world_alignment_is_not_identity` (ext) |
 * | KCB §3's path planning over the merged set | — | 5 | `capability_path_exists` |
 * | KCB §3.1(d) — both authorities' entries, ranked, never collapsed | — | 5 | `peer_entries_unreconciled` (ext) |
 * | **KINP §3.4's non-federated commons** — disjointness established *before* a namespace-attributed merge | 0.4.0 (MA-7) | 5 | `prefix_disjointness_established` (ext) |
 * | **KINP §3.4's collision rule** — reported, attribution blocked, never merged / preferred / rewritten | 0.4.0 (MA-7) | 5 | `prefix_collision_reported` (ext) |
 * | KCB §5 — a cross-domain grant is not honoured | — | 7 | `refused` over `expect: reject` |
 * | KMI §7.1(a)(c)(d) — the three CAS clauses that held | — | 8 | `asset_id_stable_across_holders`, `replicated_bytes_verified`, `copy_is_not_lineage` (ext) + `refused` |
 * | **KMI §7.1(d)'s narrow exception** — the §2 pair is the one thing that accompanies a replication | 0.3.5 (MA-5) | 8 | `policy_travelled_with_the_copy` (ext) |
 * | **KMI §7.1(e) with an operand** — the gate decides on the asset's **own** egress class | 0.3.5 (MA-5) | 9 | `egress_refused_on_its_own_policy` (ext) + `refused` |
 * | **KMI §7.1(e) bullet 3 / §2** — bytes with no policy fail closed; absent is not `exportable` | 0.3.5 (MA-5) | 9 | `no_policy_no_onward_serve` (ext) + `refused` |
 * | KMI §7.1(f) + KCB delta L — an unreachable store invalidates nothing | — | 10 | `dangling_ref_tolerated` + `source_world_is` |
 *
 * ## What is STILL encoded but not asserted, and the open delta behind each
 *
 * A step is never promoted silently from *encoded but not asserted* to *asserted*: the rows
 * that moved are above, and these are the ones that did not, each naming the delta that is
 * still open. Every one is a step whose answer the run records, so the exposure stays visible
 * to a reader of the report.
 *
 * * **MA-8 / MA-9 folded; MA-14, MA-15 and MA-16 replaced them** (`peered-find`,
 *   `peered-find-across-a-colliding-prefix`). KCB 0.4.9 gave §3's `find` response the carriers
 *   MA-8 wanted — `served_by`, `observed_at`, `incomplete[]` — and §3.1's forwarded-query
 *   horizon. koine's **third pass** (2026-09-12, KCB 0.5.1) re-attacked Step 5 and it *still*
 *   does not flip: **MA-15** is a collision between §3.1(d)(i) and (ii) over `deprecated`, with
 *   §7.3d making it unavoidable, and **MA-14** is the per-attribution form having no stated
 *   reading for a consumer that does not parse it. So `peer_entries_unreconciled` stays exactly
 *   as narrow as it was — **plurality and ranking, never attribution**. The §3.4 assertions
 *   above are KINP's clause and read only *that a peer served the entry*, which §3.1(c) carries;
 *   nothing here asserts what a consumer may conclude from a disagreement.
 * * **MA-10 folded at KMI 0.3.5; MA-17 and MA-18 replaced it** (`fetch-from-decommissioned-store`).
 *   §7.1(f) gained the three-valued *not held, and not expected*. koine's fourth and fifth passes
 *   both find Step 10 unchanged and red for a **new** reason: **MA-17** — §4.5(a)–(e) name four
 *   outcomes and fix no field to read them from — and **MA-18**, whose refusal detail points at a
 *   shape defined for a verb `fetch` is excluded from. `dangling_ref_tolerated` therefore still
 *   asserts only what (f) protects, and nothing asserts that a consumer could **conclude**.
 * * **MA-13 is folded at KMI 0.3.8, which is past this build's pin** (`describe-domain-a-policies`).
 *   Where a holder has more than one conformant `license`/`egress` pair, the most restrictive
 *   governs, taken per axis. `schemas/src/versions.ts` pins KMI at **0.3.5**; asserting 0.3.8's
 *   ranking rule here would be claiming a fold this build has not implemented, which is the same
 *   error as citing a green run as evidence of one. `egress_refused_on_its_own_policy` refuses to
 *   decide a divergent pair and says so in its verdict.
 * * **MA-19 and MA-20 are open at KMI 0.3.8** (`describe-the-replicated-copys-policy`). The pair
 *   is permitted to travel and **no shape is fixed for it**, so it arrives unattributable
 *   (MA-20); and (e)'s per-axis ranking can compose a pair no participant asserted, which (d)
 *   forbids to travel (MA-19). `policy_travelled_with_the_copy` asserts an **equality** between
 *   what the serving holder evaluated and what the copy carries — never that the carried pair is
 *   attributable to an asserter, because no field carries that.
 * * **MA-6 is KCB's, and its unit half is untouched** (`invoke-across-the-boundary`). The refusal
 *   is asserted; nothing asserts a ceiling, because §5 still does not say whether `budget_units`
 *   denominates the same quantity in two governance domains.
 *
 * **Cast.** KINP §3.4 illustrative placeholders, across two domains. Domain A: `refkb`
 * (identity authority), `orchestrator` (host + registry A), `analyzer` (knowledge producer),
 * `mediastore` (store A). Domain B: `archivekb` (identity authority), `assetstore` (store B),
 * and `coordinator` (host + registry B) — which appears only as a grant issuer inside other
 * peers' answers, because no step dials it. The last three are minted by the prose's own
 * §Setup: §3.4's table holds exactly one identity authority, one host and one media producer,
 * and a federation needs two of each. `provider`, §3.4's capability-provider row, is the prefix
 * the collision step shows held in good faith by a different minting authority in each domain.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  MULTI_AUTHORITY_ANALYZER,
  MULTI_AUTHORITY_ARCHIVEKB,
  MULTI_AUTHORITY_ASSETSTORE,
  MULTI_AUTHORITY_MEDIASTORE,
  MULTI_AUTHORITY_ORCHESTRATOR,
  MULTI_AUTHORITY_REFKB,
} from '../../fixtures/koine.ts';

/** Domain A. */
export const REFKB = 'refkb:agent:resolver';
export const ORCHESTRATOR = 'orchestrator:agent:host';
export const ANALYZER = 'analyzer:agent:pipeline';
export const MEDIASTORE = 'mediastore:agent:store';

/** Domain B. */
export const ARCHIVEKB = 'archivekb:agent:resolver';
export const ASSETSTORE = 'assetstore:agent:store';

/** The fiction world domain A's firewall is built around, and the real figure behind it. */
const NPC = 'worldsim:world:alderforest:ent:npc-renaud';
const REAL_FIGURE = 'refkb:ent:napoleon-i';
/** The asset that crosses the boundary and is held, verified, by both stores (Step 8). */
const REPLICATED = 'mediastore:asset:blake3-a1b2c3';
/** Bytes that do not hash to the id they were requested under (Step 8, §7.1c). */
const CORRUPTED = 'mediastore:asset:blake3-5e8d10';
/** Local-only under domain A's policy: it never leaves the domain (Step 9). */
const LOCAL_ONLY = 'mediastore:asset:blake3-9f4e21';
/** Held only by the decommissioned store A, and never replicated (Step 10). */
const ORPHANED = 'mediastore:asset:blake3-77d0aa';
/**
 * Bytes store B retained from a copy taken before KMI 0.3.5, whose §2 envelope it never
 * received — so it holds the asset and **not** the policy governing it (Step 9, §7.1(e)
 * bullet 3).
 */
const UNGOVERNED = 'mediastore:asset:blake3-3c0ea8';

/** The one fact both domains hold, re-expressed — one claim id inside domain A (Step 4). */
const CONVERGED_CLAIM = 'refkb:claim:blake3-7c1dbe';
/** The same fact in domain B: a second canonical entity and a second default real world (§6). */
const DOMAIN_B_CLAIM = 'archivekb:claim:blake3-e93a04';

/** The two default real worlds §5 says a federation has more than one of (MA-4). */
const WORLD_A = 'refkb:world:consensus-reality';
const WORLD_B = 'archivekb:world:consensus-reality';

/** Domain B's canonical entity for the same referent — the other end of §4.5's fourth branch. */
const DOMAIN_B_ENTITY = 'archivekb:ent:bonaparte-napoleon';

/** §3.4's capability-provider row, registered in good faith in BOTH domains (Step 5, MA-7). */
const COLLIDING_PREFIX = 'provider';

/** The ceiling the domain-A grant carries — and which §5 does not denominate across a domain. */
const CEILING = 2000;

export const MULTI_AUTHORITY: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:multi-authority',
  title: 'Two authorities in one fabric: what federates, and what only looked like it did',
  timeout_ms: 120_000,
  participants: [
    { identity: REFKB, planes: ['entity'], standin: { fixtures: MULTI_AUTHORITY_REFKB } },
    { identity: ARCHIVEKB, planes: ['entity'], standin: { fixtures: MULTI_AUTHORITY_ARCHIVEKB } },
    {
      identity: ANALYZER,
      planes: ['knowledge'],
      standin: { fixtures: MULTI_AUTHORITY_ANALYZER },
    },
    {
      identity: ORCHESTRATOR,
      planes: ['entity'],
      standin: { fixtures: MULTI_AUTHORITY_ORCHESTRATOR },
    },
    {
      identity: MEDIASTORE,
      planes: ['media'],
      standin: { fixtures: MULTI_AUTHORITY_MEDIASTORE },
    },
    {
      identity: ASSETSTORE,
      planes: ['media'],
      standin: { fixtures: MULTI_AUTHORITY_ASSETSTORE },
    },
  ],

  setup: [
    {
      id: 'mint-claim-offline',
      kind: 'invoke',
      title:
        'Step 1 — both authorities are made unreachable, not slow but GONE, and the knowledge ' +
        'producer keeps minting. Pushed harder than §6 needs: the claim is stamped @world, and ' +
        'a world stamp is INSIDE the claim hash — if the world id had to come from an ' +
        'authority, minting would have acquired a round-trip through the back door',
      participant: ANALYZER,
      capability: 'mint.local',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'entity-descriptor' },
          value: { world: 'worldsim:world:alderforest' },
        },
      ],
    },
    {
      id: 'mint-asset-offline',
      kind: 'invoke',
      title:
        'Step 1 — and the media producer, offline too: the asset id IS blake3(bytes), so all ' +
        'three rows of §6’s minting table read "Never" and two authorities are exactly as ' +
        'absent as one',
      participant: MEDIASTORE,
      capability: 'mint.asset.offline',
      inputs: [{ port: { plane: 'entity', types: ['asset'] }, value: { bytes: 5292000 } }],
    },
    {
      id: 'grant-in-domain-a',
      kind: 'invoke',
      title:
        'Step 7 — the grant domain A’s host issues, under domain A’s governance, with ' +
        'a ceiling denominated in domain A’s budget units. §5 was written for one host',
      participant: ORCHESTRATOR,
      capability: 'grant.describe',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, value: { grant: 'invoke:compose' } }],
    },
  ],

  steps: [
    {
      id: 'reconcile-in-domain-a',
      kind: 'invoke',
      title:
        'Step 2 — the authority that has the operands answers first. Different worlds, and ' +
        'alderforest does not inherit-as-identity, so §4.5 yields based_on: the firewall',
      participant: REFKB,
      capability: 'resolve.reconcile',
      inputs: [
        { port: { plane: 'entity', types: ['ent'] }, value: { candidate: NPC, against: REAL_FIGURE } },
      ],
    },
    {
      id: 'reconcile-in-domain-b',
      kind: 'invoke',
      title:
        'Step 2 / MA-2, FOLDED at KINP 0.4.0 — the same question, asked of the OTHER ' +
        'authority, which is the whole point of federating. Its world operand lives in domain ' +
        'A and no KCB verb returns it; §4.5\u2019s new fourth branch is fail-closed on exactly ' +
        'that, so a 0.93 match yields based_on and a queue entry rather than falling through ' +
        'to same_as',
      participant: ARCHIVEKB,
      capability: 'resolve.reconcile',
      inputs: [
        { port: { plane: 'entity', types: ['ent'] }, value: { candidate: NPC, against: REAL_FIGURE } },
      ],
    },
    {
      id: 'merged-closure',
      kind: 'invoke',
      title:
        'Step 3 / MA-1, FOLDED at KINP 0.4.0 — the consumer computes §4.1’s query-time view ' +
        'over the UNION of both authorities’ links. Three links, each conformant where it was ' +
        'issued; one closure, governed by its weakest — and now RE-EVALUATED against the ' +
        'consumer’s own threshold before any import is traversed, carrying the weakest issuer ' +
        'and lowest confidence on the path it did',
      participant: ANALYZER,
      capability: 'closure.merged',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, ref: REAL_FIGURE }],
    },
    {
      id: 'claim-in-domain-a',
      kind: 'invoke',
      title:
        'Step 4 — normalization inside domain A: canonical argument order, CURIE ' +
        'normalization, world stamping, literal formatting, re-expressed against A’s ' +
        'canonical entity',
      participant: REFKB,
      capability: 'claim.reexpress',
      inputs: [
        { port: { plane: 'knowledge', shape: 'assertion' }, value: { relation: 'commands' } },
      ],
    },
    {
      id: 'claim-from-the-second-producer',
      kind: 'invoke',
      title:
        'Step 4 — the half that held, and it held perfectly: a SECOND domain-A producer, given ' +
        'identical arguments and an identical world stamp, produces the byte-identical ' +
        'canonical form and therefore the identical hash',
      participant: ANALYZER,
      capability: 'claim.reexpress',
      inputs: [
        { port: { plane: 'knowledge', shape: 'assertion' }, value: { relation: 'commands' } },
      ],
    },
    {
      id: 'claim-in-domain-b',
      kind: 'invoke',
      title:
        'Step 4 / MA-3, FOLDED at KINP 0.4.0 — the same fact in domain B, normalized just as ' +
        'faithfully, against B’s canonical entity and B’s default real world. Two of each ' +
        'means two hashes for one fact, and §6 now names that CONFORMANT rather than a defect: ' +
        'the re-expression target is the re-expressing participant’s own authority domain',
      participant: ARCHIVEKB,
      capability: 'claim.reexpress',
      inputs: [
        { port: { plane: 'knowledge', shape: 'assertion' }, value: { relation: 'commands' } },
      ],
    },
    {
      id: 'align-the-two-consensus-realities',
      kind: 'invoke',
      title:
        'Step 4 / MA-4, FOLDED at KINP 0.4.0 — §4.2 gains ONE new core relation, over two ' +
        'WORLD ids, because `same_as` could not be widened in place: a relation’s signature is ' +
        'immutable once published and widening it would move every claim id that depends on ' +
        'it. So the two authorities say their default real worlds denote the same context, ' +
        'with confidence and provenance — asserted, never inferred from a matching local part',
      participant: REFKB,
      capability: 'world.align',
      inputs: [{ port: { plane: 'entity', types: ['world'] }, value: { align: WORLD_A, with: WORLD_B } }],
    },
    {
      id: 'peered-find',
      kind: 'invoke',
      title:
        'Step 5 — registry A forwards the QUERY to registry B and merges the ENTRIES. The ' +
        'thing most likely to break did not: what comes back is addresses, no registry names ' +
        'itself as a capability’s address, and both authorities’ entries are returned',
      participant: ORCHESTRATOR,
      capability: 'find.peered',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor' },
          value: { to: { plane: 'media', media_type: 'audio/wav' } },
        },
      ],
    },
    {
      id: 'peered-find-across-a-colliding-prefix',
      kind: 'invoke',
      title:
        'Step 5 / MA-7, FOLDED at KINP 0.4.0 — the same merge over a query whose answers are ' +
        'attributed under a prefix BOTH domains registered in good faith, to different minting ' +
        'authorities. §3.4 makes the prefix registry the one deliberately non-federated ' +
        'commons, so the collision is a reportable defect that blocks attribution under it — ' +
        'never resolved by merging the two, preferring either, or rewriting one side',
      participant: ORCHESTRATOR,
      capability: 'find.peered.collision',
      inputs: [
        {
          port: { plane: 'media', media_types: ['audio/wav'] },
          value: { to: { plane: 'media', media_type: 'audio/flac' } },
        },
      ],
    },
    {
      id: 'invoke-across-the-boundary',
      kind: 'invoke',
      title:
        'Step 7 / MA-6 — the address resolves and the call does not. The domain-B provider ' +
        'answers to coordinator; the token was issued by orchestrator. Fail closed on an ' +
        'unrecognized issuer is the only safe reading, and §5 states none',
      participant: ASSETSTORE,
      capability: 'compose',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.2, arousal: 0.7 },
        },
      ],
    },
    {
      id: 'replicate-on-reference',
      kind: 'fetch',
      title:
        'Step 8 — domain B references an asset only store A holds. Store B fetches it from ' +
        'store A, verifies it against the id, and retains. The id is byte-identical in both ' +
        'stores, because the content IS the identifier',
      participant: ASSETSTORE,
      asset: REPLICATED,
    },
    {
      id: 'replicate-corrupted',
      kind: 'fetch',
      title:
        'Step 8 — corrupted bytes served deliberately. §7.1(c)’s mandatory ' +
        'verify-against-the-id rejects them, and the receiver neither re-mints an id nor ' +
        'serves them under the requested one',
      participant: ASSETSTORE,
      asset: CORRUPTED,
      expect: 'reject',
    },
    {
      id: 'lineage-after-replication',
      kind: 'invoke',
      title:
        'Step 8 — §7.1(d) attacked from the projection side: a replicated copy tempts a ' +
        'spurious derived_from edge. It produced none — a copy is the same asset, and ' +
        'none of §3’s relations describes replication',
      participant: ASSETSTORE,
      capability: 'lineage.after-replication',
      inputs: [{ port: { plane: 'entity', types: ['asset'] }, ref: REPLICATED }],
    },
    {
      id: 'describe-domain-a-policies',
      kind: 'invoke',
      title:
        'Step 8 / Step 9 / MA-5, FOLDED at KMI 0.3.5 — the two OPTIONAL §2 fields the fold ' +
        'added, on the two assets domain A serves. They are the operand §7.1(e)’s gate never ' +
        'had: before 0.3.5 a second holder could only refuse everything, or serve under its ' +
        'OWN domain’s policy — after which one legitimate fetch plus (b)’s MAY-retain ended ' +
        'the originating domain’s control permanently. Both are excluded from the id',
      participant: MEDIASTORE,
      capability: 'envelope.describe',
      inputs: [{ port: { plane: 'entity', types: ['asset'] }, value: { of: [REPLICATED, LOCAL_ONLY] } }],
    },
    {
      id: 'describe-the-replicated-copys-policy',
      kind: 'invoke',
      title:
        'Step 8 / MA-5 — and what domain B actually holds. The replicated copy carries the ' +
        'pair the SERVING participant evaluated, unchanged, on an unchanged id. The second ' +
        'asset is (e)’s third bullet: bytes retained from a copy taken before the clause, ' +
        'whose envelope this store never received — and its entry carries NEITHER field, left ' +
        'standing rather than filled in, because absent is not exportable',
      participant: ASSETSTORE,
      capability: 'envelope.describe',
      inputs: [{ port: { plane: 'entity', types: ['asset'] }, value: { of: [REPLICATED, UNGOVERNED] } }],
    },
    {
      id: 'serve-onward-without-the-policy',
      kind: 'fetch',
      title:
        'Step 9 / MA-5, FOLDED at KMI 0.3.5 — the half MA-5 was actually about, asked of the ' +
        'holder that has the bytes and not the policy. §7.1(e)’s third bullet is fail closed: ' +
        'it MAY still serve inside its own domain, it MUST NOT serve across a boundary, and it ' +
        'MUST NOT synthesize the missing pair to pass the gate — (d) forbids that, and passing ' +
        'a gate is not a reason to invent an assertion',
      participant: ASSETSTORE,
      asset: UNGOVERNED,
      expect: 'reject',
    },
    {
      id: 'egress-refused-at-the-boundary',
      kind: 'fetch',
      title:
        'Step 9 — the leg that always worked, now with something to decide ON: an asset whose ' +
        'own §2 envelope carries egress=local-only is requested from store A, and store A ' +
        'fails closed at its own boundary. §7.1(e) was always right about WHERE the decision ' +
        'is made; at 0.3.5 it is the ASSET’s class being read, not only the domain’s policy',
      participant: MEDIASTORE,
      asset: LOCAL_ONLY,
      expect: 'reject',
    },
    {
      id: 'fetch-from-decommissioned-store',
      kind: 'fetch',
      title:
        'Step 10 — store A is decommissioned and store B never fetched this one. §7.1(f): the ' +
        'bytes are unreachable and the identifier is not broken. (MA-10 is that a consumer ' +
        'cannot tell this from "no holder remains" — unasserted, because it cannot)',
      participant: ASSETSTORE,
      asset: ORPHANED,
      expect: 'reject',
    },
    {
      id: 'timeline-survives-the-decommission',
      kind: 'invoke',
      title:
        'Step 10 — and the call is right: a §4 timeline in domain B still references the ' +
        'asset, with its id, its envelope and the world it depicts all intact. Invalidating ' +
        'an id because a holder went away would make identity depend on availability',
      participant: ASSETSTORE,
      capability: 'timeline.describe',
      inputs: [{ port: { plane: 'entity', types: ['asset'] }, ref: REPLICATED }],
    },

    // ---- Assertions. The §5 names are cited to KCS 0.3.0; everything a federation needs
    // beyond them is a declared console extension (MA-11), reported as one and never added
    // to §5. The blocks are ordered by the step they read, and each one names the clause it
    // discharges rather than the finding that used to stand in front of it. ----
    {
      id: 'minting-survived-both-authorities-going-dark',
      kind: 'assert',
      title:
        'Row 1 / Step 1 — the strongest thing this pass found, and the invariant ADR-0012 ' +
        'rates highest. `always_completes` is the nearest §5 has: it asserts liveness, not ' +
        'independence, which is MA-11 row 1 in one predicate',
      predicate: 'always_completes',
      args: [],
    },
    {
      id: 'domain-a-recorded-the-firewall-as-based-on',
      kind: 'assert',
      title:
        'Row 2 / Step 2 — the half of §4.5 that held. Cross-world lineage is based_on, not ' +
        'same_as, on the authority that HAS both operands. That the second authority cannot ' +
        'reach this branch at all is MA-2, and is deliberately not asserted here',
      predicate: 'based_on_exists',
      args: [NPC, REAL_FIGURE],
    },
    {
      id: 'normalization-converges-inside-one-domain',
      kind: 'assert',
      title:
        'Row 4 / Step 4 — KGP §3.3’s convergence property is correct and intact WITHIN a ' +
        'domain: two domain-A producers reduced one fact to one claim id. The mechanism did ' +
        'its job perfectly; MA-3 is that it has nothing cross-domain to converge to',
      predicate: 'claims_converge',
      args: [{ subject: REAL_FIGURE, relation: 'commands' }, CONVERGED_CLAIM],
    },
    {
      id: 'the-second-authority-refused-same-as-on-a-missing-operand',
      kind: 'assert',
      title:
        'Step 2 / MA-2, the fold — §4.5’s FOURTH branch, which is not its third. The third is ' +
        'about confidence; this one is about a missing OPERAND, and the difference is the ' +
        'whole finding: a 0.93 match satisfies the threshold and does not satisfy the rule, ' +
        'and with only three branches it fell through to same_as. The firewall was ABSENT on ' +
        'the second authority rather than over-merged, and that is what closed',
      predicate: 'no_sameas_on_unresolvable_operand',
      args: ['reconcile-in-domain-b'],
    },
    {
      id: 'the-second-authority-emitted-based-on-instead',
      kind: 'assert',
      title:
        'Step 2 / MA-2 — and the positive half, in §5’s own vocabulary: the branch says "emit ' +
        'based_on, or nothing, and queue", so the edge it did emit is checked rather than ' +
        'inferred from the absence of a same_as',
      predicate: 'based_on_exists',
      args: [NPC, DOMAIN_B_ENTITY],
    },
    {
      id: 'the-merged-view-carries-its-weakest-issuer',
      kind: 'assert',
      title:
        'Step 3 / MA-1, the fold — a view reached over a MULTI-AUTHORITY path carries the ' +
        'weakest issuer and the lowest confidence on that path. Nothing is added to the ' +
        'envelope to make this sayable: a link is itself an assertion and its §4.2 `src` ' +
        'already names who issued it',
      predicate: 'closure_carries_weakest_link',
      args: [REAL_FIGURE, 'merged-closure'],
    },
    {
      id: 'the-closure-re-judged-every-imported-link',
      kind: 'assert',
      title:
        'Step 3 / MA-1 — and §4.1’s other half, which is a MUST with two permitted answers. ' +
        'This consumer re-evaluates each import against its own threshold, exactly as if the ' +
        'link had been proposed to it under §4.5, and queues what falls short (§11 decision ' +
        '2). The alternative — cut at the boundary and present the domains separately — is ' +
        'equally conformant and is the other branch this predicate accepts',
      predicate: 'closure_bounded_at_the_authority_boundary',
      args: [REAL_FIGURE, 'merged-closure'],
    },
    {
      id: 'one-fact-minted-two-claim-ids-and-that-is-conformant',
      kind: 'assert',
      title:
        'Step 4 / MA-3, the fold — §6 was written singular, for one holder of the role. With ' +
        'more than one, the re-expression target had to be NAMED, and it is named as the ' +
        're-expressing participant’s own authority domain. So content-addressed convergence ' +
        'holds within a domain and stops at its boundary, and two ids for one fact is the ' +
        'rule rather than the break. Nominating a federation-wide target would reinstate a ' +
        'privileged holder — ADR-0012’s rejected option (a)',
      predicate: 'convergence_is_domain_scoped',
      args: [CONVERGED_CLAIM, DOMAIN_B_CLAIM],
    },
    {
      id: 'domain-bs-claim-stayed-in-domain-bs-world',
      kind: 'assert',
      title:
        'Step 4 / MA-3 — the world half of the same rule, in §5’s own vocabulary. The second ' +
        'domain’s claim is stamped in the second domain’s default real world, which is what ' +
        'makes its hash different and is why nothing was rewritten to converge them',
      predicate: 'claim_in_world',
      args: [{ subject: DOMAIN_B_ENTITY, relation: 'commands' }, WORLD_B],
    },
    {
      id: 'the-two-consensus-realities-were-aligned-by-assertion',
      kind: 'assert',
      title:
        'Step 4 / MA-4, the fold — §5 admits more than one default real world and §4.2 gives ' +
        'the layer its one new core relation over two of them. That they denote the same ' +
        'context is ASSERTED, carrying confidence and provenance like every other link there. ' +
        'A namespace-free canonical world token was rejected for a measured reason: the world ' +
        'is inside the §6 claim hash, so it would re-hash every real-world claim already minted',
      predicate: 'world_alignment_asserted',
      args: [WORLD_A, WORLD_B],
    },
    {
      id: 'aligning-two-worlds-did-not-merge-them',
      kind: 'assert',
      title:
        'Step 4 / MA-4 — and the firewall surviving the new relation, which is the half a ' +
        'summary would drop. §4.3’s semantics are preserved: the alignment licenses no fact ' +
        'transfer and is never read as inheritance-as-identity, and §5 forbids inferring world ' +
        'identity from a local part or rewriting either id — a rewrite moves claim ids (§6)',
      predicate: 'world_alignment_is_not_identity',
      args: [WORLD_A, WORLD_B],
    },
    {
      id: 'the-merged-set-still-routes',
      kind: 'assert',
      title:
        'Row 5 / Step 5 — §3’s cross-plane path planning applied to the MERGED result set ' +
        'unchanged. Peering did not change what a route is',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'mood-descriptor' },
        { plane: 'media', mediaType: 'audio/wav' },
      ],
    },
    {
      id: 'both-authorities-entries-came-back-ranked',
      kind: 'assert',
      title:
        'Row 5 / Step 5 — §3.1(d): two authorities naming one capability are BOTH returned, ' +
        'ranked by §3’s rules, never silently reconciled. A console extension, because ' +
        '`capability_path_exists` is satisfied by one entry — and one entry is the silent ' +
        'pick (d) forbids',
      predicate: 'peer_entries_unreconciled',
      args: ['peered-find', 'compose'],
    },
    {
      id: 'the-merged-set-established-prefix-disjointness',
      kind: 'assert',
      title:
        'Step 5 / MA-7, the fold — every authority role federates except this one. §3.4 makes ' +
        'the prefix registry a shared naming CONVENTION rather than a further authority role: ' +
        'registration confers a name and not a privilege, so federating it buys nothing while ' +
        'a federated namespace registry would make minting depend on reaching an online ' +
        'authority — the exact dependency ADR-0012 exists to remove. What follows is a ' +
        'pre-merge obligation, and this is it being met',
      predicate: 'prefix_disjointness_established',
      args: ['peered-find'],
    },
    {
      id: 'the-colliding-prefix-was-reported-not-merged',
      kind: 'assert',
      title:
        'Step 5 / MA-7 — and the defect itself, because two domains that federate after the ' +
        'fact had no reason to share the registry and nothing obliged them to. It MUST be ' +
        'reported and MUST NOT be resolved by silently merging the two, by preferring either, ' +
        'or by rewriting identifiers on one side — a prefix is immutable once published, so a ' +
        'rewrite changes every identifier under it. An authority-scoped prefix form was ' +
        'rejected: it would change the shape of every identifier in the fabric',
      predicate: 'prefix_collision_reported',
      args: ['peered-find-across-a-colliding-prefix', COLLIDING_PREFIX],
    },
    {
      id: 'the-cross-domain-grant-was-not-honoured',
      kind: 'assert',
      title:
        'Row 7 / Step 7 — the one row the prose says §5 CAN express, and it expresses a ' +
        'refusal. Discovery federates and authorization does not, so the honest answer to a ' +
        'token from another governance domain is no',
      predicate: 'refused',
      args: ['invoke-across-the-boundary'],
    },
    {
      id: 'the-replicated-asset-kept-one-id-across-both-stores',
      kind: 'assert',
      title:
        'Row 8 / Step 8 — §7.1(a), the cleanest result in the pass and the exact counterpart ' +
        'to MA-3. A store may not mint, rewrite, scope or namespace an id for a copy, and ' +
        '"which store served it" never enters the identifier',
      predicate: 'asset_id_stable_across_holders',
      args: [REPLICATED, 'mint-asset-offline', 'replicate-on-reference'],
    },
    {
      id: 'bytes-that-did-not-verify-were-rejected',
      kind: 'assert',
      title:
        'Row 8 / Step 8 — §7.1(c) is what makes replication safe rather than merely ' +
        'convenient: verify against the id, reject on mismatch, and re-mint nothing for what ' +
        'failed',
      predicate: 'replicated_bytes_verified',
      args: ['replicate-corrupted', CORRUPTED],
    },
    {
      id: 'the-corrupted-replication-was-refused-outright',
      kind: 'assert',
      title:
        'Row 8 / Step 8 — and the refusal itself, in §5’s own vocabulary, so the ' +
        'extension above is never the only thing standing between a mismatch and a pass',
      predicate: 'refused',
      args: ['replicate-corrupted'],
    },
    {
      id: 'holding-a-copy-is-not-a-lineage-edge',
      kind: 'assert',
      title:
        'Row 8 / Step 8 — §7.1(d) held through the §3.2/§3.3 projections as well: a C2PA hard ' +
        'binding and an OMC derivation both bind to CONTENT, not to a holder, so replication ' +
        'is invisible to them and the ADR-0010 bridge survives federation without a clause',
      predicate: 'copy_is_not_lineage',
      args: [REPLICATED],
    },
    {
      id: 'the-governing-policy-travelled-with-the-copy',
      kind: 'assert',
      title:
        'Step 8 / MA-5, the fold — (d)’s ONE exception, and it is narrow on purpose. The §2 ' +
        'pair is the single thing permitted to accompany a replication besides the bytes, and ' +
        'it travels precisely because it is NOT synthesized: it is the asset’s own governing ' +
        'policy, read off an envelope a participant asserted. No envelope is fabricated, no ' +
        'lineage edge written, no prov minted, no field added to §2 — and no asset id moves, ' +
        'because the pair is outside the id by §2’s own rule',
      predicate: 'policy_travelled_with_the_copy',
      args: [REPLICATED, 'describe-domain-a-policies', 'replicate-on-reference'],
    },
    {
      id: 'bytes-without-a-policy-were-not-served-onward',
      kind: 'assert',
      title:
        'Step 9 / MA-5, the fold — the case a laundering hole would run through. A holder with ' +
        'the bytes and not the policy fails closed across an authority boundary, serves inside ' +
        'its own domain if it likes, and synthesizes nothing to get past the gate. The ' +
        'assertion is over an ABSENCE, so the predicate checks the absence is still there ' +
        'afterwards: a refusal followed by a minted pair satisfies "fail closed" while doing ' +
        'what (d) forbids',
      predicate: 'no_policy_no_onward_serve',
      args: ['serve-onward-without-the-policy', UNGOVERNED],
    },
    {
      id: 'the-ungoverned-copy-was-refused-outright',
      kind: 'assert',
      title:
        'Step 9 / MA-5 — and the refusal in §5’s own vocabulary, so the extension above is ' +
        'never the only thing standing between an ungoverned copy and a pass',
      predicate: 'refused',
      args: ['serve-onward-without-the-policy'],
    },
    {
      id: 'the-egress-refusal-was-decided-on-the-assets-own-policy',
      kind: 'assert',
      title:
        'Step 9 / MA-5, the fold — `refused` says the fetch was refused; this says what it was ' +
        'refused ON. Before 0.3.5 the only thing a store could decide with was its own ' +
        'domain’s policy, and the same refusal at the same boundary was the finding rather ' +
        'than conformance. Where a local-only egress governs an asset, no holder may serve it ' +
        'across a boundary irrespective of that holder’s own policy',
      predicate: 'egress_refused_on_its_own_policy',
      args: ['egress-refused-at-the-boundary', LOCAL_ONLY],
    },
    {
      id: 'the-local-only-asset-never-left-domain-a',
      kind: 'assert',
      title:
        'Step 9 — the outbound leg, in §5’s own vocabulary. Store A evaluates the asset’s own ' +
        'license and egress IN ADDITION TO its own domain’s policy — both must permit the ' +
        'serve, either alone may refuse it — and no clause lets domain B read that refusal as ' +
        'anything but a refusal',
      predicate: 'refused',
      args: ['egress-refused-at-the-boundary'],
    },
    {
      id: 'the-unreachable-store-broke-no-reference',
      kind: 'assert',
      title:
        'Row 10 / Step 10 — §7.1(f), and KCB delta L’s dangling-ref tolerance absorbing it ' +
        'without a special case. A reference whose bytes are not reachable is a pending fetch, ' +
        'never a broken identifier',
      predicate: 'dangling_ref_tolerated',
      args: [ORPHANED],
    },
    {
      id: 'the-replicated-asset-still-declares-its-world',
      kind: 'assert',
      title:
        'Step 10 — the regression guard replication most threatens: a copy that changed which ' +
        'world its asset depicts would break the firewall from the media side, so the ' +
        'surviving envelope is checked, not assumed',
      predicate: 'source_world_is',
      args: [REPLICATED, 'worldsim:world:alderforest'],
    },
  ],
};

