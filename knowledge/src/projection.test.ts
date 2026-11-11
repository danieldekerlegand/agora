import { describe, expect, it } from 'vitest';

import type { ArgType, DialectTier, RelationRow } from '@agora/schemas';

import type { RelationLookup } from './admission.ts';
import { assertionId, hashClaimInput } from './claim.ts';
import type { GroundingPack, PackAssertion } from './pack.ts';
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
 * The published signatures the recovered ids are re-derived under (§3.2 rule 1). `same_as` is
 * symmetric on purpose: its operands are sorted before hashing, so it is the one row whose
 * absence a reader could not paper over by guessing.
 *
 * Every position is TYPED, because rule 1 (folded at KGP 0.6.0) makes the type half of what the
 * registry fixes: the token selects rule 3 or the rule 5 branch, so a row that types nothing is a
 * row no claim over it can be re-derived under at all — which is its own test, below.
 */
const ROWS: readonly RelationRow[] = [
  signature('reg:commands', ['commander', 'unit'], ['id', 'id']),
  signature('reg:garrison_size', ['unit', 'size'], ['id', 'integer']),
  signature('reg:named', ['subject', 'name'], ['string', 'string']),
  signature('same_as', ['left', 'right'], ['id', 'id'], { symmetric: true, domain: 'core' }),
  signature('reg:traded_with_via', ['from', 'to', 'via'], ['id', 'id', 'id']),
];

const relations: RelationLookup = (relation) => ROWS.find((row) => row.relation === relation);

function signature(
  relation: string,
  argRoles: readonly string[],
  argTypes: readonly ArgType[],
  extra: { symmetric?: boolean; domain?: string; tier?: DialectTier } = {},
): RelationRow {
  return {
    relation,
    arity: argRoles.length,
    argRoles,
    argTypes,
    symmetric: extra.symmetric ?? false,
    tier: extra.tier ?? 'grounding-only',
    domain: extra.domain ?? relation.split(':')[0] ?? 'core',
    description: `${relation} — fixture row`,
    source: 'fixture',
  };
}

/**
 * Every id in this fixture is **derived**, never typed out. The `hash_input` strings below are the
 * hand-written statement of §3.1's canonical bytes — written by hand precisely so the reader's own
 * `canonicalClaim` has something independent to be checked against — and the claim id is SHA-256
 * over them (§3.1), with the KINP assertion envelope around it (identity.md §7.1).
 */
function identify(record: Omit<PackAssertion, 'id' | 'claim'>): PackAssertion {
  const claim = hashClaimInput(record.hash_input);
  // Key order matters: the round trip is compared with `JSON.stringify`, and `pack.ts`'s
  // `recordFor` writes `id` and `claim` first.
  return { id: assertionId('analyzer', claim), claim, ...record };
}

/**
 * A pack whose every claim is inside §4.1's binary core, and which between them touches every
 * shape the mapping has to carry: identifier arguments, literal arguments under two different
 * rule 5 branches, an OWL-Time `valid_time`, an embedding model, non-scalar `prov` fields, a link
 * record and an entity record. A `^^` typed literal is deliberately NOT among them — see the
 * §3.2-rule-1 tests at the bottom of this file, which is where that form's story now lives.
 */
