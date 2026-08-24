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
 * **It did not come out clean.** Deltas **MA-1…MA-11** are open, **MA-1…MA-6** blocking, and
 * none is folded — all three specs stay Candidate. That fact governs this whole encoding, so
 * it is stated before anything else: *a document that asserted the broken properties would be
 * asserting a fold koine has not made.*
 *
 * ## What this encoding asserts — and what it deliberately does not
 *
 * The prose's own §Assertions table lists ten. Five have **no** KCS §5 predicate and three
 * more borrow a neighbour's meaning, which is finding **MA-11**: every §5 predicate was
 * written for a fabric with one holder of each authority role, so *this entry came from that
 * peer*, *this closure stayed inside one authority*, *these bytes verified* are unassertable.
 * MA-11 files that as evidence for KCS open question 1, exactly as **V-8** did in
 * `e2e-live-schema-mutation.md` — and the four predicates in `../authority.ts` are that
 * escape hatch, declared as **console extensions** and reported as such, never as §5.
 *
 * So the encoding replays every step, including the ones that broke, and asserts **only the
 * federation properties the pass attacked and could not break**:
 *
 * | Prose row | Step | Encoded as | |
 * |---|---|---|---|
 * | 1 | 1 | `always_completes` | minting with **both** authorities dark |
 * | 2 | 2 | `based_on_exists` | domain A's firewall edge — the half that held |
 * | 4 | 4 | `claims_converge` | normalization converges *within* a domain |
 * | 5 | 5 | `capability_path_exists` + `peer_entries_unreconciled` (ext) | the merged set is ranked, both authorities returned |
 * | 7 | 7 | `refused` + `expect: reject` | a cross-domain grant is not honoured |
 * | 8 | 8 | `asset_id_stable_across_holders`, `replicated_bytes_verified`, `copy_is_not_lineage` (ext) + `refused` | the three §7.1 clauses that held |
 * | 9 | 9 | `refused` | the **outbound** egress leg, which is the half that works |
 * | 10 | 10 | `dangling_ref_tolerated` + `source_world_is` | an unreachable store invalidates nothing |
 *
 * **What is encoded but NOT asserted, and why each one.** Every item here is a step whose
 * answer this document records — so the exposure is visible to a reader of the report — with
 * no assertion claiming the property holds, because on today's contracts it does not:
 *
 * * **MA-2** (`reconcile-in-domain-b`) — KINP §4.5's relation-choice rule needs the
 *   candidate's world and its inherit-as-identity mode. Both are published by the world
 *   producer in the *other* domain, no KCB verb returns them, and §4.5's third branch covers
 *   low *confidence*, not a **missing operand**. A 0.93 match with an unresolvable world
 *   falls through to `same_as`. The firewall is not over-merged; it is **absent on the second
 *   authority** — so a `no_sameas_across_worlds` here would assert a fail-closed branch §4.5
 *   does not have.
 * * **MA-1** (`merged-closure`) — §4.1 computes the merged entity as a query-time closure over
 *   the union of both authorities' links, while §11 decision 2 scopes the threshold and the
 *   review queue *inside* an authority. The closure is governed by its weakest link, and the
 *   weakest was above **its issuer's** threshold for **its issuer's** purposes. Nothing scopes
 *   a closure to an authority, so the fixture records the closure and its weakest issuer and
 *   asserts nothing about it.
 * * **MA-3 / MA-4** (`claim-in-domain-b`) — §6 re-expresses claims against *the* canonical
 *   entity, singular, and §5 makes the default real world *the identity authority's*
 *   `…:world:consensus-reality`. Two authorities means two of each, so one fact mints two
 *   claim ids — **even for an entity both anchor to the same external authority**. There is no
 *   cross-domain convergence target to assert against; `claims_converge` is therefore asserted
 *   *within* domain A only, which is precisely the scope the property still has.
 * * **MA-5** (`replicate-on-reference`) — KMI §7.1(e)'s egress gate has no operand: the §2
 *   envelope carries no `license` and no `egress` field, and §7.1(d) forbids synthesizing one.
 *   The *outbound* refusal (Step 9) is asserted because store A decides at its own boundary
 *   and that half works; nothing asserts that the policy **travelled** with the copy, because
 *   it did not.
 * * **MA-8 / MA-9** (`peered-find`) — three of §3.1's six clauses have no carrier in the §3
 *   response: no field for the serving peer's KINP id, none marking an entry peered vs. local,
 *   none for observation time, no partial-result channel for an unreachable peer. So
 *   `peer_entries_unreconciled` asserts the **plurality and ranking** of §3.1(d) and says
 *   nothing about attribution — approximating (c) by rank would be inventing the carrier MA-8
 *   is the finding about.
 * * **MA-10** (`fetch-from-decommissioned-store`) — §7.1(f)'s *pending fetch, never a broken
 *   identifier* is right and held; what broke is that *pending* became unfalsifiable, since
 *   retention is `MAY` and no clause requires a durable holder. `dangling_ref_tolerated`
 *   asserts what (f) protects; nothing asserts a consumer could **conclude**, because it
 *   cannot.
 *
 * Recording that here rather than silently omitting it is the point — a reader should be able
 * to see exactly which of the pass's eleven findings this encoding covers, and which it
 * cannot honestly cover yet.
 *
 * **Cast.** KINP §3.4 illustrative placeholders, across two domains. Domain A: `refkb`
 * (identity authority), `orchestrator` (host + registry A), `analyzer` (knowledge producer),
 * `mediastore` (store A). Domain B: `archivekb` (identity authority), `assetstore` (store B),
 * and `coordinator` (host + registry B) — which appears only as a grant issuer inside other
 * peers' answers, because no step dials it. The last three are minted by the prose's own
 * §Setup: §3.4's table holds exactly one identity authority, one host and one media producer,
 * and a federation needs two of each.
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
/** Domain A's default real world — and, per MA-4, only *one* of the fabric's two. */
const CONSENSUS_A = 'refkb:world:consensus-reality';

