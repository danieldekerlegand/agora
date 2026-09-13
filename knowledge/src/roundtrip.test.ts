/**
 * The corpus, asserted **per encoding** — the three properties §4.1 named as unexercised.
 *
 * `projection.test.ts` proves the reader and rule 2 over one hand-built pack. This file is the
 * other half of the gate: the same obligations over packs the bridge actually builds, and every
 * assertion repeated once per encoding, because "proving it once is not enough" is the whole
 * finding koine's audit recorded. A `local-only` claim that round-trips into a shareable one in
 * *one* of three encodings is a containment breach in production.
 */
import type { Json } from '@agora/schemas';
import { validate } from '@agora/schemas/validator';
import { describe, expect, it } from 'vitest';

import { classifyLicense } from './license.ts';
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
import {
  canonicalClaim,
  ClaimError,
  type Claim,
} from './claim.ts';
import {
  ARG_TYPE_CLAIMS,
  censusOf,
  ENCODINGS,
  isGreen,
  projectedSubset,
  ROUNDTRIP_CORPUS,
  ROUNDTRIP_RELATIONS,
  roundTripEncoding,
  runRoundTrip,
  UNTYPED_EXTENSION,
  type Encoding,
} from './roundtrip.ts';

const EGRESS_CLASS = `${KGP_VOCABULARY.kgp}egressClass`;
const CLAIM_ID = `${KGP_VOCABULARY.kgp}claimId`;
const STATEMENT = `${AGORA_PROJECTION_NS}statement`;
const XSD_STRING = `${KGP_VOCABULARY.xsd}string`;

function packNamed(name: string): GroundingPack {
  const entry = ROUNDTRIP_CORPUS.find((candidate) => candidate.name === name);
  if (entry === undefined) throw new Error(`no corpus pack named ${name}`);
  return entry.pack;
}

function overTheWire<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function view(pack: GroundingPack, encoding: Encoding): ProjectionView {
  const projection = projectPack(pack);
  if (encoding === 'rdf-star') return overTheWire(projection.rdfStar);
  if (encoding === 'prov') return overTheWire(projection.prov);
  return overTheWire(projection.jsonLd);
}

function read(pack: GroundingPack, encoding: Encoding): GroundingPack {
  return readProjection(view(pack, encoding), { relations: ROUNDTRIP_RELATIONS }).pack;
}

/**
 * Rewrite the first claim's `kgp:egressClass` to `local-only`, in that encoding's own spelling.
 *
 * This is the tampered pack §7.2 names — "a producer bug or a tampered pack" — and the shape the
 * containment breach would take: the class travels in a projection "only so a consumer can
 * re-check it", so a reader that carries it back into a pack typed `exportable` has published
 * content that must never have left.
 */
function forgeLocalOnly(projection: ProjectionView, encoding: Encoding): ProjectionView {
  if (encoding === 'json-ld') {
    const document = projection as JsonLdProjection;
    const node = document['@graph'][1] as { '@graph': Record<string, Record<string, unknown>>[] };
    const statement = node['@graph'][0]![STATEMENT] as Record<string, unknown>;
    statement[EGRESS_CLASS] = { '@value': 'local-only', '@type': XSD_STRING };
    return projection;
  }
  const loose = projection as unknown as {
    records: { annotations: Record<string, { value: string }> }[];
  };
  loose.records[0]!.annotations[EGRESS_CLASS]!.value = 'local-only';
  return projection;
}

describe('the round-trip corpus', () => {
  it('is built by this bridge, not typed out — every pack validates as a koine grounding pack', () => {
    expect(ROUNDTRIP_CORPUS.map((entry) => entry.name)).toEqual([
      'binary-core',
      'convergence',
      'filters',
      'arity-3',
      'arg-types',
    ]);
    for (const entry of ROUNDTRIP_CORPUS) {
      expect(validate('grounding-pack', entry.pack), entry.name).toEqual([]);
    }
  });

  it('is green in all fifteen round trips', () => {
    const results = runRoundTrip();
    expect(results).toHaveLength(5);
    for (const pack of results) {
      expect(pack.encodings.map((entry) => entry.encoding)).toEqual([...ENCODINGS]);
      for (const entry of pack.encodings) {
        expect(isGreen(entry), `${pack.name}/${entry.encoding}: ${entry.error ?? ''}`).toBe(true);
      }
    }
  });
});

