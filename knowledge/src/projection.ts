/** KGP §4.1's RDF-star / PROV / JSON-LD egress projection, and the reader back.
 *
 * The pack remains authoritative.  This module deliberately has one mapping core and three
 * views of it: RDF-star is the statement model, PROV is the provenance vocabulary, and JSON-LD
 * is the JSON wire spelling.  A projection never invents a relation signature or a claim id.
 *
 * §4.1 rule 1 makes the projection an obligation in **both** directions — it "MUST round-trip
 * losslessly back to the canonical pack for every claim it projects", and what it declines to
 * project "MUST appear in the report", so the result is *complete or reported*.  That is why
 * {@link readProjection} exists beside {@link projectPack}, and why both hand back a
 * {@link ProjectionReport} rather than throwing the whole pack away over one record.
 *
 * **Rule 2 is enforced on the way back, and it is not a report.**  The `claim` id travels as an
 * annotation and "is **not** recomputed from the graph", so §4.1 obliges a consumer to "re-derive
 * the id per §3 from the recovered canonical and reject any claim whose annotation disagrees".
 * {@link readProjection} therefore takes the registry the signature comes from and re-runs
 * {@link canonicalClaim} over the *recovered* world, relation and arguments — never over the
 * carried `hash_input`, which would be checking the annotation against itself.  A disagreement
 * throws: rule 1's report covers what the projection declined to carry, whereas a claim whose id
 * does not re-derive is a projection that cannot be trusted at all, and carrying it with a log
 * line in front of it is the same failure with better manners.
 *
 * **Carrier terms.**  §4.1's mapping table names the annotations for a claim's identity-bearing
 * and filterable content, and its `kgp:` namespace "is reserved to this spec".  A pack carries
 * more than that table names — `hash_input` (§3.1's exact bytes), the KINP assertion-envelope id
 * (identity.md §7.1), whether a record is an assertion or a link, and the §2 envelope around
 * them all.  Those are carried under {@link AGORA_PROJECTION_NS}, agora's own namespace, never
 * minted into `kgp:`.  Dropping them instead would make the round trip lossy in exactly the way
 * rule 1 forbids; minting them into koine's namespace would be agora re-specifying koine.
 */
import { inspectPackEgress, type DialectTier, type Json, type PackLike } from '@agora/schemas';

import type { RelationLookup } from './admission.ts';
import { classifyLicense } from './license.ts';
import { canonicalClaim, ClaimError, hashClaimInput, type ClaimArgument } from './claim.ts';
import type {
  GroundingPack,
  PackAgent,
  PackAssertion,
  PackEntity,
  PackManifest,
  PackProvenance,
} from './pack.ts';

export const KGP_VOCABULARY = {
  kgp: 'https://koine.ecosystem/ns/kgp#',
  prov: 'http://www.w3.org/ns/prov#',
  time: 'http://www.w3.org/2006/time#',
  dcterms: 'http://purl.org/dc/terms/',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
} as const;

/**
 * agora's own namespace for the pack content §4.1's table does not name.  Kept separate from
 * `kgp:` on purpose (§4.1: "The `kgp:` namespace is reserved to this spec"); a consumer that
 * does not know these terms sees them as unrecognised annotations and must carry or report
 * them, which is precisely what the round trip asks of agora when it meets somebody else's.
 */
export const AGORA_PROJECTION_NS = 'https://agora.koine.example/ns/projection#';

/** The KINP §3.4 placeholder authority the CURIE↔IRI mapping is rooted at. */
const ID_BASE = 'https://id.koine.example/';

const XSD = {
  string: `${KGP_VOCABULARY.xsd}string`,
  integer: `${KGP_VOCABULARY.xsd}integer`,
  decimal: `${KGP_VOCABULARY.xsd}decimal`,
  boolean: `${KGP_VOCABULARY.xsd}boolean`,
  dateTimeStamp: `${KGP_VOCABULARY.xsd}dateTimeStamp`,
} as const;

/** Every term this module emits or reads, spelled once. */
const TERMS = {
  claimId: `${KGP_VOCABULARY.kgp}claimId`,
  confidence: `${KGP_VOCABULARY.kgp}confidence`,
  embeddingModel: `${KGP_VOCABULARY.kgp}embeddingModel`,
  licenseClass: `${KGP_VOCABULARY.kgp}licenseClass`,
  egressClass: `${KGP_VOCABULARY.kgp}egressClass`,
  dialect: `${KGP_VOCABULARY.kgp}dialect`,
  relation: `${KGP_VOCABULARY.kgp}relation/`,
  license: `${KGP_VOCABULARY.dcterms}license`,
  hasTime: `${KGP_VOCABULARY.time}hasTime`,
  hasBeginning: `${KGP_VOCABULARY.time}hasBeginning`,
  hasEnd: `${KGP_VOCABULARY.time}hasEnd`,
  inXSDDateTimeStamp: `${KGP_VOCABULARY.time}inXSDDateTimeStamp`,
  properInterval: `${KGP_VOCABULARY.time}ProperInterval`,
  instant: `${KGP_VOCABULARY.time}Instant`,
  wasAttributedTo: `${KGP_VOCABULARY.prov}wasAttributedTo`,
  /* carrier terms — agora's namespace, never `kgp:` */
  hashInput: `${AGORA_PROJECTION_NS}hashInput`,
  assertionId: `${AGORA_PROJECTION_NS}assertionId`,
  recordKind: `${AGORA_PROJECTION_NS}recordKind`,
  validTime: `${AGORA_PROJECTION_NS}validTime`,
  properties: `${AGORA_PROJECTION_NS}properties`,
  nodeKind: `${AGORA_PROJECTION_NS}nodeKind`,
  header: `${AGORA_PROJECTION_NS}header`,
  manifest: `${AGORA_PROJECTION_NS}manifest`,
  statement: `${AGORA_PROJECTION_NS}statement`,
  subject: `${AGORA_PROJECTION_NS}subject`,
  predicate: `${AGORA_PROJECTION_NS}predicate`,
  object: `${AGORA_PROJECTION_NS}object`,
  fields: `${AGORA_PROJECTION_NS}fields`,
  provenance: `${AGORA_PROJECTION_NS}provenance`,
  json: `${AGORA_PROJECTION_NS}json`,
} as const;

