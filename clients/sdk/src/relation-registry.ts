/**
 * The relation-registry loader — how a consumer gets the shared registry.
 *
 * koine holds the vocabulary and agora holds the tooling (ADR-0001), so a consumer *loads* the
 * vocabulary rather than vendoring it. That alone is what a claim is checked and hashed against
 * ({@link loadRelationVocabulary}). How particular projects' own predicates map onto it is each
 * deployment's data, not koine's, so {@link loadRelationRegistry} takes a second address for it.
 * Both go through `@agora/schemas`'s validator, so nothing reaches a caller unvalidated, and the
 * pair is cross-checked — a mapping that names a relation no TSV declares is rejected at load,
 * not discovered at claim time.
 *
 * What the loader adds over the validator is the two indexes a consumer actually needs:
 *
 * - {@link LoadedRegistry.relation} — a relation's published signature, for normalizing and
 *   hashing a claim (KGP §3.2). Since 0.6.0 that signature carries `arg_types` too, which is what
 *   selects the canonicalization rule each argument position is emitted under (rule 1);
 * - {@link LoadedRegistry.egressFor} — a project's predicates ⇄ their KGP §7.2 egress class,
 *   which is exactly the `RelationEgress` lookup `filterPackForEgress` and `assertPackEgress`
 *   take. The registry is where egress is *declared*; those two are where it is enforced.
 *
 * The loader fetches; it never writes and never mirrors. A cached copy is the caller's, and
 * a caller that edits one has forked the registry.
 */
import {
  assertRelationsResolve,
  DIALECT_TIERS,
  parseRegistry,
  parseVocabulary,
  predicateNames,
  RegistryError,
  RELATION_REGISTRY,
  relationSignature,
  type DialectTier,
  type EgressClass,
  type MappingEntry,
  type RegistryDocument,
  type RegistrySnapshot,
  type RelationEgress,
  type RelationRow,
} from '@agora/schemas';