const pack: GroundingPack = {
  kgp_version: '0.6.0',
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
    identify({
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
    }),
    identify({
      world: 'worldsim:world:alderforest',
      relation: 'reg:garrison_size',
      args: ['worldsim:world:alderforest:ent:army', { type: 'integer', value: 4200 }],
      hash_input: 'worldsim:world:alderforest|reg:garrison_size(worldsim:world:alderforest:ent:army,4200)',
      provenance: { source: 'herbarium', confidence: 1 },
      license: 'CC0-1.0',
      egress: 'exportable',
      valid_time: { start: '2026-01-01T00:00:00.000Z' },
    }),
    identify({
      world: 'worldsim:world:alderforest',
      relation: 'reg:named',
      // Both positions are typed `string`, so both travel under rule 5's string branch. The
      // `^^` form is NOT here any more: rule 1 names the branch, so rule 5's typed-literal form
      // "cannot arise for a claim argument" (KGP 0.6.0). It survives only outside HASH_INPUT.
      args: [{ type: 'string', value: 'Renaud' }, { type: 'string', value: '3' }],
      hash_input: 'worldsim:world:alderforest|reg:named("Renaud","3")',
      provenance: { source: 'analyzer', confidence: 0.75, note: null },
      license: 'CC-BY-SA-4.0',
      egress: 'exportable',
      confidence: 0.75,
    }),
  ],
  links: [identify({
    world: 'worldsim:world:alderforest',
    relation: 'same_as',
    args: ['worldsim:world:alderforest:ent:renaud', 'cs:person:Q4204'],
    hash_input: 'worldsim:world:alderforest|same_as(cs:person:Q4204,worldsim:world:alderforest:ent:renaud)',
    provenance: { source: 'resolver', confidence: 0.98 },
    license: 'CC0-1.0',
    egress: 'exportable',
  })],
  provenance: [{ id: 'analyzer:agent:run-1a2b', kind: 'activity' }],
  manifest: {
    counts: { entities: 1, assertions: 3, links: 1 },
    created: '2026-08-20T00:00:00Z',
    license_policy: { 'CC-BY-4.0': 1, 'CC0-1.0': 2, 'CC-BY-SA-4.0': 1 },
  },
};

/** The arity-3 claim §4.1's mapping table sends to the report rather than to a bare triple. */
const ternary = identify({
  world: 'worldsim:world:alderforest',
  relation: 'reg:traded_with_via',
  args: ['worldsim:world:alderforest:ent:renaud', 'cs:person:Q4204', 'cs:place:Q88'],
  hash_input:
    'worldsim:world:alderforest|reg:traded_with_via(worldsim:world:alderforest:ent:renaud,cs:person:Q4204,cs:place:Q88)',
  provenance: { source: 'analyzer', confidence: 0.4 },
  license: 'CC0-1.0',
  egress: 'exportable',
});

/** The same pack plus that claim — the §4.1 mapping table's "omitted with a report" row. */
const wide: GroundingPack = {
  ...pack,
  assertions: [...pack.assertions, ternary],
};

/** Serialize and re-parse, so nothing in the round trip rides on object identity. */
function overTheWire<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** The shape an RDF-star / PROV view has once it is over the wire and open to a screwdriver. */
interface LooseRecords {
  records: {
    graph: { value: string };
    statement: { subject: { value: string }; object: { value: string } };
    annotations: Record<string, { value?: string }>;
  }[];
}

/** The mutable spelling of a JSON-LD claim node's statement. */
function jsonLdStatement(document: JsonLdProjection, index: number): Record<string, Record<string, unknown>> {
  const node = document['@graph'][index] as { '@graph': Record<string, Record<string, unknown>>[] };
  return node['@graph'][0]![`${AGORA_PROJECTION_NS}statement`]! as Record<
    string,
    Record<string, unknown>
  >;
}

const ID = 'https://id.koine.example/';

/**
 * The three encodings, each with **its own** one-field perturbation.
 *
 * The mutations are deliberately different fields — subject, named graph, object — because a check
 * that has only ever been shown one kind of tampering is only known to catch that kind. Each is a
 * legal-looking edit: still a well-formed IRI under the placeholder authority, so nothing but the
 * §3 re-derivation can tell it is wrong.
 */
const ENCODINGS: readonly {
  name: string;
  view: (pack: GroundingPack) => ProjectionView;
  mutation: string;
  mutate: (view: ProjectionView) => ProjectionView;
}[] = [
  {
    name: 'RDF-star',
    view: (source) => overTheWire(projectPack(source).rdfStar),
    mutation: 'the subject of the quoted triple',
    mutate: (view) => {
      const loose = view as unknown as LooseRecords;
      loose.records[0]!.statement.subject.value = `${ID}worldsim/world/alderforest/ent/gaultier`;
      return view;
    },
  },
  {
    name: 'PROV',
    view: (source) => overTheWire(projectPack(source).prov),
    mutation: 'the named graph the claim is asserted in',
    mutate: (view) => {
      const loose = view as unknown as LooseRecords;
      loose.records[0]!.graph.value = `${ID}worldsim/world/blackmere`;
      return view;
    },
  },
  {
    name: 'JSON-LD',
    view: (source) => overTheWire(projectPack(source).jsonLd),
    mutation: 'the object of the quoted triple',
    mutate: (view) => {
      const statement = jsonLdStatement(view as JsonLdProjection, 1);
      statement[`${AGORA_PROJECTION_NS}object`] = {
        '@id': `${ID}worldsim/world/alderforest/ent/navy`,
      };
      return view;
    },
  },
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
      claim: ternary.claim,
      id: ternary.id,
      code: 'unsupported-arity',
      reason: expect.stringContaining('arity 3') as unknown as string,
    }]);
    // The other four claims still crossed — one arity-3 record does not cost a consumer the rest.
    expect(projection.rdfStar.records).toHaveLength(4);
  });
});