/** The annotations the reader consumes. Anything else is unrecognised, and is reported. */
const RECOGNISED_ANNOTATIONS: ReadonlySet<string> = new Set([
  TERMS.claimId,
  TERMS.confidence,
  TERMS.embeddingModel,
  TERMS.licenseClass,
  TERMS.egressClass,
  TERMS.dialect,
  TERMS.license,
  TERMS.hasTime,
  TERMS.hashInput,
  TERMS.assertionId,
  TERMS.recordKind,
  TERMS.validTime,
]);

export class ProjectionError extends Error {
  readonly code:
    | 'unsupported-arity'
    | 'unsupported-argument'
    | 'unsupported-field'
    | 'unreadable-projection'
    /** §4.1 rule 2 — the re-derived §3 id disagrees with the `kgp:claimId` annotation. */
    | 'claim-id-mismatch'
    /** §7.2 — the recovered pack carries content that must never have crossed a boundary. */
    | 'local-only'
    /** No published signature, so the id cannot be re-derived — and an unverified id is refused. */
    | 'unknown-relation';

  constructor(
    message: string,
    code: ProjectionError['code'] = 'unsupported-field',
  ) {
    super(message);
    this.name = 'ProjectionError';
    this.code = code;
  }
}

export interface RdfTerm {
  readonly termType: 'NamedNode' | 'Literal';
  readonly value: string;
  readonly datatype?: string;
}

/** An OWL-Time instant — `time:inXSDDateTimeStamp` on its own node (§4.1 vocabulary table). */
export interface RdfInstant {
  readonly termType: 'Instant';
  readonly inXSDDateTimeStamp: string;
}

/** `time:ProperInterval`. An open-ended interval omits the bound rather than encoding a sentinel. */
export interface RdfInterval {
  readonly termType: 'ProperInterval';
  readonly hasBeginning?: RdfInstant;
  readonly hasEnd?: RdfInstant;
}

/** What may sit on the right of an annotation: a term, or OWL-Time's interval node. */
export type RdfAnnotation = RdfTerm | RdfInterval;

export interface RdfStarStatement {
  readonly subject: RdfTerm;
  readonly predicate: RdfTerm;
  readonly object: RdfTerm;
}

export interface RdfStarRecord {
  readonly graph: RdfTerm;
  readonly statement: RdfStarStatement;
  readonly annotations: Readonly<Record<string, RdfAnnotation>>;
  readonly provenance: readonly ProvRecord[];
}

export interface ProvRecord {
  readonly source: RdfTerm;
  readonly confidence: RdfTerm;
  readonly properties: Readonly<Record<string, RdfTerm>>;
}

/**
 * The §2 envelope around the claims. §4.1 projects claims; a pack is more than its claims, and
 * a round trip that recovered the graph but not the envelope would recover a different pack.
 */
export interface PackHeader {
  readonly kgp_version: string;
  readonly pack_id: string;
  readonly producer: string;
  readonly worlds: readonly string[];
  readonly kind: 'snapshot' | 'delta';
  readonly basis: string | null;
  readonly dialect: DialectTier;
  readonly provenance: readonly PackAgent[];
}

export interface RdfStarProjection {
  readonly kind: 'rdf-star';
  readonly header: PackHeader;
  readonly records: readonly RdfStarRecord[];
  readonly entities: readonly Json[];
  readonly manifest: PackManifest;
}

export interface ProvProjection {
  readonly kind: 'prov';
  readonly header: PackHeader;
  readonly records: readonly RdfStarRecord[];
  readonly entities: readonly Json[];
  readonly manifest: PackManifest;
}

export interface JsonLdProjection {
  readonly '@context': Readonly<Record<string, string>>;
  readonly '@graph': readonly Json[];
}

/** Any one of the three §4.1 encodings, as {@link readProjection} accepts them. */
export type ProjectionView = RdfStarProjection | ProvProjection | JsonLdProjection;

/** A claim the projection declined to project, named rather than silently dropped (§4.1 rule 1). */
export interface OmittedClaim {
  readonly claim: string;
  readonly id: string;
  readonly code: 'unsupported-arity' | 'unsupported-argument';
  readonly reason: string;
}

/** An annotation the reader has no home for in the canonical pack — reported, never dropped. */
export interface UnrecognisedAnnotation {
  readonly claim: string;
  readonly term: string;
  readonly value: Json;
}

/** *Complete or reported*: what did not make it across, in either direction. */
export interface ProjectionReport {
  readonly omitted: readonly OmittedClaim[];
  readonly unrecognised: readonly UnrecognisedAnnotation[];
}

export interface PackProjection {
  readonly rdfStar: RdfStarProjection;
  readonly prov: ProvProjection;
  readonly jsonLd: JsonLdProjection;
  /** What the emitter declined to project. Empty when every claim crossed (§4.1 rule 1). */
  readonly report: ProjectionReport;
}

