import { describe, expect, it } from 'vitest';

import type { GroundingPack } from './pack.ts';
import {
  AGORA_PROJECTION_NS,
  KGP_VOCABULARY,
  projectPack,
  ProjectionError,
  readProjection,
  type JsonLdProjection,
  type ProjectionView,
  type RdfStarProjection,
} from './projection.ts';

/**
 * A pack whose every claim is inside §4.1's binary core, and which between them touches every
 * shape the mapping has to carry: identifier arguments, each of §3.2's literal types, a `typed`
 * literal, an OWL-Time `valid_time`, an embedding model, non-scalar `prov` fields, a link record
 * and an entity record.
 */
const pack: GroundingPack = {
  kgp_version: '0.5.2',
  pack_id: 'sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  producer: 'analyzer',
  worlds: ['worldsim:world:alderforest'],
  kind: 'snapshot',
  basis: null,
  dialect: 'grounding-only',
  entities: [{
    csid: 'cs:culture:Q11768',
    entityType: 'culture',
    fields: { name: 'Alder', population: 4200, tags: ['forest', 'riverine'] },
    provenance: { source: 'analyzer', confidence: 0.9 },
    license: 'CC-BY-4.0',
    egress: 'exportable',
  }],
  assertions: [
    {
      id: 'analyzer:claim:sha256-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      claim: 'sha256-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      world: 'worldsim:world:alderforest',
      relation: 'reg:commands',
      args: ['worldsim:world:alderforest:ent:renaud', 'worldsim:world:alderforest:ent:army'],
      hash_input:
        'worldsim:world:alderforest|reg:commands(worldsim:world:alderforest:ent:renaud,worldsim:world:alderforest:ent:army)',
      provenance: {
        source: 'analyzer',
        confidence: 0.55,
        activity: 'analyzer:agent:run-1a2b',
        extracted: true,
        window: { from: 12, to: 44 },
      },
      license: 'CC-BY-4.0',
      egress: 'exportable',
      confidence: 0.55,
      valid_time: { start: '2026-01-01T00:00:00.000Z', end: '2026-06-01T00:00:00.000Z' },
      embedding_model: 'analyzer:model:e5-large',
    },
    {
      id: 'analyzer:claim:sha256-cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      claim: 'sha256-cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      world: 'worldsim:world:alderforest',
      relation: 'reg:garrison_size',
      args: ['worldsim:world:alderforest:ent:army', { type: 'integer', value: 4200 }],
      hash_input: 'worldsim:world:alderforest|reg:garrison_size(worldsim:world:alderforest:ent:army,4200)',
      provenance: { source: 'herbarium', confidence: 1 },
      license: 'CC0-1.0',
      egress: 'exportable',
      valid_time: { start: '2026-01-01T00:00:00.000Z' },
    },
    {
      id: 'analyzer:claim:sha256-dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
      claim: 'sha256-dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
      world: 'worldsim:world:alderforest',
      relation: 'reg:named',
      args: [{ type: 'string', value: 'Renaud' }, { type: 'typed', value: '3', datatype: 'ex:rank' }],
      hash_input: 'worldsim:world:alderforest|reg:named("Renaud","3"^^ex:rank)',
      provenance: { source: 'analyzer', confidence: 0.75, note: null },
      license: 'CC-BY-SA-4.0',
      egress: 'exportable',
      confidence: 0.75,
    },
  ],
  links: [{
    id: 'analyzer:claim:sha256-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    claim: 'sha256-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    world: 'worldsim:world:alderforest',
    relation: 'same_as',
    args: ['worldsim:world:alderforest:ent:renaud', 'cs:person:Q4204'],
    hash_input: 'worldsim:world:alderforest|same_as(cs:person:Q4204,worldsim:world:alderforest:ent:renaud)',
    provenance: { source: 'resolver', confidence: 0.98 },
    license: 'CC0-1.0',
    egress: 'exportable',
  }],
  provenance: [{ id: 'analyzer:agent:run-1a2b', kind: 'activity' }],
  manifest: {
    counts: { entities: 1, assertions: 3, links: 1 },
    created: '2026-08-20T00:00:00Z',
    license_policy: { 'CC-BY-4.0': 1, 'CC0-1.0': 2, 'CC-BY-SA-4.0': 1 },
  },
};

/** The same pack plus one arity-3 claim — the §4.1 mapping table's "omitted with a report" row. */
const wide: GroundingPack = {
  ...pack,
  assertions: [
    ...pack.assertions,
    {
      id: 'analyzer:claim:sha256-ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      claim: 'sha256-ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      world: 'worldsim:world:alderforest',
      relation: 'reg:traded_with_via',
      args: ['worldsim:world:alderforest:ent:renaud', 'cs:person:Q4204', 'cs:place:Q88'],
      hash_input: 'worldsim:world:alderforest|reg:traded_with_via(a,b,c)',
      provenance: { source: 'analyzer', confidence: 0.4 },
      license: 'CC0-1.0',
      egress: 'exportable',
    },
  ],
};

/** Serialize and re-parse, so nothing in the round trip rides on object identity. */
function overTheWire<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const ENCODINGS: readonly { name: string; view: (pack: GroundingPack) => ProjectionView }[] = [
  { name: 'RDF-star', view: (source) => overTheWire(projectPack(source).rdfStar) },
  { name: 'PROV', view: (source) => overTheWire(projectPack(source).prov) },
  { name: 'JSON-LD', view: (source) => overTheWire(projectPack(source).jsonLd) },
];