describe.each(ENCODINGS)('reading a $name projection back (§4.1 rule 1)', ({ view }) => {
  it('recovers a pack that is BYTE-identical to the original', () => {
    const reading = readProjection(view(pack), { relations });
    expect(JSON.stringify(reading.pack)).toBe(JSON.stringify(pack));
    expect(reading.report.unrecognised).toEqual([]);
  });

  it('keeps assertions and links apart, and every literal at its own type', () => {
    const { pack: recovered } = readProjection(view(pack), { relations });
    expect(recovered.assertions).toHaveLength(3);
    expect(recovered.links).toHaveLength(1);
    expect(recovered.assertions[1]?.args[1]).toEqual({ type: 'integer', value: 4200 });
    expect(recovered.assertions[2]?.args[1]).toEqual({ type: 'string', value: '3' });
    expect(recovered.assertions[0]?.provenance.window).toEqual({ from: 12, to: 44 });
    expect(recovered.assertions[0]?.provenance.extracted).toBe(true);
  });

  it('reads back only what was projected — the omitted claim is in the report, not the pack', () => {
    const projection = projectPack(wide);
    expect(projection.report.omitted).toHaveLength(1);
    const { pack: recovered } = readProjection(view(wide), { relations });
    expect(recovered.assertions).toHaveLength(3);
    expect(recovered.assertions.map((claim) => claim.claim)).not.toContain(ternary.claim);
  });
});

/**
 * KGP 0.6.1 §7.1.1: `provenance.reproduction` mints no `kgp:` term, so §4.1's rule for an
 * annotation outside the vocabulary governs it — carried through the round trip or reported,
 * never silently dropped. It rides the `prov` record as structured content and comes back intact.
 */
const reproduced: GroundingPack = {
  ...pack,
  assertions: pack.assertions.map((record, index) =>
    index === 1
      ? {
          ...record,
          provenance: {
            ...record.provenance,
            reproduction: {
              underlyingWork: 'public-domain-by-age',
              reproductionRight: { jurisdiction: 'EU', status: 'none' },
              holderTerms: {
                class: 'attribution',
                url: 'https://example.org/terms',
                retrieved_at: '2026-10-31',
                text: 'Credit the holding library.',
              },
            },
          },
        }
      : record,
  ),
};

describe.each(ENCODINGS)('a $name projection carries provenance.reproduction (KGP 0.6.1 §7.1.1)', ({ view }) => {
  it('round-trips the three statuses byte-identically, reporting nothing', () => {
    const reading = readProjection(view(reproduced), { relations });
    expect(JSON.stringify(reading.pack)).toBe(JSON.stringify(reproduced));
    expect(reading.pack.assertions[1]?.provenance.reproduction).toEqual(
      reproduced.assertions[1]?.provenance.reproduction,
    );
    expect(reading.report.unrecognised).toEqual([]);
  });
});

describe('an annotation the reader does not recognise (§4.1, complete-or-reported)', () => {
  const STRANGER = 'https://example.invalid/ns#vibes';

  it('is reported rather than silently dropped, from RDF-star and PROV', () => {
    const projection = overTheWire(projectPack(pack).rdfStar) as unknown as {
      records: { annotations: Record<string, unknown> }[];
    };
    projection.records[0]!.annotations[STRANGER] = { termType: 'Literal', value: 'chartreuse' };
    const reading = readProjection(projection as unknown as RdfStarProjection, { relations });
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
    jsonLdStatement(document, 1)[STRANGER] = { '@value': 'chartreuse' };
    const reading = readProjection(document as JsonLdProjection, { relations });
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
      readProjection(projection as unknown as RdfStarProjection, { relations });
      expect.unreachable('a non-KGP predicate must not read back as a claim');
    } catch (error) {
      expect(error).toMatchObject({ name: 'ProjectionError', code: 'unreadable-projection' });
      expect(error).toBeInstanceOf(ProjectionError);
    }
  });
});