describe('§3.3 claim-id convergence, at pack construction', () => {
  const pack = packNamed('convergence');

  it('mints ONE id for the reconciled fact and merges, keeping BOTH prov records', () => {
    // Three claims went in: worldsim's, the analyzer's re-expressed extraction, and the same
    // extraction before reconciliation. Two records come out — §3.3's worked example, both halves.
    expect(pack.assertions).toHaveLength(2);
    const merged = pack.assertions.filter((record) => record.merged_provenance !== undefined);
    expect(merged).toHaveLength(1);
    const sources = [
      merged[0]?.provenance.source,
      ...(merged[0]?.merged_provenance ?? []).map((entry) => entry.source),
    ];
    expect([...sources].sort()).toEqual(['analyzer', 'worldsim']);
  });

  it('does NOT merge the same fact before reconciliation — different bytes, different id', () => {
    const ids = pack.assertions.map((record) => record.claim);
    expect(new Set(ids).size).toBe(2);
    const unreconciled = pack.assertions.find((record) => record.merged_provenance === undefined);
    expect(unreconciled?.hash_input).toContain('analyzer:local:ent:e-8842');
  });
});

describe.each(ENCODINGS)('§3.3 convergence survives the %s encoding', (encoding) => {
  const pack = packNamed('convergence');

  it('round-trips byte-identically, merge and all', () => {
    expect(JSON.stringify(read(pack, encoding))).toBe(JSON.stringify(pack));
  });

  it('brings BOTH prov records back — a merge that forgot one is a lossy round trip', () => {
    const recovered = read(pack, encoding);
    const merged = recovered.assertions.filter((record) => record.merged_provenance !== undefined);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.provenance.source).toBe(pack.assertions.find(
      (record) => record.merged_provenance !== undefined,
    )?.provenance.source);
    expect(merged[0]?.merged_provenance).toHaveLength(1);
    // "who told us this, and how sure were they" is still answerable for both (§7).
    const sources = [
      merged[0]?.provenance.source,
      ...(merged[0]?.merged_provenance ?? []).map((entry) => entry.source),
    ];
    expect([...sources].sort()).toEqual(['analyzer', 'worldsim']);
    expect(censusOf(recovered).provenance_records).toBe(3);
  });

  it('keeps the claim id the merge converged on', () => {
    const recovered = read(pack, encoding);
    expect(recovered.assertions.map((record) => record.claim)).toEqual(
      pack.assertions.map((record) => record.claim),
    );
  });
});