/** A projection read back to the canonical pack, with what could not be placed. */
export interface ProjectionReading {
  readonly pack: GroundingPack;
  readonly report: ProjectionReport;
}

/**
 * What {@link readProjection} needs beyond the projection itself.
 *
 * `relations` is **required**, and deliberately so.  §4.1 rule 2 obliges the consumer to re-derive
 * the id "per §3", and §3.2 rule 1 puts arity and argument order in the *registry's* hands — a
 * symmetric relation sorts its operands before hashing, so the same two arguments canonicalize
 * two different ways depending on a fact only the registry holds.  A reader with no registry
 * cannot perform the re-derivation, and an optional check is one nobody runs; so rather than
 * offer a mode in which rule 2 quietly does not apply, this asks for the lookup up front.
 */
export interface ProjectionReadOptions {
  /** A relation's published signature, or `undefined` — `LoadedRegistry.relation`'s shape. */
  readonly relations: RelationLookup;
}

/**
 * Project every claim in a canonical pack.
 *
 * No record is silently omitted: a relation outside §4.1's binary core is left out of the graph
 * and named in `report.omitted`, which is the mapping table's "omitted **with a report**" arm.
 * It is deliberately not a whole-pack abort — one arity-3 claim must not cost a consumer the
 * other thousand records.
 */
export function projectPack(pack: GroundingPack): PackProjection {
  const omitted: OmittedClaim[] = [];
  const records: RdfStarRecord[] = [];
  for (const claim of pack.assertions) pushRecord(records, omitted, pack, claim, 'assertion');
  for (const claim of pack.links) pushRecord(records, omitted, pack, claim, 'link');
  const entities = pack.entities.map(mapEntity);
  const header: PackHeader = {
    kgp_version: pack.kgp_version,
    pack_id: pack.pack_id,
    producer: pack.producer,
    worlds: pack.worlds,
    kind: pack.kind,
    basis: pack.basis,
    dialect: pack.dialect,
    provenance: pack.provenance,
  };
  const base = { header, records, entities, manifest: pack.manifest };
  return {
    rdfStar: { kind: 'rdf-star', ...base },
    prov: { kind: 'prov', ...base },
    jsonLd: {
      '@context': {
        kgp: KGP_VOCABULARY.kgp,
        prov: KGP_VOCABULARY.prov,
        time: KGP_VOCABULARY.time,
        dcterms: KGP_VOCABULARY.dcterms,
        xsd: KGP_VOCABULARY.xsd,
        agora: AGORA_PROJECTION_NS,
      },
      '@graph': [jsonLdHeader(header, pack.manifest), ...records.map(jsonLdRecord), ...entities],
    },
    report: { omitted, unrecognised: [] },
  };
}

/**
 * Read any of the three §4.1 encodings back to the canonical pack (rule 1's other direction).
 *
 * One reader over three inputs, because there is one mapping: RDF-star and PROV are two views
 * of the same record list, and JSON-LD is that list in its JSON spelling, so the JSON-LD arm
 * parses to the same records and rejoins the shared reconstruction below. Nothing here
 * normalises the recovered pack — a normalisation on this path is where losslessness quietly
 * goes to die, and the caller compares bytes.
 *
 * Every recovered claim then has its §3 id re-derived under `options.relations` and checked
 * against the `kgp:claimId` annotation (rule 2); a disagreement throws a
 * {@link ProjectionError} coded `claim-id-mismatch`.
 */
export function readProjection(
  projection: ProjectionView,
  options: ProjectionReadOptions,
): ProjectionReading {
  if ('@context' in projection) return readParts(readJsonLd(projection), options);
  return readParts(
    {
      header: projection.header,
      manifest: projection.manifest,
      records: projection.records,
      entities: projection.entities,
    },
    options,
  );
}

/* ── emit ────────────────────────────────────────────────────────────────────────────── */

function pushRecord(
  records: RdfStarRecord[],
  omitted: OmittedClaim[],
  pack: GroundingPack,
  claim: PackAssertion,
  recordKind: 'assertion' | 'link',
): void {
  try {
    records.push(mapClaim(pack, claim, recordKind));
  } catch (error) {
    if (!(error instanceof ProjectionError)) throw error;
    if (error.code !== 'unsupported-arity' && error.code !== 'unsupported-argument') throw error;
    omitted.push({ claim: claim.claim, id: claim.id, code: error.code, reason: error.message });
  }
}

