/**
 * The whole resolver under Node: `core.ts`, plus the parts that need Node — the HTTP service, its
 * launcher, the file-backed cache and link store, and grounding-pack ingest. A browser page imports
 * `@agora/resolver/core` instead.
 */
export * from './core.ts';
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