/** The asset that crosses the boundary and is held, verified, by both stores (Step 8). */
const REPLICATED = 'mediastore:asset:blake3-a1b2c3';
/** Bytes that do not hash to the id they were requested under (Step 8, §7.1c). */
const CORRUPTED = 'mediastore:asset:blake3-5e8d10';
/** Local-only under domain A's policy: it never leaves the domain (Step 9). */
const LOCAL_ONLY = 'mediastore:asset:blake3-9f4e21';
/** Held only by the decommissioned store A, and never replicated (Step 10). */
const ORPHANED = 'mediastore:asset:blake3-77d0aa';

/** The one fact both domains hold, re-expressed — one claim id inside domain A (Step 4). */
const CONVERGED_CLAIM = 'refkb:claim:blake3-7c1dbe';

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
        'Step 2 / MA-2 — the same question, asked of the OTHER authority, which is the whole ' +
        'point of federating. Its two operands live in domain A, no KCB verb returns them, and ' +
        '§4.5 has no branch for a missing operand. Recorded; unasserted (see the module note)',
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
        'Step 3 / MA-1 — the consumer computes §4.1’s query-time view over the UNION of ' +
        'both authorities’ links. Three links, each conformant where it was issued; one ' +
        'closure, governed by its weakest. Recorded; unasserted',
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
        'Step 4 / MA-3 + MA-4 — the same fact in domain B, normalized just as faithfully, ' +
        'against B’s canonical entity and B’s default real world. Two of each means ' +
        'two hashes for one fact. Recorded; unasserted — there is no convergence target',
      participant: ARCHIVEKB,
      capability: 'claim.reexpress',
      inputs: [
        { port: { plane: 'knowledge', shape: 'assertion' }, value: { relation: 'commands' } },
      ],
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
      id: 'egress-refused-at-the-boundary',
      kind: 'fetch',
      title:
        'Step 9 — the half that works: an asset whose governing policy forbids leaving domain ' +
        'A is requested from store A, and store A refuses at its own boundary. §7.1(e) is ' +
        'right about WHERE the decision is made',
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

    // ---- Assertions. Rows 1, 2, 4, 7, 9, 10 are KCS §5; rows 5 and 8 need the extensions. ----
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
      id: 'the-local-only-asset-never-left-domain-a',
      kind: 'assert',
      title:
        'Row 9 / Step 9 — the outbound leg, which is the half of §7.1(e) that works. Store A ' +
        'evaluates its own domain’s license and egress policy and fails closed; no clause ' +
        'lets domain B read that refusal as anything but a refusal',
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

/** Domain A's default real world — one of the fabric's two, per MA-4. Exported for tests. */
export const CONSENSUS_REALITY_A = CONSENSUS_A;