function mapClaim(
  pack: GroundingPack,
  claim: PackAssertion,
  recordKind: 'assertion' | 'link',
): RdfStarRecord {
  if (claim.args.length !== 2) {
    throw new ProjectionError(
      `claim ${claim.id} has arity ${String(claim.args.length)}; KGP §4.1 projects only binary relations`,
      'unsupported-arity',
    );
  }
  const [subject, object] = claim.args.map(argumentTerm);
  if (subject === undefined || object === undefined) {
    throw new ProjectionError(`claim ${claim.id} has an incomplete argument list`, 'unsupported-argument');
  }
  const annotations: Record<string, RdfAnnotation> = {
    [TERMS.claimId]: literal(claim.claim, XSD.string),
    // §7.1's own classifier, not a second table: `kgp:licenseClass` is what a consumer FILTERS
    // on, so a class this module invented would admit records the §7.1 gate refuses. It also
    // fails closed on a license this build cannot classify (`proprietary`).
    [TERMS.licenseClass]: literal(classifyLicense(claim.license), XSD.string),
    [TERMS.egressClass]: literal(claim.egress, XSD.string),
    [TERMS.dialect]: literal(pack.dialect, XSD.string),
    [TERMS.license]: literal(claim.license, XSD.string),
    [TERMS.hashInput]: literal(claim.hash_input, XSD.string),
    [TERMS.assertionId]: literal(claim.id, XSD.string),
    [TERMS.recordKind]: literal(recordKind, XSD.string),
  };
  if (claim.confidence !== undefined) {
    annotations[TERMS.confidence] = literal(String(claim.confidence), XSD.decimal);
  }
  if (claim.valid_time !== undefined) {
    const interval = timeInterval(claim.valid_time);
    // OWL-Time carries the §4.1 shape; anything else rides under the carrier term rather than
    // being reshaped into it — a `valid_time` bent to fit is a lossy round trip with a table
    // reference in front of it.
    if (interval === null) annotations[TERMS.validTime] = jsonLiteral(claim.valid_time);
    else annotations[TERMS.hasTime] = interval;
  }
  if (claim.embedding_model !== undefined) {
    annotations[TERMS.embeddingModel] = named(claim.embedding_model);
  }
  return {
    graph: named(claim.world),
    statement: {
      subject,
      predicate: named(`${TERMS.relation}${claim.relation}`),
      object,
    },
    annotations,
    // Every `prov` record the merge retained (§3.3, §7 — "multiple `prov` records per claim"),
    // in the pack's own order. `prov:wasAttributedTo` is a list in the projection precisely so
    // a converged claim does not have to pick one producer to remember.
    provenance: [claim.provenance, ...(claim.merged_provenance ?? [])].map(provRecord),
  };
}

function argumentTerm(argument: Json): RdfTerm {
  if (typeof argument === 'string') return named(argument);
  if (typeof argument !== 'object' || argument === null || Array.isArray(argument)) {
    throw new ProjectionError('claim argument is not a KGP identifier or literal envelope', 'unsupported-argument');
  }
  const value = argument.value;
  const type = argument.type;
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
    throw new ProjectionError('literal argument has no scalar value', 'unsupported-argument');
  }
  // §3.2 rule 5's `value^^type-curie`: the datatype is a CURIE, so it lands under the placeholder
  // authority and can never collide with an `xsd:` IRI on the way back.
  if (type === 'typed') {
    const datatype = argument.datatype;
    if (typeof datatype !== 'string') {
      throw new ProjectionError('a typed literal argument carries no datatype CURIE', 'unsupported-argument');
    }
    return literal(String(value), curieToIri(datatype));
  }
  const datatypes: Record<string, string> = {
    string: XSD.string,
    integer: XSD.integer,
    decimal: XSD.decimal,
    boolean: XSD.boolean,
    datetime: XSD.dateTimeStamp,
  };
  if (typeof type !== 'string' || datatypes[type] === undefined) {
    throw new ProjectionError(`literal type ${String(type)} is not covered by KGP §4.1`, 'unsupported-argument');
  }
  return literal(String(value), datatypes[type]);
}

function provRecord(provenance: PackProvenance): ProvRecord {
  const properties: Record<string, RdfTerm> = {};
  for (const [key, value] of Object.entries(provenance)) {
    if (value === undefined) continue;
    properties[key] = scalarTerm(value);
  }
  return {
    source: named(provenance.source),
    confidence: literal(String(provenance.confidence), XSD.decimal),
    properties,
  };
}

function mapEntity(entity: PackEntity): Json {
  return {
    [TERMS.nodeKind]: 'entity',
    '@id': entity.csid,
    '@type': entity.entityType,
    [TERMS.fields]: entity.fields,
    [TERMS.provenance]: entity.provenance as Json,
    [TERMS.license]: entity.license,
    ...(entity.egress === undefined ? {} : { [TERMS.egressClass]: entity.egress }),
  } as Json;
}

function jsonLdHeader(header: PackHeader, manifest: PackManifest): Json {
  return {
    [TERMS.nodeKind]: 'header',
    '@id': header.pack_id,
    [TERMS.header]: header as unknown as Json,
    [TERMS.manifest]: manifest as unknown as Json,
  } as Json;
}

function jsonLdRecord(record: RdfStarRecord): Json {
  const annotated = annotationTerm(record.annotations[TERMS.claimId]);
  return {
    [TERMS.nodeKind]: 'claim',
    '@id': annotated?.value ?? '',
    '@graph': [{
      '@id': record.graph.value,
      [TERMS.statement]: {
        [TERMS.subject]: jsonTerm(record.statement.subject),
        [TERMS.predicate]: jsonTerm(record.statement.predicate),
        [TERMS.object]: jsonTerm(record.statement.object),
        ...Object.fromEntries(
          Object.entries(record.annotations).map(([key, value]) => [key, jsonAnnotation(value)]),
        ),
        [TERMS.wasAttributedTo]: record.provenance.map((entry) => ({
          '@id': entry.source.value,
          [TERMS.properties]: Object.fromEntries(
            Object.entries(entry.properties).map(([key, value]) => [key, jsonTerm(value)]),
          ),
        })),
      },
    }],
  } as Json;
}

/* ── read ────────────────────────────────────────────────────────────────────────────── */

interface ProjectionParts {
  readonly header: PackHeader;
  readonly manifest: PackManifest;
  readonly records: readonly RdfStarRecord[];
  readonly entities: readonly Json[];
}

