/**
 * The KINP resolver reference implementation (`koine/specs/identity.md` §8).
 *
 * Resolves identifiers and reconciles duplicate entity references, backed by whichever service
 * the deployment names as its authoritative store for real-world entities (§11 decision 1).
 * Like the registry it is a *lookup* service (ADR-0001 decision 3) — it returns identity,
 * never relayed payloads.
 *
 * Two implementations, one seam:
 *
 * - {@link createAuthorityResolver} — dials the authority, computes the `same_as` closure
 *   without ever crossing a `based_on` edge (§4.3), matches descriptors in the
 *   OpenRefine/Wikidata shape (§4.5), applies the hybrid merge policy (§11 decision 2), and
 *   falls back to a local cache when the authority is unreachable (§8).
 * - {@link createLocalResolver} — answers only the questions that need no authority: an id
 *   that is already a well-formed KINP id resolves to itself. It refuses everything else
 *   loudly rather than guessing, because a resolver that quietly invented ids would seed the
 *   fabric with entities nothing else can join against — the precise failure §4 prevents.
 *
 * The console defaults to the local one and takes the dialing one when it is given an
 * authority address, so a run with no authority in it is degraded, not broken.
 */
import { kindOf, worldOf, SPEC_VERSIONS } from '@agora/schemas';

import {
  ResolverUnavailableError,
  type EntityRef,
  type ReconciliationQuery,
  type ReconciliationResult,
  type Resolver,
  type ResolvedIdentity,
  RESOLVER_IDENTITY,
} from './types.ts';

export {
  AuthorityUnreachableError,
  CONSENSUS_REALITY,
  RESOLVER_IDENTITY,
  ResolverUnavailableError,
  type AuthorityResolver,
  type ClosureLink,
  type EntityRef,
  type LinkProposal,
  type LinkRelation,
  type ProvenanceRef,
  type ReconciliationCandidate,
  type ReconciliationProperty,
  type ReconciliationQuery,
  type ReconciliationResult,
  type ResolutionAuthority,
  type ResolvedIdentity,
  type Resolver,
  type WithheldLink,
} from './types.ts';
export {
  DEFAULT_MERGE_POLICY,
  decideLink,
  inheritsIdentity,
  isForkOf,
  mergePolicy,
  namespaceOf,
  resolveWorld,
  thresholdFor,
  worldFor,
  type LinkDecision,
  type MergePolicy,
} from './policy.ts';
export { createMemoryCache, type ResolverCache } from './cache.ts';
export {
  createFileCache,
  createFileLinkStore,
  createMemoryLinkStore,
  type LinkStore,
} from './persistence.ts';
export {
  createResolverServer,
  type ResolverService,
  type ResolverServerOptions,
  type ServiceAddress,
} from './server.ts';
export {
  DEFAULT_RESOLVER_HOST,
  DEFAULT_RESOLVER_PORT,
  resolverLaunchFromEnv,
  startResolver,
  type ResolverEnv,
  type ResolverLaunch,
  type StartedResolver,
} from './main.ts';
export {
  createGroundingResolver,
  DEFAULT_FUZZY_THRESHOLD,
  EQUIVALENCE_RELATIONS,
  EXACT_ID_CONFIDENCE,
  EXACT_NAME_CONFIDENCE,
  FUZZY_SCALE,
  GroundingPackError,
  INGEST_REJECTION_CODES,
  normalizeName,
  PACK_REFUSAL_CODES,
  similarity,
  type EquivalenceLink,
  type EquivalenceRelation,
  type GroundingEntity,
  type GroundingOptions,
  type GroundingResolver,
  type IngestRejection,
  type IngestRejectionCode,
  type IngestReport,
  type PackRefusalCode,
} from './grounding.ts';
export {
  closureOver,
  createAuthorityResolver,
  readCandidates,
  readResolution,
  type AuthorityFetch,
  type AuthorityLink,
  type AuthorityOptions,
  type AuthorityRequestInit,
  type AuthorityResponse,
  type ClosureOptions,
  type ClosureResult,
} from './authority.ts';

/**
 * A resolver with no backing store: it recognises ids, and refuses to invent them.
 *
 * Enough for the conformance console to resolve the provider ids the registry hands it; not
 * enough to resolve a name or to assert an equivalence, which is exactly where the
 * authority's job begins.
 */
export function createLocalResolver(): Resolver {
  return {
    resolve(ref: EntityRef): Promise<ResolvedIdentity> {
      const id = ref.id;
      const kind = id === undefined ? undefined : kindOf(id);
      if (id === undefined || kind === undefined) {
        return Promise.reject(
          new ResolverUnavailableError(
            `cannot resolve ${describe(ref)} without a minting authority`,
          ),
        );
      }
      const resolved: ResolvedIdentity = {
        id,
        kind,
        authority: 'local',
        confidence: 1,
        sameAs: [],
        closure: [],
        withheld: [],
        basedOn: [],
        provenance: [],
        attachedAssets: [],
      };
      const world = ref.world ?? worldOf(id);
      if (world !== undefined) resolved.world = world;
      return Promise.resolve(resolved);
    },
    reconcile(query: ReconciliationQuery): Promise<ReconciliationResult> {
      return Promise.reject(
        new ResolverUnavailableError(
          `cannot reconcile ${JSON.stringify(query.query)}: equivalence is the authority's to assert`,
        ),
      );
    },
  };
}

export interface ResolverDescription {
  identity: string;
  kinpVersion: string;
  /** The grounding-pack contract the ingest surface reads (KGP §2). */
  kgpVersion: string;
  /** True once a resolver that dials the authority exists — it does (US-CS4). */
  implemented: boolean;
  verbs: readonly string[];
  /**
   * The bundles this resolver *accepts*, kept off {@link ResolverDescription.verbs} on purpose:
   * `verbs` is identity.md §8's list, and grounding-pack ingest is KGP's contract, not a fourth
   * identity verb. Conflating them would read as the resolver having grown a data-plane API.
   */
  ingests: readonly string[];
}

export function describeResolver(): ResolverDescription {
  return {
    identity: RESOLVER_IDENTITY,
    kinpVersion: SPEC_VERSIONS.kinp,
    kgpVersion: SPEC_VERSIONS.kgp,
    implemented: true,
    verbs: ['resolve', 'reconcile'],
    ingests: ['grounding-pack'],
  };
}

function describe(ref: EntityRef): string {
  return JSON.stringify(ref.id ?? ref.name ?? ref);
}