describe('KGP §4.1 projection', () => {
  it('projects the canonical pack to RDF-star, PROV, and JSON-LD', () => {
    const projection = projectPack(pack);
    expect(projection.rdfStar.kind).toBe('rdf-star');
    expect(projection.prov.kind).toBe('prov');
    expect(projection.jsonLd['@context'].kgp).toBe(KGP_VOCABULARY.kgp);
    expect(projection.rdfStar.records).toHaveLength(4);
    expect(projection.prov.records[0]?.annotations[`${KGP_VOCABULARY.kgp}claimId`]).toMatchObject({
      value: pack.assertions[0]?.claim,
    });
    // one header node, four claims, one entity
    expect(projection.jsonLd['@graph']).toHaveLength(6);
    expect(projection.report.omitted).toEqual([]);
  });

  it('emits valid_time through the OWL-Time shape §4.1 names, not as an opaque string', () => {
    const record = projectPack(pack).rdfStar.records[0];
    expect(record?.annotations[`${KGP_VOCABULARY.time}hasTime`]).toEqual({
      termType: 'ProperInterval',
      hasBeginning: { termType: 'Instant', inXSDDateTimeStamp: '2026-01-01T00:00:00.000Z' },
      hasEnd: { termType: 'Instant', inXSDDateTimeStamp: '2026-06-01T00:00:00.000Z' },
    });
  });

  it('omits a relation outside the binary core WITH a report, never aborting the pack', () => {
    const projection = projectPack(wide);
    expect(projection.report.omitted).toEqual([{
      claim: 'sha256-ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      id: 'analyzer:claim:sha256-ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      code: 'unsupported-arity',
      reason: expect.stringContaining('arity 3') as unknown as string,
    }]);
    // The other four claims still crossed — one arity-3 record does not cost a consumer the rest.
    expect(projection.rdfStar.records).toHaveLength(4);
  });
});

describe.each(ENCODINGS)('reading a $name projection back (§4.1 rule 1)', ({ view }) => {
  it('recovers a pack that is BYTE-identical to the original', () => {
    const reading = readProjection(view(pack));
    expect(JSON.stringify(reading.pack)).toBe(JSON.stringify(pack));
    expect(reading.report.unrecognised).toEqual([]);
  });

  it('keeps assertions and links apart, and every literal at its own type', () => {
    const { pack: recovered } = readProjection(view(pack));
    expect(recovered.assertions).toHaveLength(3);
    expect(recovered.links).toHaveLength(1);
    expect(recovered.assertions[1]?.args[1]).toEqual({ type: 'integer', value: 4200 });
    expect(recovered.assertions[2]?.args[1]).toEqual({ type: 'typed', value: '3', datatype: 'ex:rank' });
    expect(recovered.assertions[0]?.provenance.window).toEqual({ from: 12, to: 44 });
    expect(recovered.assertions[0]?.provenance.extracted).toBe(true);
  });

  it('reads back only what was projected — the omitted claim is in the report, not the pack', () => {
    const projection = projectPack(wide);
    expect(projection.report.omitted).toHaveLength(1);
    const { pack: recovered } = readProjection(view(wide));
    expect(recovered.assertions).toHaveLength(3);
    expect(recovered.assertions.map((claim) => claim.claim)).not.toContain(
      'sha256-ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
    );
  });
});

describe('an annotation the reader does not recognise (§4.1, complete-or-reported)', () => {
  const STRANGER = 'https://example.invalid/ns#vibes';

  it('is reported rather than silently dropped, from RDF-star and PROV', () => {
    const projection = overTheWire(projectPack(pack).rdfStar) as unknown as {
      records: { annotations: Record<string, unknown> }[];
    };
    projection.records[0]!.annotations[STRANGER] = { termType: 'Literal', value: 'chartreuse' };
    const reading = readProjection(projection as unknown as RdfStarProjection);
    expect(reading.report.unrecognised).toEqual([{
      claim: pack.assertions[0]?.claim,
      term: STRANGER,
      value: { '@value': 'chartreuse' },
    }]);
    // Reported, and the pack still comes back whole.
    expect(reading.pack.assertions).toHaveLength(3);
  });

  it('is reported rather than silently dropped, from JSON-LD', () => {
    const document = overTheWire(projectPack(pack).jsonLd);
    const node = document['@graph'][1] as { '@graph': Record<string, Record<string, unknown>>[] };
    node['@graph'][0]![`${AGORA_PROJECTION_NS}statement`]![STRANGER] = { '@value': 'chartreuse' };
    const reading = readProjection(document as JsonLdProjection);
    expect(reading.report.unrecognised).toEqual([{
      claim: pack.assertions[0]?.claim,
      term: STRANGER,
      value: { '@value': 'chartreuse' },
    }]);
    expect(reading.pack.assertions).toHaveLength(3);
  });
});

describe('a projection the reader cannot read', () => {
  it('names the failure rather than returning half a pack', () => {
    const projection = overTheWire(projectPack(pack).rdfStar) as unknown as {
      records: { statement: { predicate: { value: string } } }[];
    };
    projection.records[0]!.statement.predicate.value = 'https://example.invalid/ns#commands';
    try {
      readProjection(projection as unknown as RdfStarProjection);
      expect.unreachable('a non-KGP predicate must not read back as a claim');
    } catch (error) {
      expect(error).toMatchObject({ name: 'ProjectionError', code: 'unreadable-projection' });
      expect(error).toBeInstanceOf(ProjectionError);
    }
  });
});