function readParts(parts: ProjectionParts, options: ProjectionReadOptions): ProjectionReading {
  const assertions: PackAssertion[] = [];
  const links: PackAssertion[] = [];
  const unrecognised: UnrecognisedAnnotation[] = [];
  for (const record of parts.records) {
    const { claim, recordKind } = readRecord(record, unrecognised);
    rederiveClaimId(claim, options.relations);
    (recordKind === 'link' ? links : assertions).push(claim);
  }
  const pack: GroundingPack = {
    kgp_version: parts.header.kgp_version,
    pack_id: parts.header.pack_id,
    producer: parts.header.producer,
    worlds: parts.header.worlds,
    kind: parts.header.kind,
    basis: parts.header.basis,
    dialect: parts.header.dialect,
    entities: parts.entities.map(readEntity),
    assertions,
    links,
    provenance: parts.header.provenance,
    manifest: parts.manifest,
  };
  assertRecoveredEgress(pack);
  return { pack, report: { omitted: [], unrecognised } };
}

/**
 * §7.2 on the way back: a projection that reads back as `local-only` content is refused.
 *
 * The *filter* ran at pack construction and is "never delegated to the projection" — so a
 * conformant projection has nothing to hold back and this check is silent. It is here for the
 * two cases §7.2 does name: "a producer bug or a tampered pack", where the class travels "only
 * so a consumer can re-check it" and the consumer "MUST reject … and report it rather than
 * silently dropping". `egressOf` fails closed, so an egress class this build cannot interpret
 * is refused too, rather than read back as the `exportable` the pack type promises.
 *
 * It rejects rather than reports for the same reason rule 2 does: rule 1's report is for what
 * the projection declined to carry, and a record that must never have crossed a boundary is not
 * a gap in a projection — it is content that is already out.
 */
function assertRecoveredEgress(pack: GroundingPack): void {
  const report = inspectPackEgress(pack as unknown as PackLike);
  if (report.ok) return;
  const where = report.violations
    .map((violation) => `${violation.section}[${String(violation.index)}] ${violation.egress}`)
    .join(', ');
  throw new ProjectionError(
    `the recovered pack carries ${String(report.violations.length)} record(s) that must never ` +
      `have crossed a project boundary (KGP §7.2): ${where}. The egress filter runs at pack ` +
      `construction and is never delegated to a projection, so a projection that reads back as ` +
      `local-only is a producer bug or a tampered pack — refused here rather than round-tripped ` +
      `into a shareable record`,
    'local-only',
  );
}

function readRecord(
  record: RdfStarRecord,
  unrecognised: UnrecognisedAnnotation[],
): { claim: PackAssertion; recordKind: 'assertion' | 'link' } {
  const claimId = requireLiteral(record.annotations, TERMS.claimId);
  for (const [term, value] of Object.entries(record.annotations)) {
    if (RECOGNISED_ANNOTATIONS.has(term)) continue;
    unrecognised.push({ claim: claimId, term, value: jsonAnnotation(value) });
  }
  const predicate = record.statement.predicate.value;
  if (!predicate.startsWith(TERMS.relation)) {
    throw new ProjectionError(
      `predicate ${predicate} is not a KGP relation IRI (${TERMS.relation}<relation>)`,
      'unreadable-projection',
    );
  }
  const provenance = readProvenance(record.provenance, claimId);
  // Field order is the order `buildPack` writes it in (pack.ts `recordFor`): a recovered pack is
  // compared byte for byte, so the key order is part of what round-trips.
  const claim: Record<string, Json> = {
    id: requireLiteral(record.annotations, TERMS.assertionId),
    claim: claimId,
    world: iriToCurie(record.graph.value),
    relation: predicate.slice(TERMS.relation.length),
    args: [termToArgument(record.statement.subject), termToArgument(record.statement.object)],
    hash_input: requireLiteral(record.annotations, TERMS.hashInput),
    provenance: provenance.provenance as unknown as Json,
    license: requireLiteral(record.annotations, TERMS.license),
    egress: requireLiteral(record.annotations, TERMS.egressClass),
  };
  const confidence = record.annotations[TERMS.confidence];
  if (confidence !== undefined) claim.confidence = Number(annotationValue(confidence, TERMS.confidence));
  const interval = record.annotations[TERMS.hasTime];
  const residual = record.annotations[TERMS.validTime];
  if (interval !== undefined) claim.valid_time = readInterval(interval);
  else if (residual !== undefined) claim.valid_time = readJsonLiteral(residual, TERMS.validTime);
  const model = record.annotations[TERMS.embeddingModel];
  if (model !== undefined) claim.embedding_model = iriToCurie(annotationValue(model, TERMS.embeddingModel));
  if (provenance.merged.length > 0) claim.merged_provenance = provenance.merged as unknown as Json;
  const recordKind = requireLiteral(record.annotations, TERMS.recordKind);
  if (recordKind !== 'assertion' && recordKind !== 'link') {
    throw new ProjectionError(`record kind ${recordKind} is neither an assertion nor a link`, 'unreadable-projection');
  }
  return { claim: claim as unknown as PackAssertion, recordKind };
}

/**
 * §4.1 rule 2, on the recovered canonical: re-derive the §3 id and reject any disagreement.
 *
 * The derivation runs over `claim.world`, `claim.relation` and `claim.args` **as recovered from
 * the graph**, under the registry's published signature. It deliberately does not touch the
 * carried `hash_input`: re-hashing that would compare an annotation against itself and would pass
 * on a projection whose subject, object, world or relation had been rewritten. The carried
 * `hash_input` is instead *checked against* the derivation, because pack.ts's contract is that it
 * holds "the exact §3.1 `HASH_INPUT` the id was taken over" — a copy that disagrees with the bytes
 * the id re-derives from is the same defect one layer down.
 */
