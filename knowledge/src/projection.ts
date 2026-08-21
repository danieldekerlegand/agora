/** KGP §4.1's RDF-star / PROV / JSON-LD egress projection.
 *
 * The pack remains authoritative.  This module deliberately has one mapping core and three
 * views of it: RDF-star is the statement model, PROV is the provenance vocabulary, and JSON-LD
 * is the JSON wire spelling.  A projection never invents a relation signature or a claim id.
 */
import type { Json } from '@agora/schemas';

import type { GroundingPack, PackAssertion, PackEntity } from './pack.ts';

export const KGP_VOCABULARY = {
  kgp: 'https://koine.ecosystem/ns/kgp#',
  prov: 'http://www.w3.org/ns/prov#',
  time: 'http://www.w3.org/2006/time#',
  dcterms: 'http://purl.org/dc/terms/',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
} as const;

export class ProjectionError extends Error {
  readonly code: 'unsupported-arity' | 'unsupported-argument' | 'unsupported-field';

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

export interface RdfStarStatement {
  readonly subject: RdfTerm;
  readonly predicate: RdfTerm;
  readonly object: RdfTerm;
}

export interface RdfStarRecord {
  readonly graph: RdfTerm;
  readonly statement: RdfStarStatement;
  readonly annotations: Readonly<Record<string, RdfTerm>>;
  readonly provenance: readonly ProvRecord[];
}

export interface ProvRecord {
  readonly source: RdfTerm;
  readonly confidence: RdfTerm;
  readonly properties: Readonly<Record<string, RdfTerm>>;
}

export interface RdfStarProjection {
  readonly kind: 'rdf-star';
  readonly records: readonly RdfStarRecord[];
  readonly entities: readonly Json[];
  readonly manifest: GroundingPack['manifest'];
}

export interface ProvProjection {
  readonly kind: 'prov';
  readonly records: readonly RdfStarRecord[];
  readonly entities: readonly Json[];
  readonly manifest: GroundingPack['manifest'];
}

export interface JsonLdProjection {
  readonly '@context': Readonly<Record<string, string>>;
  readonly '@graph': readonly Json[];
}

export interface PackProjection {
  readonly rdfStar: RdfStarProjection;
  readonly prov: ProvProjection;
  readonly jsonLd: JsonLdProjection;
}

/** Project every claim in a canonical pack. No record is silently omitted. */
export function projectPack(pack: GroundingPack): PackProjection {
  const claims = [...pack.assertions, ...pack.links];
  const records = claims.map((claim) => mapClaim(pack, claim));
  const entities = pack.entities.map(mapEntity);
  const base = { records, entities, manifest: pack.manifest };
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
      },
      '@graph': records.map(jsonLdRecord).concat(entities),
    },
  };
}

function mapClaim(pack: GroundingPack, claim: PackAssertion): RdfStarRecord {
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
  const annotations: Record<string, RdfTerm> = {
    [`${KGP_VOCABULARY.kgp}claimId`]: literal(claim.claim, `${KGP_VOCABULARY.xsd}string`),
    [`${KGP_VOCABULARY.kgp}licenseClass`]: literal(licenseClass(claim.license)),
    [`${KGP_VOCABULARY.kgp}egressClass`]: literal(claim.egress),
    [`${KGP_VOCABULARY.kgp}dialect`]: literal(pack.dialect),
    [`${KGP_VOCABULARY.dcterms}license`]: literal(claim.license),
  };
  if (claim.confidence !== undefined) {
    annotations[`${KGP_VOCABULARY.kgp}confidence`] = literal(String(claim.confidence), `${KGP_VOCABULARY.xsd}decimal`);
  }
  if (claim.embedding_model !== undefined) {
    annotations[`${KGP_VOCABULARY.kgp}embeddingModel`] = named(claim.embedding_model);
  }
  return {
    graph: named(claim.world),
    statement: {
      subject,
      predicate: named(`${KGP_VOCABULARY.kgp}relation/${claim.relation}`),
      object,
    },
    annotations,
    provenance: [provRecord(claim)],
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
  const datatypes: Record<string, string> = {
    string: `${KGP_VOCABULARY.xsd}string`,
    integer: `${KGP_VOCABULARY.xsd}integer`,
    decimal: `${KGP_VOCABULARY.xsd}decimal`,
    boolean: `${KGP_VOCABULARY.xsd}boolean`,
    datetime: `${KGP_VOCABULARY.xsd}dateTimeStamp`,
  };
  if (typeof type !== 'string' || datatypes[type] === undefined) {
    throw new ProjectionError(`literal type ${String(type)} is not covered by KGP §4.1`, 'unsupported-argument');
  }
  return literal(String(value), datatypes[type]);
}

function provRecord(claim: PackAssertion): ProvRecord {
  const properties: Record<string, RdfTerm> = {};
  for (const [key, value] of Object.entries(claim.provenance)) {
    if (value === undefined) continue;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      throw new ProjectionError(`provenance field ${key} is not scalar`, 'unsupported-field');
    }
    properties[key] = literal(String(value));
  }
  return {
    source: named(claim.provenance.source),
    confidence: literal(String(claim.provenance.confidence), `${KGP_VOCABULARY.xsd}decimal`),
    properties,
  };
}

function mapEntity(entity: PackEntity): Json {
  return {
    '@id': entity.csid,
    '@type': entity.entityType,
    'kgp:fields': entity.fields,
    'kgp:license': entity.license,
    'kgp:egress': entity.egress ?? 'exportable',
  } as Json;
}

function jsonLdRecord(record: RdfStarRecord): Json {
  return {
    '@id': record.annotations[`${KGP_VOCABULARY.kgp}claimId`]?.value,
    '@graph': [{
      '@id': record.graph.value,
      'kgp:statement': {
        'rdf:subject': record.statement.subject.value,
        'rdf:predicate': record.statement.predicate.value,
        'rdf:object': record.statement.object.value,
        ...Object.fromEntries(Object.entries(record.annotations).map(([key, value]) => [key, value.value])),
        'prov:wasAttributedTo': record.provenance.map((entry) => entry.source.value),
      },
    }],
  } as Json;
}

function named(value: string): RdfTerm {
  return { termType: 'NamedNode', value: curieToIri(value) };
}

function literal(value: string, datatype?: string): RdfTerm {
  return { termType: 'Literal', value, ...(datatype === undefined ? {} : { datatype }) };
}

function curieToIri(value: string): string {
  if (value.startsWith('http://') || value.startsWith('https://')) return value;
  return `https://id.koine.example/${value.split(':').join('/')}`;
}

function licenseClass(license: string): string {
  if (license === '') return 'unknown';
  if (license.startsWith('CC-BY')) return 'attribution';
  if (license.startsWith('CC0') || license === 'MIT' || license === 'Apache-2.0') return 'permissive';
  return 'restricted';
}