describe.each(ENCODINGS)('re-deriving a $name claim id (§4.1 rule 2)', ({ view, mutation, mutate }) => {
  it('re-derives every recovered id per §3 and agrees with the kgp:claimId annotation', () => {
    const { pack: recovered } = readProjection(view(pack), { relations });
    // The reader only returns at all because every one of these re-derived; assert the ids are
    // the content addresses of the recovered canonical rather than trusting that silence.
    for (const claim of [...recovered.assertions, ...recovered.links]) {
      expect(claim.claim).toBe(hashClaimInput(claim.hash_input));
    }
    expect(recovered.assertions).toHaveLength(3);
  });

  it(`REJECTS the round trip when ${mutation} is perturbed`, () => {
    const tampered = mutate(view(pack));
    try {
      readProjection(tampered, { relations });
      expect.unreachable(`perturbing ${mutation} must not read back as a conformant claim`);
    } catch (error) {
      expect(error).toBeInstanceOf(ProjectionError);
      expect(error).toMatchObject({ name: 'ProjectionError', code: 'claim-id-mismatch' });
      expect((error as Error).message).toContain('re-derives');
    }
  });
});

describe('what §4.1 rule 2 rejects, and what it takes to check at all', () => {
  it('rejects a rewritten kgp:claimId — the annotation is compared to a derivation, not to itself', () => {
    const projection = view0();
    projection.records[0]!.annotations[`${KGP_VOCABULARY.kgp}claimId`]!.value =
      pack.links[0]!.claim;
    expect(() => readProjection(projection as unknown as RdfStarProjection, { relations })).toThrow(
      ProjectionError,
    );
  });

  it('rejects a rewritten hash_input, which no id-only check would notice', () => {
    const projection = view0();
    // The id and the graph still agree with each other; only the carried §3.1 bytes were edited,
    // so a reader that re-hashed `hash_input` instead of re-deriving would pass this happily.
    projection.records[0]!.annotations[`${AGORA_PROJECTION_NS}hashInput`]!.value =
      'worldsim:world:alderforest|reg:commands(a,b)';
    try {
      readProjection(projection as unknown as RdfStarProjection, { relations });
      expect.unreachable('a HASH_INPUT that disagrees with the recovered canonical is a defect');
    } catch (error) {
      expect(error).toMatchObject({ code: 'claim-id-mismatch' });
      expect((error as Error).message).toContain('the exact');
    }
  });

  it('sorts a symmetric relation the registry\'s way — which is why the registry is required', () => {
    // `same_as` is symmetric, so its operands are sorted before hashing (§3.2 rule 2). Read the
    // same projection under a registry that calls it asymmetric and the id no longer re-derives:
    // the signature really is doing work here, not decorating the call.
    const asymmetric: RelationLookup = (relation) =>
      relation === 'same_as' ? signature('same_as', ['left', 'right'], ['id', 'id']) : relations(relation);
    expect(readProjection(ENCODINGS[0]!.view(pack), { relations }).pack.links).toHaveLength(1);
    expect(() => readProjection(ENCODINGS[0]!.view(pack), { relations: asymmetric })).toThrow(
      /re-derives/,
    );
  });

  it('refuses a relation the registry does not publish rather than skipping the check', () => {
    const empty: RelationLookup = () => undefined;
    try {
      readProjection(ENCODINGS[0]!.view(pack), { relations: empty });
      expect.unreachable('an id nobody can re-derive is not an id to carry');
    } catch (error) {
      expect(error).toMatchObject({ name: 'ProjectionError', code: 'unknown-relation' });
    }
  });
});

/** The RDF-star view of the fixture, over the wire and open to a screwdriver. */
function view0(): LooseRecords {
  return overTheWire(projectPack(pack).rdfStar) as unknown as LooseRecords;
}