function rederiveClaimId(claim: PackAssertion, relations: RelationLookup): void {
  const row = relations(claim.relation);
  if (row === undefined) {
    throw new ProjectionError(
      `claim ${claim.claim} names the relation ${claim.relation}, which the registry does not ` +
        `publish, so its id cannot be re-derived. KGP §3.2 rule 1 puts arity and argument order ` +
        `in the registry's hands and §4.1 rule 2 makes the re-derivation an obligation — an id ` +
        `nobody can check is not one to carry`,
      'unknown-relation',
    );
  }
  // `args` is `Json[]` on the record and `ClaimArgument[]` in §3.2's vocabulary; the reader
  // rebuilt each one as a CURIE string or a literal envelope, which is exactly that union.
  const recovered = {
    world: claim.world,
    relation: claim.relation,
    args: claim.args as readonly ClaimArgument[],
  };
  let canonical: string;
  try {
    canonical = canonicalClaim(recovered, row);
  } catch (error) {
    if (!(error instanceof ClaimError)) throw error;
    throw new ProjectionError(
      `claim ${claim.claim} does not canonicalize back under ${row.relation}'s published ` +
        `signature, so §4.1 rule 2's re-derivation cannot be performed: ${error.message}`,
      'claim-id-mismatch',
    );
  }
  const derived = hashClaimInput(canonical);
  if (derived !== claim.claim) {
    throw new ProjectionError(
      `the projection annotates this claim ${claim.claim}, but the recovered canonical ` +
        `${JSON.stringify(canonical)} re-derives ${derived} (KGP §3.1). §4.1 rule 2 rejects the ` +
        `claim rather than carrying it: the id is content-addressed, so a disagreement means the ` +
        `graph and the annotation describe two different facts`,
      'claim-id-mismatch',
    );
  }
  if (canonical !== claim.hash_input) {
    throw new ProjectionError(
      `claim ${claim.claim} carries the HASH_INPUT ${JSON.stringify(claim.hash_input)} but the ` +
        `recovered canonical is ${JSON.stringify(canonical)} — a record must carry the exact ` +
        `bytes its id was taken over (KGP §3.1), or a consumer re-verifying the cheap way gets a ` +
        `different answer than one re-deriving per §3.2`,
      'claim-id-mismatch',
    );
  }
}

/**
 * Every `prov` record on a claim, back to the pack's shape (§3.3, §7).
 *
 * `prov:wasAttributedTo` is a list because a merged claim carries the provenance of **all** the
 * producers that minted its id, and dropping the tail here would turn §3.3's convergence into a
 * round trip that quietly forgets who else said it. The first record is the pack's `provenance`
 * and the rest are its `merged_provenance`, which is the split `pack.ts` makes for koine's
 * one-object-per-record schema.
 */
function readProvenance(
  records: readonly ProvRecord[],
  claimId: string,
): { provenance: PackProvenance; merged: PackProvenance[] } {
  const recovered = records.map((record) => readProvRecord(record, claimId));
  const first = recovered[0];
  if (first === undefined) {
    throw new ProjectionError(`claim ${claimId} carries no PROV record`, 'unreadable-projection');
  }
  return { provenance: first, merged: recovered.slice(1) };
}

function readProvRecord(record: ProvRecord, claimId: string): PackProvenance {
  const provenance: Record<string, Json> = {};
  for (const [key, term] of Object.entries(record.properties)) provenance[key] = termToJson(term);
  if (typeof provenance.source !== 'string') {
    throw new ProjectionError(`claim ${claimId} has no prov:source`, 'unreadable-projection');
  }
  if (typeof provenance.confidence !== 'number') {
    throw new ProjectionError(`claim ${claimId} has no numeric prov confidence`, 'unreadable-projection');
  }
  return provenance as unknown as PackProvenance;
}

function readEntity(entity: Json): PackEntity {
  if (typeof entity !== 'object' || entity === null || Array.isArray(entity)) {
    throw new ProjectionError('an entity node is not an object', 'unreadable-projection');
  }
  const csid = entity['@id'];
  const entityType = entity['@type'];
  const license = entity[TERMS.license];
  if (typeof csid !== 'string' || typeof entityType !== 'string' || typeof license !== 'string') {
    throw new ProjectionError('an entity node is missing its csid, type or license', 'unreadable-projection');
  }
  const egress = entity[TERMS.egressClass];
  const recovered: Record<string, Json> = {
    csid,
    entityType,
    fields: entity[TERMS.fields] ?? null,
    provenance: entity[TERMS.provenance] ?? null,
    license,
  };
  if (egress !== undefined) recovered.egress = egress;
  return recovered as unknown as PackEntity;
}

function readJsonLd(document: JsonLdProjection): ProjectionParts {
  let header: PackHeader | undefined;
  let manifest: PackManifest | undefined;
  const records: RdfStarRecord[] = [];
  const entities: Json[] = [];
  for (const node of document['@graph']) {
    const object = asObject(node, 'a JSON-LD @graph entry');
    switch (object[TERMS.nodeKind]) {
      case 'header':
        header = asObject(object[TERMS.header], 'the pack header') as unknown as PackHeader;
        manifest = asObject(object[TERMS.manifest], 'the pack manifest') as unknown as PackManifest;
        break;
      case 'claim':
        records.push(readJsonLdRecord(object));
        break;
      case 'entity':
        entities.push(node);
        break;
      default:
        throw new ProjectionError(
          `JSON-LD node kind ${String(object[TERMS.nodeKind])} is not one of header|claim|entity`,
          'unreadable-projection',
        );
    }
  }
  if (header === undefined || manifest === undefined) {
    throw new ProjectionError('the JSON-LD projection carries no pack header', 'unreadable-projection');
  }
  return { header, manifest, records, entities };
}