/** The slice of `fetch` a load needs — structural, so a test can pass three lines. */
export type RegistryFetch = (
  url: string,
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export interface LoadOptions {
  fetch?: RegistryFetch;
}

/**
 * Thrown when the registry could not be retrieved. A validation failure is a RegistryError.
 *
 * `url` is a declared field assigned in the constructor rather than a TypeScript *parameter
 * property*, because the SDK's own source is what a workspace consumer resolves: Node's
 * strip-only TypeScript loader (`node participant.ts`) refuses a parameter property outright,
 * so one here would make `examples/participant-starter` unrunnable in-tree.
 */
export class RegistryFetchError extends Error {
  /** The address the load was attempting when it failed. */
  readonly url: string;

  constructor(message: string, url: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RegistryFetchError';
    this.url = url;
  }
}

/** koine's vocabulary as a consumer uses it: the validated rows, plus the lookups over them. */
export interface LoadedVocabulary {
  readonly relations: readonly RelationRow[];
  /** A published relation, or `undefined` — never a guess: an unknown relation is a bug. */
  relation(name: string): RelationRow | undefined;
  /** `relation · arity · arg_roles · arg_types · symmetric`, the thing that must never change. */
  signature(name: string): string | undefined;
}

/** The vocabulary together with one deployment's mappings onto it. */
export interface LoadedRegistry extends LoadedVocabulary, RegistrySnapshot {
  /** One bridged project's mapping entries, in published order. */
  entries(project: string): readonly MappingEntry[];
  /**
   * The KGP §7.2 egress class of each predicate `project` emits, ready to hand to
   * `filterForEgress` / `assertPackEgress`. Undefined for a predicate the registry does not
   * mention — the caller decides, and `egressOf` defaults it to `exportable` (§7.2).
   */
  egressFor(project: string): RelationEgress;
  /**
   * The KGP §5 dialect tier each of `project`'s predicates needs to be evaluated. Where a
   * predicate appears in entries of differing tiers this reports the *highest*: a consumer
   * must be able to evaluate everything that arrives, not the easiest of it.
   */
  dialectFor(project: string): (predicate: string) => DialectTier | undefined;
}

/**
 * Load koine's relation vocabulary. `baseUrl` is anything that serves koine's `registry/…` — a
 * raw-file host, or a mirror of the repo.
 */
export async function loadRelationVocabulary(
  baseUrl: string,
  options: LoadOptions = {},
): Promise<LoadedVocabulary> {
  const get = fetchFrom(options, baseUrl);
  const { core, domains } = RELATION_REGISTRY.vocabulary;
  return indexVocabulary(await vocabulary(get, baseUrl, [core, ...domains]));
}

/**
 * Load koine's vocabulary from `baseUrl` and one deployment's predicate mapping from
 * `mappingsUrl`, the full address of the file. koine does not publish one.
 *
 * A mapping names the vocabulary files it relies on. Any this build does not already read are
 * loaded too, from the same place and only if they sit where koine keeps them.
 */
export async function loadRelationRegistry(
  baseUrl: string,
  mappingsUrl: string,
  options: LoadOptions = {},
): Promise<LoadedRegistry> {
  const get = fetchFrom(options, baseUrl);
  const document = parseRegistry(json(await text(get, mappingsUrl), mappingsUrl));
  const relations = await vocabulary(get, baseUrl, vocabularyPaths(document));
  assertRelationsResolve(document, relations);
  return indexRegistry({ document, relations });
}

function fetchFrom(options: LoadOptions, url: string): RegistryFetch {
  const get = options.fetch ?? (globalThis as { fetch?: RegistryFetch }).fetch;
  if (get === undefined) throw new RegistryFetchError('no fetch implementation available', url);
  return get;
}

/** The files at `paths` under `baseUrl`, parsed as one vocabulary. */
async function vocabulary(
  get: RegistryFetch,
  baseUrl: string,
  paths: readonly string[],
): Promise<readonly RelationRow[]> {
  const base = baseUrl.replace(/\/+$/, '');
  return parseVocabulary(
    await Promise.all(
      paths.map(async (path) => ({ path, text: await text(get, `${base}/${path}`) })),
    ),
  );
}

function indexVocabulary(relations: readonly RelationRow[]): LoadedVocabulary {
  const rows = new Map(relations.map((row) => [row.relation, row]));
  return {
    relations,
    relation: (name) => rows.get(name),
    signature: (name) => {
      const row = rows.get(name);
      return row === undefined ? undefined : relationSignature(row);
    },
  };
}

/** Index an already-fetched registry. The seam a caller with its own transport plugs into. */
export function indexRegistry(snapshot: RegistrySnapshot): LoadedRegistry {
  const egress = new Map<string, Map<string, EgressClass>>();
  const dialect = new Map<string, Map<string, DialectTier>>();
  for (const [project, mappings] of Object.entries(snapshot.document.projects)) {
    egress.set(project, indexEgress(mappings.relations));
    dialect.set(project, indexDialect(mappings.relations));
  }
  return {
    ...snapshot,
    ...indexVocabulary(snapshot.relations),
    entries: (project) => snapshot.document.projects[project]?.relations ?? [],
    egressFor: (project) => {
      const index = egress.get(project);
      return (predicate) => index?.get(predicate);
    },
    dialectFor: (project) => {
      const index = dialect.get(project);
      return (predicate) => index?.get(predicate);
    },
  };
}

/** This build's vocabulary files, plus any other the document names from the same directory. */
function vocabularyPaths(document: RegistryDocument): readonly string[] {
  const { core, domains } = RELATION_REGISTRY.vocabulary;
  const directory = core.slice(0, core.lastIndexOf('/'));
  const index = document.relationRegistry;
  if (`${directory}/${index.core}` !== core) {
    throw new RegistryError(
      `the mapping names its core vocabulary as ${index.core}, but this build reads ${core}`,
    );
  }
  const named = index.domains.map((path) => `${directory}/${path}`);
  const foreign = named.find((path) => !/^registry\/relations\/[\w-]+\.tsv$/.test(path));
  if (foreign !== undefined) {
    throw new RegistryError(`the mapping names a vocabulary file koine does not keep: ${foreign}`);
  }
  return [core, ...new Set([...domains, ...named])];
}

async function text(get: RegistryFetch, url: string): Promise<string> {
  const failed = (cause: unknown): never => {
    throw new RegistryFetchError(`${url} could not be fetched`, url, { cause });
  };
  const response = await get(url).catch(failed);
  if (!response.ok) {
    throw new RegistryFetchError(`${url} answered ${String(response.status)}`, url);
  }
  return response.text().catch(failed);
}

function json(body: string, url: string): unknown {
  try {
    return JSON.parse(body);
  } catch (cause) {
    throw new RegistryFetchError(`${url} did not answer with JSON`, url, { cause });
  }
}

/**
 * Predicate → egress class, **most restrictive wins**. Two entries naming one predicate is a
 * registry to fix, but until it is, a producer that treats the predicate as exportable has
 * already leaked; one that withholds it has only lost a record.
 */
function indexEgress(entries: readonly MappingEntry[]): Map<string, EgressClass> {
  const index = new Map<string, EgressClass>();
  for (const entry of entries) {
    for (const predicate of predicateNames(entry.external)) {
      if (index.get(predicate) === 'local-only') continue;
      index.set(predicate, entry.egress);
    }
  }
  return index;
}

/** Predicate → the highest dialect tier any entry declares for it. */
function indexDialect(entries: readonly MappingEntry[]): Map<string, DialectTier> {
  const index = new Map<string, DialectTier>();
  for (const entry of entries) {
    if (entry.dialect === null) continue;
    for (const predicate of predicateNames(entry.external)) {
      const known = index.get(predicate);
      const higher =
        known === undefined || DIALECT_TIERS.indexOf(entry.dialect) > DIALECT_TIERS.indexOf(known);
      if (higher) index.set(predicate, entry.dialect);
    }
  }
  return index;
}