describe.each(ENCODINGS)('§7 filters survive the %s encoding', (encoding) => {
  const entry = ROUNDTRIP_CORPUS.find((candidate) => candidate.name === 'filters');
  const pack = entry?.pack as GroundingPack;

  it('refused the share-alike, the unlicensed and the local-only claim BEFORE any encoding', () => {
    // §7.2: "the filter is applied at pack construction, not left to the consumer" — and every
    // refusal is reported, never dropped.
    expect(entry?.rejected.map((rejection) => rejection.code).sort()).toEqual([
      'license-missing',
      'license-refused',
      'local-only',
    ]);
    expect(pack.assertions).toHaveLength(2);
  });

  it('carries no local-only record anywhere in the encoding — not even as a string', () => {
    expect(JSON.stringify(view(pack, encoding))).not.toContain('local-only');
    expect(censusOf(read(pack, encoding)).local_only).toBe(0);
  });

  it('brings the confidence axis back unchanged (§7\'s own ≥ 0.9 example)', () => {
    const recovered = read(pack, encoding);
    expect(censusOf(recovered).confidence_at_or_above_0_9).toBe(1);
    expect(recovered.assertions.map((record) => record.confidence)).toEqual(
      pack.assertions.map((record) => record.confidence),
    );
  });

  it('brings the license id AND its §7.1 class back, so an allowlist reads the same pack', () => {
    const recovered = read(pack, encoding);
    expect(censusOf(recovered).license_classes).toEqual(censusOf(pack).license_classes);
    expect(recovered.manifest.license_policy).toEqual(pack.manifest.license_policy);
    // The annotation a consumer filters on is the classifier's answer, not a second table's.
    const projection = projectPack(pack);
    for (const [index, record] of projection.rdfStar.records.entries()) {
      const annotation = record.annotations[`${KGP_VOCABULARY.kgp}licenseClass`];
      expect(annotation).toMatchObject({
        value: classifyLicense(pack.assertions[index]?.license ?? ''),
      });
    }
  });

  it('REFUSES a projection forged to read back as local-only — the containment breach', () => {
    const tampered = forgeLocalOnly(view(pack, encoding), encoding);
    try {
      readProjection(tampered, { relations: ROUNDTRIP_RELATIONS });
      expect.unreachable('a local-only record must not round-trip into a shareable one');
    } catch (error) {
      expect(error).toBeInstanceOf(ProjectionError);
      expect(error).toMatchObject({ name: 'ProjectionError', code: 'local-only' });
      expect((error as Error).message).toContain('§7.2');
    }
  });
});

describe.each(ENCODINGS)('valid_time travels through OWL-Time in the %s encoding', (encoding) => {
  const pack = packNamed('binary-core');

  it('emits time:hasTime → time:ProperInterval for every dated claim', () => {
    const result = roundTripEncoding(pack, encoding);
    // Two dated claims in this pack: one bounded interval, one open-ended.
    expect(result.census.valid_time_records).toBe(2);
    expect(result.owl_time_shape).toBe(true);
  });

  it('reads both interval shapes back as they were written', () => {
    const recovered = read(pack, encoding);
    expect(recovered.assertions.map((record) => record.valid_time)).toEqual(
      pack.assertions.map((record) => record.valid_time),
    );
    const dated = recovered.assertions.filter((record) => record.valid_time !== undefined);
    expect(dated.map((record) => record.valid_time)).toEqual(
      expect.arrayContaining([
        { start: '2026-01-01T00:00:00.000Z', end: '2026-06-01T00:00:00.000Z' },
        // An open-ended interval omits the bound rather than encoding a sentinel (§4.1).
        { start: '2026-01-01T00:00:00.000Z' },
      ]),
    );
  });

  it('spells the interval in this encoding\'s own vocabulary, not as an opaque string', () => {
    const encoded = view(pack, encoding);
    const term = `${KGP_VOCABULARY.time}hasTime`;
    // Located by claim id rather than by position: `buildPack` sorts records by their content
    // address, so "the dated one" is not an index anybody may assume.
    const dated = pack.assertions.filter((record) => record.valid_time !== undefined);
    expect(dated).toHaveLength(2);
    if (encoding === 'json-ld') {
      const document = encoded as JsonLdProjection;
      for (const record of dated) {
        const node = document['@graph'].find(
          (candidate) => (candidate as Record<string, Json>)['@id'] === record.claim,
        ) as { '@graph': Record<string, Record<string, unknown>>[] };
        const statement = node['@graph'][0]![STATEMENT] as Record<string, Record<string, unknown>>;
        expect(statement[term]?.['@type']).toBe(`${KGP_VOCABULARY.time}ProperInterval`);
      }
    } else {
      const rows = (encoded as RdfStarProjection).records;
      for (const record of dated) {
        const row = rows.find(
          (candidate) => candidate.annotations[CLAIM_ID]?.termType === 'Literal' &&
            (candidate.annotations[CLAIM_ID] as { value: string }).value === record.claim,
        );
        expect(row?.annotations[term]).toMatchObject({ termType: 'ProperInterval' });
      }
    }
  });
});