function readJsonLdRecord(node: Record<string, Json>): RdfStarRecord {
  const graphs = node['@graph'];
  const graph = Array.isArray(graphs) ? graphs[0] : undefined;
  const graphNode = asObject(graph, 'a JSON-LD claim named graph');
  const statement = asObject(graphNode[TERMS.statement], 'a JSON-LD statement');
  const annotations: Record<string, RdfAnnotation> = {};
  const provenance: ProvRecord[] = [];
  for (const [key, value] of Object.entries(statement)) {
    if (key === TERMS.subject || key === TERMS.predicate || key === TERMS.object) continue;
    if (key === TERMS.wasAttributedTo) {
      if (!Array.isArray(value)) {
        throw new ProjectionError('prov:wasAttributedTo is not a list', 'unreadable-projection');
      }
      for (const entry of value) provenance.push(readJsonLdProv(entry));
      continue;
    }
    annotations[key] = readJsonAnnotation(value, key);
  }
  const graphId = graphNode['@id'];
  if (typeof graphId !== 'string') {
    throw new ProjectionError('a JSON-LD claim graph carries no @id', 'unreadable-projection');
  }
  return {
    graph: { termType: 'NamedNode', value: graphId },
    statement: {
      subject: readJsonTerm(statement[TERMS.subject], 'rdf:subject'),
      predicate: readJsonTerm(statement[TERMS.predicate], 'rdf:predicate'),
      object: readJsonTerm(statement[TERMS.object], 'rdf:object'),
    },
    annotations,
    provenance,
  };
}

function readJsonLdProv(entry: Json): ProvRecord {
  const object = asObject(entry, 'a PROV record');
  const source = object['@id'];
  if (typeof source !== 'string') {
    throw new ProjectionError('a PROV record carries no @id', 'unreadable-projection');
  }
  const properties: Record<string, RdfTerm> = {};
  for (const [key, value] of Object.entries(asObject(object[TERMS.properties], 'PROV properties'))) {
    properties[key] = readJsonTerm(value, key);
  }
  const confidence = properties.confidence;
  return {
    source: { termType: 'NamedNode', value: source },
    confidence: confidence ?? literal('', XSD.decimal),
    properties,
  };
}

/* ── terms ───────────────────────────────────────────────────────────────────────────── */

function named(value: string): RdfTerm {
  return { termType: 'NamedNode', value: curieToIri(value) };
}

function literal(value: string, datatype?: string): RdfTerm {
  return { termType: 'Literal', value, ...(datatype === undefined ? {} : { datatype }) };
}

/** A scalar `prov` (or literal) value as a typed term, so its JS type survives the round trip. */
function scalarTerm(value: Json): RdfTerm {
  if (typeof value === 'string') return literal(value, XSD.string);
  if (typeof value === 'boolean') return literal(value ? 'true' : 'false', XSD.boolean);
  if (typeof value === 'number') {
    return literal(String(value), Number.isInteger(value) ? XSD.integer : XSD.decimal);
  }
  return jsonLiteral(value);
}

/** Structured content, carried verbatim rather than flattened to a string it cannot come back from. */
function jsonLiteral(value: Json): RdfTerm {
  return literal(JSON.stringify(value), TERMS.json);
}

function termToJson(term: RdfTerm): Json {
  if (term.termType === 'NamedNode') return term.value;
  switch (term.datatype) {
    case XSD.integer:
    case XSD.decimal:
      return Number(term.value);
    case XSD.boolean:
      return term.value === 'true';
    case TERMS.json:
      return JSON.parse(term.value) as Json;
    default:
      return term.value;
  }
}

/** A statement term back to the §3.2 argument it was projected from. */
function termToArgument(term: RdfTerm): Json {
  if (term.termType === 'NamedNode') return iriToCurie(term.value);
  switch (term.datatype) {
    case XSD.string:
      return { type: 'string', value: term.value };
    case XSD.integer:
      return { type: 'integer', value: Number(term.value) };
    case XSD.decimal:
      return { type: 'decimal', value: Number(term.value) };
    case XSD.boolean:
      return { type: 'boolean', value: term.value === 'true' };
    case XSD.dateTimeStamp:
      return { type: 'datetime', value: term.value };
    case undefined:
      throw new ProjectionError('a literal argument carries no datatype', 'unreadable-projection');
    default:
      return { type: 'typed', value: term.value, datatype: iriToCurie(term.datatype) };
  }
}

function isRdfTerm(annotation: RdfAnnotation): annotation is RdfTerm {
  return annotation.termType === 'NamedNode' || annotation.termType === 'Literal';
}

function annotationTerm(annotation: RdfAnnotation | undefined): RdfTerm | undefined {
  if (annotation === undefined || !isRdfTerm(annotation)) return undefined;
  return annotation;
}

function annotationValue(annotation: RdfAnnotation, term: string): string {
  const value = annotationTerm(annotation);
  if (value === undefined) {
    throw new ProjectionError(`annotation ${term} is an interval, not a term`, 'unreadable-projection');
  }
  return value.value;
}

