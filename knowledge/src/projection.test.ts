import { describe, expect, it } from 'vitest';

import type { GroundingPack } from './pack.ts';
import { KGP_VOCABULARY, projectPack, ProjectionError } from './projection.ts';

const pack: GroundingPack = {
  kgp_version: '0.5.2',
  pack_id: 'sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  producer: 'analyzer',
  worlds: ['worldsim:world:alderforest'],
  kind: 'snapshot',
  basis: null,
  dialect: 'grounding-only',
  entities: [],
  assertions: [{
    id: 'analyzer:claim:sha256-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    claim: 'sha256-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    world: 'worldsim:world:alderforest',
    relation: 'reg:commands',
    args: ['worldsim:world:alderforest:ent:renaud', 'worldsim:world:alderforest:ent:army'],
    hash_input: 'worldsim:world:alderforest|reg:commands(worldsim:world:alderforest:ent:army,worldsim:world:alderforest:ent:renaud)',
    provenance: { source: 'analyzer', confidence: 0.55 },
    license: 'CC-BY-4.0',
    egress: 'exportable',
    confidence: 0.55,
  }],
  links: [],
  provenance: [],
  manifest: { counts: { entities: 0, assertions: 1, links: 0 }, created: '2026-08-20T00:00:00Z', license_policy: { 'CC-BY-4.0': 1 } },
};

describe('KGP §4.1 projection', () => {
  it('projects one canonical binary claim to RDF-star, PROV, and JSON-LD', () => {
    const projection = projectPack(pack);
    expect(projection.rdfStar.kind).toBe('rdf-star');
    expect(projection.prov.kind).toBe('prov');
    expect(projection.jsonLd['@context'].kgp).toBe(KGP_VOCABULARY.kgp);
    expect(projection.rdfStar.records).toHaveLength(1);
    expect(projection.prov.records[0]?.annotations[`${KGP_VOCABULARY.kgp}claimId`]?.value).toBe(pack.assertions[0]?.claim);
    expect(projection.jsonLd['@graph']).toHaveLength(1);
  });

  it('rejects a relation outside the binary mapping with a named error', () => {
    const unsupported = {
      ...pack,
      assertions: [{ ...pack.assertions[0]!, args: ['a', 'b', 'c'] }],
    };
    expect(() => projectPack(unsupported)).toThrow(ProjectionError);
    try {
      projectPack(unsupported);
    } catch (error) {
      expect(error).toMatchObject({ name: 'ProjectionError', code: 'unsupported-arity' });
    }
  });
});