describe.each(ENCODINGS)('§4.1\'s arity>2 row in the %s encoding', (encoding) => {
  const pack = packNamed('arity-3');

  it('omits the claim WITH a report and carries the rest of the pack across', () => {
    const result = roundTripEncoding(pack, encoding);
    expect(result.omitted).toHaveLength(1);
    expect(result.omitted[0]?.code).toBe('unsupported-arity');
    expect(result.claims_projected).toBe(1);
    expect(result.byte_identical).toBe(true);
  });

  it('recovers exactly the projected subset — never the omitted claim', () => {
    const emitted = projectPack(pack);
    const recovered = read(pack, encoding);
    const expected = projectedSubset(pack, emitted.report.omitted);
    expect(JSON.stringify(recovered)).toBe(JSON.stringify(expected));
    expect(recovered.assertions.map((record) => record.relation)).not.toContain(
      'fixture:traded_with_via',
    );
  });
});

describe("§3.2 rule 1 — the registry types the position, and nothing else may", () => {
  const entry = ROUNDTRIP_CORPUS.find((candidate) => candidate.name === 'arg-types');
  const pack = entry?.pack as GroundingPack;

  it('refuses each of the four ways the rule can be broken, naming which one it was', () => {
    // One crossed; four were refused BEFORE any encoding, each with a reported code. INT-3 is
    // what happens when any one of them is quietly coerced instead.
    expect(pack.assertions).toHaveLength(1);
    expect(entry?.rejected.map((rejection) => rejection.code)).toEqual([
      'argument-type-mismatch', // an utterance emitted as a bare CURIE because it "looks like" one
      'argument-type-mismatch', // an entity operand wrapped in a literal envelope
      'argument-type-mismatch', // rule 5's `^^` form, closed off inside HASH_INPUT
      'untyped-position', // a relation the minting participant never typed
    ]);
  });

  it('says WHY in each refusal, so a producer can fix the emitter rather than guess', () => {
    const reasons = entry?.rejected.map((rejection) => rejection.reason) ?? [];
    expect(reasons[0]).toContain('the registry types this position `string`');
    expect(reasons[1]).toContain('the registry types this position `id`');
    expect(reasons[2]).toContain('cannot arise for a claim argument');
    expect(reasons[3]).toContain('no default and no fallback');
  });

  it('reads the branch off the registry, never off the value (the MUST NOT that closes INT-3)', () => {
    // The same utterance under the registry's own `id|string` typing is a rule 5 string — the
    // quotes are there because `cine:says` says so, not because the value contains a space.
    const spaceless: Claim = {
      world: 'worldsim:world:alderforest',
      relation: 'cine:says',
      args: ['worldsim:world:alderforest:ent:npc-renaud', { type: 'string', value: 'Hold' }],
      prov: { source: 'worldsim' },
    };
    const row = ROUNDTRIP_RELATIONS('cine:says')!;
    expect(canonicalClaim(spaceless, row)).toBe(
      'worldsim:world:alderforest|cine:says(worldsim:world:alderforest:ent:npc-renaud,"Hold")',
    );
  });

  it('refuses to mint over an untyped position rather than defaulting it either way', () => {
    // Not "it guessed `id` and was wrong" — it did not guess. `id` is not a default, `string` is
    // not a default, and the value's own syntax is not evidence (§3.2).
    const claim = ARG_TYPE_CLAIMS.at(-1)!;
    expect(() => canonicalClaim(claim, UNTYPED_EXTENSION)).toThrow(ClaimError);
    expect(() => canonicalClaim(claim, UNTYPED_EXTENSION)).toThrow(/not canonicalizable/);
  });

  it('still round-trips the one claim that was conformant, in every encoding', () => {
    for (const encoding of ENCODINGS) {
      const result = roundTripEncoding(pack, encoding);
      expect(isGreen(result), `${encoding}: ${result.error ?? ''}`).toBe(true);
      expect(result.claims_projected).toBe(1);
    }
  });
});