function requireLiteral(
  annotations: Readonly<Record<string, RdfAnnotation>>,
  term: string,
): string {
  const annotation = annotations[term];
  if (annotation === undefined) {
    throw new ProjectionError(`the projection carries no ${term} annotation`, 'unreadable-projection');
  }
  return annotationValue(annotation, term);
}

function readJsonLiteral(annotation: RdfAnnotation, term: string): Json {
  return JSON.parse(annotationValue(annotation, term)) as Json;
}

/* ── OWL-Time ────────────────────────────────────────────────────────────────────────── */

/**
 * `valid_time` in §4.1's OWL-Time shape, or `null` when the value is not that shape.
 *
 * The recognised shape is identity.md §7.1's `{ start?, end? }` with string bounds, written in
 * that order. An open-ended interval omits the missing bound (§4.1's vocabulary table) — which
 * is also why an explicit `null` bound is *not* this shape: omitting it and reading it back
 * would silently turn `{"start":…,"end":null}` into `{"start":…}`.
 */
function timeInterval(value: Json): RdfInterval | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  const shape = keys.join(',');
  if (shape !== 'start' && shape !== 'end' && shape !== 'start,end') return null;
  if (keys.some((key) => typeof value[key] !== 'string')) return null;
  const start = value.start;
  const end = value.end;
  return {
    termType: 'ProperInterval',
    ...(typeof start === 'string' ? { hasBeginning: instant(start) } : {}),
    ...(typeof end === 'string' ? { hasEnd: instant(end) } : {}),
  };
}

function instant(value: string): RdfInstant {
  return { termType: 'Instant', inXSDDateTimeStamp: value };
}

function readInterval(annotation: RdfAnnotation): Json {
  if (isRdfTerm(annotation)) {
    throw new ProjectionError(`${TERMS.hasTime} is a term, not a time:ProperInterval`, 'unreadable-projection');
  }
  const recovered: Record<string, Json> = {};
  if (annotation.hasBeginning !== undefined) recovered.start = annotation.hasBeginning.inXSDDateTimeStamp;
  if (annotation.hasEnd !== undefined) recovered.end = annotation.hasEnd.inXSDDateTimeStamp;
  return recovered;
}

/* ── JSON-LD term spelling ───────────────────────────────────────────────────────────── */

function jsonTerm(term: RdfTerm): Json {
  if (term.termType === 'NamedNode') return { '@id': term.value };
  return { '@value': term.value, ...(term.datatype === undefined ? {} : { '@type': term.datatype }) };
}

function jsonAnnotation(annotation: RdfAnnotation): Json {
  if (isRdfTerm(annotation)) return jsonTerm(annotation);
  return {
    '@type': TERMS.properInterval,
    ...(annotation.hasBeginning === undefined
      ? {}
      : { [TERMS.hasBeginning]: jsonInstant(annotation.hasBeginning) }),
    ...(annotation.hasEnd === undefined ? {} : { [TERMS.hasEnd]: jsonInstant(annotation.hasEnd) }),
  };
}

function jsonInstant(value: RdfInstant): Json {
  return {
    '@type': TERMS.instant,
    [TERMS.inXSDDateTimeStamp]: { '@value': value.inXSDDateTimeStamp, '@type': XSD.dateTimeStamp },
  };
}

function readJsonTerm(value: Json | undefined, term: string): RdfTerm {
  const object = asObject(value, `the term at ${term}`);
  const id = object['@id'];
  if (typeof id === 'string') return { termType: 'NamedNode', value: id };
  const scalar = object['@value'];
  if (typeof scalar !== 'string') {
    throw new ProjectionError(`the term at ${term} is neither an @id nor an @value`, 'unreadable-projection');
  }
  const datatype = object['@type'];
  return { termType: 'Literal', value: scalar, ...(typeof datatype === 'string' ? { datatype } : {}) };
}

function readJsonAnnotation(value: Json | undefined, term: string): RdfAnnotation {
  const object = asObject(value, `the annotation at ${term}`);
  if (object['@type'] !== TERMS.properInterval) return readJsonTerm(value, term);
  const beginning = object[TERMS.hasBeginning];
  const end = object[TERMS.hasEnd];
  return {
    termType: 'ProperInterval',
    ...(beginning === undefined ? {} : { hasBeginning: readJsonInstant(beginning) }),
    ...(end === undefined ? {} : { hasEnd: readJsonInstant(end) }),
  };
}

function readJsonInstant(value: Json | undefined): RdfInstant {
  const object = asObject(value, 'a time:Instant');
  const stamp = readJsonTerm(object[TERMS.inXSDDateTimeStamp], TERMS.inXSDDateTimeStamp);
  return { termType: 'Instant', inXSDDateTimeStamp: stamp.value };
}

function asObject(value: Json | undefined, what: string): Record<string, Json> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ProjectionError(`${what} is not a JSON object`, 'unreadable-projection');
  }
  return value;
}

/* ── identifiers ─────────────────────────────────────────────────────────────────────── */

function curieToIri(value: string): string {
  if (value.startsWith('http://') || value.startsWith('https://')) return value;
  return `${ID_BASE}${value.split(':').join('/')}`;
}

/** The inverse of {@link curieToIri}: CURIE segments never contain `/`, so the split is exact. */
function iriToCurie(value: string): string {
  if (!value.startsWith(ID_BASE)) return value;
  return value.slice(ID_BASE.length).split('/').join(':');
}


