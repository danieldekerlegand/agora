import { describe, expect, it } from 'vitest';

import {
  assertPackEgress,
  DEFAULT_DIALECT,
  DEFAULT_EGRESS,
  DIALECT_TIERS,
  dialectAdmits,
  EGRESS_CLASSES,
  EgressError,
  egressOf,
  filterForEgress,
  filterPackForEgress,
  inspectPackEgress,
  isDialectTier,
  isEgressClass,
  isTrustTier,
  PACK_ID_KEYS,
  packRecordId,
  TRUST_TIERS,
  type CsidBearing,
  type EgressBearing,
  type PackLike,
  type PackRecordShapes,
  type PackSection,
  type RelationEgress,
} from './axes.ts';

/**
 * A record as it arrives off the wire. The types forbid *writing* an entity record that carries
 * a producer-local `id` — that is the guard {@link CsidBearing} exists for — but a peer can
 * still send one, so the cases that pin what happens when it does build their input the way the
 * boundary really receives it: unshaped, then narrowed.
 */
function wireRecord(record: Readonly<Record<string, unknown>>): EgressBearing {
  return record as EgressBearing;
}

/**
 * The analyzer egress markings as `koine/registry/predicate-mapping.json` 0.3.0 carries them
 * (mirrored, not read: koine is not reachable from a build of agora). Note `cine:shows` is
 * itself an ordinary exportable relation in `relations/cinematography.tsv` — what is
 * `local-only` is Analyzer's *own* `shows(asset, X)` predicate about the user's files, which is
 * why egress is declared per bridge mapping rather than on the shared vocabulary.
 */
const ARGOS_EGRESS: RelationEgress = (relation) =>
  relation === 'cine:shows' ? 'local-only' : relation === 'derived_from' ? 'exportable' : undefined;

describe('the three axes stay distinct', () => {
  it('does not treat local-only as a fourth dialect tier (KGP §5)', () => {
    expect(isDialectTier('local-only')).toBe(false);
    expect(isEgressClass('local-only')).toBe(true);
    expect(DIALECT_TIERS).toStrictEqual(['grounding-only', 'horn-safe', 'full-prolog']);
  });

  it('keeps dialect, egress and trust values disjoint — a mix-up cannot type-check', () => {
    const all = [...DIALECT_TIERS, ...EGRESS_CLASSES, ...TRUST_TIERS];
    expect(new Set(all).size).toBe(all.length);
    // `personal` trust correlates with `local-only` egress; it does not *mean* it.
    expect(isTrustTier('personal')).toBe(true);
    expect(isEgressClass('personal')).toBe(false);
    expect(isTrustTier('local-only')).toBe(false);
  });

  it('nests the dialect tiers, lowest first, and defaults to the common denominator', () => {
    expect(DEFAULT_DIALECT).toBe('grounding-only');
    expect(dialectAdmits('horn-safe', 'grounding-only')).toBe(true);
    expect(dialectAdmits('horn-safe', 'horn-safe')).toBe(true);
    expect(dialectAdmits('horn-safe', 'full-prolog')).toBe(false);
    expect(dialectAdmits('full-prolog', 'horn-safe')).toBe(true);
  });
});

describe('egressOf', () => {
  it('defaults to exportable, so only a marking withholds anything', () => {
    expect(DEFAULT_EGRESS).toBe('exportable');
    expect(egressOf({ id: 'a' })).toBe('exportable');
    expect(egressOf({ id: 'a', relation: 'derived_from' }, ARGOS_EGRESS)).toBe('exportable');
  });

  it('reads the registry when the record itself is unmarked', () => {
    expect(egressOf({ id: 'a', relation: 'cine:shows' }, ARGOS_EGRESS)).toBe('local-only');
    // No lookup supplied ⇒ nothing marks it ⇒ the default.
    expect(egressOf({ id: 'a', relation: 'cine:shows' })).toBe('exportable');
  });

  it("lets a record's own marking win over its relation's", () => {
    expect(egressOf({ id: 'a', relation: 'derived_from', egress: 'local-only' }, ARGOS_EGRESS)).toBe(
      'local-only',
    );
  });

  it('fails closed on a marking this build does not understand', () => {
    // Leaking is unrecoverable, withholding is not — an unreadable class is not a licence.
    expect(egressOf({ id: 'a', egress: 'partner-only' })).toBe('local-only');
  });
});

/** A snapshot as Analyzer would assemble it before export: two facts about the user's files. */
function draftPack(): PackLike {
  return {
    kgp_version: '0.4.0',
    producer: 'analyzer',
    dialect: 'grounding-only',
    entities: [{ csid: 'analyzer:ent:asset-1' }],
    assertions: [
      { id: 'sha256-1', relation: 'derived_from' },
      { id: 'sha256-2', relation: 'cine:shows' },
      { id: 'sha256-3', relation: 'media:mentions', egress: 'local-only' },
    ],
  };
}

describe('egress enforcement — producer side (KGP §7.2)', () => {
  it('withholds local-only records at pack construction, and says what it withheld', () => {
    const { emitted, withheld } = filterForEgress(
      draftPack().assertions ?? [],
      ARGOS_EGRESS,
    );
    expect(emitted.map((r) => r.id)).toStrictEqual(['sha256-1']);
    expect(withheld.map((w) => w.record.id)).toStrictEqual(['sha256-2', 'sha256-3']);
    expect(withheld.every((w) => w.egress === 'local-only')).toBe(true);
  });

  it('filters the whole pack and leaves everything else untouched', () => {
    const { pack, withheld } = filterPackForEgress(draftPack(), ARGOS_EGRESS);
    expect(pack.producer).toBe('analyzer');
    expect(pack.entities).toHaveLength(1);
    expect(pack.assertions?.map((r) => r.id)).toStrictEqual(['sha256-1']);
    expect(withheld).toHaveLength(2);
  });

  it('names and places every withheld record, the way the violation report does', () => {
    // The producer's report of what it held back is the mirror of the consumer's report of what
    // leaked (agora:83), and it has the same job: an operator who cannot find the record cannot
    // act on it. Section and index place it; `idKey`+`id` resolve it in a re-ordered pack.
    const source = draftPack();
    const { withheld } = filterPackForEgress(source, ARGOS_EGRESS);
    expect(withheld.map((w) => [w.section, w.index, w.idKey, w.id])).toStrictEqual([
      ['assertions', 1, 'id', 'sha256-2'],
      ['assertions', 2, 'id', 'sha256-3'],
    ]);
    for (const entry of withheld) {
      // `index` points into the pack as it arrived, not into what survived the filter.
      expect((source[entry.section] as readonly EgressBearing[])[entry.index]).toBe(entry.record);
    }
  });

  it('names a withheld entity by its csid, not by an id it does not have', () => {
    const { withheld } = filterPackForEgress({
      entities: [{ csid: 'analyzer:ent:asset-1', egress: 'local-only' }],
      assertions: [{ id: 'sha256-1', egress: 'local-only' }],
    });
    expect(withheld.map((w) => [w.section, w.idKey, w.id])).toStrictEqual([
      ['entities', 'csid', 'analyzer:ent:asset-1'],
      ['assertions', 'id', 'sha256-1'],
    ]);
  });

  it('produces a pack the consumer accepts — the two sides of §7.2 meet', () => {
    const { pack } = filterPackForEgress(draftPack(), ARGOS_EGRESS);
    expect(inspectPackEgress(pack, ARGOS_EGRESS).ok).toBe(true);
    expect(() => {
      assertPackEgress(pack, ARGOS_EGRESS);
    }).not.toThrow();
  });
});

describe('egress enforcement — consumer side (KGP §7.2)', () => {
  it('rejects an unfiltered pack rather than silently dropping the records', () => {
    const report = inspectPackEgress(draftPack(), ARGOS_EGRESS);
    expect(report.ok).toBe(false);
    expect(report.violations).toStrictEqual([
      {
        section: 'assertions',
        index: 1,
        id: 'sha256-2',
        idKey: 'id',
        relation: 'cine:shows',
        egress: 'local-only',
      },
      {
        section: 'assertions',
        index: 2,
        id: 'sha256-3',
        idKey: 'id',
        relation: 'media:mentions',
        egress: 'local-only',
      },
    ]);
  });

  it('throws with the full report attached — the violation must be actionable', () => {
    try {
      assertPackEgress(draftPack(), ARGOS_EGRESS);
      expect.unreachable('a pack carrying local-only content must be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(EgressError);
      const egressError = error as EgressError;
      expect(egressError.violations).toHaveLength(2);
      expect(egressError.message).toContain('sha256-2');
      expect(egressError.message).toContain('§7.2');
    }
  });

  it('catches a record marked local-only in any section, however it was marked', () => {
    const tampered: PackLike = {
      entities: [{ csid: 'analyzer:ent:asset-1', egress: 'local-only' }],
      links: [{ id: 'sha256-9', relation: 'same_as' }],
      provenance: [{ id: 'run:7', egress: 'exportable' }],
    };
    const report = inspectPackEgress(tampered);
    expect(report.violations.map((v) => v.section)).toStrictEqual(['entities']);
  });

  it('accepts a pack with no record sections at all', () => {
    expect(inspectPackEgress({ producer: 'pinakes' }).ok).toBe(true);
  });
});

/**
 * A tampered pack with one `local-only` record in every §2 section, each carrying the key its
 * own section identifies records with (`grounding-pack.schema.json`): `csid` on the entity,
 * the content-addressed claim `id` on the assertion and the link.
 */
function leakingPack(): PackLike {
  return {
    entities: [
      { csid: 'refkb:ent:napoleon-i' },
      { csid: 'analyzer:ent:asset-1', egress: 'local-only' },
    ],
    assertions: [{ id: 'analyzer:claim:sha256-2', relation: 'cine:shows' }],
    links: [{ id: 'analyzer:claim:sha256-9', relation: 'same_as', egress: 'local-only' }],
    provenance: [{ id: 'analyzer:run:7', egress: 'local-only' }],
  };
}

describe('the §7.2 report identifies the record it is reporting', () => {
  it('names a violating entity record by its csid — the key KGP §2 keys entities with', () => {
    const report = inspectPackEgress({
      entities: [{ csid: 'analyzer:ent:asset-1', egress: 'local-only' }],
    });
    expect(report.violations).toStrictEqual([
      {
        section: 'entities',
        index: 0,
        id: 'analyzer:ent:asset-1',
        idKey: 'csid',
        egress: 'local-only',
      },
    ]);
  });

  it('reads the right key per record kind rather than one key for the whole pack', () => {
    const report = inspectPackEgress(leakingPack(), ARGOS_EGRESS);
    expect(
      report.violations.map((v) => [v.section, v.idKey, v.id]),
    ).toStrictEqual([
      ['entities', 'csid', 'analyzer:ent:asset-1'],
      ['assertions', 'id', 'analyzer:claim:sha256-2'],
      ['links', 'id', 'analyzer:claim:sha256-9'],
      ['provenance', 'id', 'analyzer:run:7'],
    ]);
    expect(PACK_ID_KEYS).toStrictEqual({
      entities: 'csid',
      assertions: 'id',
      links: 'id',
      provenance: 'id',
    });
  });

  it('reports an id that finds the record again in the pack it came from', () => {
    const pack = leakingPack();
    const report = inspectPackEgress(pack, ARGOS_EGRESS);
    expect(report.violations).toHaveLength(4);
    for (const violation of report.violations) {
      const { idKey } = violation;
      if (idKey === undefined) throw new Error(`${violation.section} reported no id key`);
      // Indexed by the reported key, off the untyped view an operator's remediation script
      // has: all it holds is the report, and `section[key === id]` is the lookup it can run.
      const records = pack[violation.section] as readonly Readonly<Record<string, unknown>>[];
      const found = records.filter((record) => record[idKey] === violation.id);
      // Exactly one, and the same record the index points at: the id resolves on its own, so a
      // remediation script survives a re-ordered pack.
      expect(found).toHaveLength(1);
      expect(found[0]).toBe(records[violation.index]);
    }
  });

  it('puts the key and the value in the thrown message, so the report is greppable', () => {
    try {
      assertPackEgress({ entities: [{ csid: 'analyzer:ent:asset-1', egress: 'local-only' }] });
      expect.unreachable('a pack carrying local-only content must be rejected');
    } catch (error) {
      expect((error as EgressError).message).toContain('entities[0] csid=analyzer:ent:asset-1');
    }
  });

  it('does not fall back to an entity record’s producer-local id', () => {
    // koine rules it out by name: an entity is keyed by a csid, "never a producer-local ad-hoc
    // id". Reporting one would hand an operator a key that does not resolve in a conformant
    // store — section + index still locate it, and the missing csid says the pack is malformed.
    const report = inspectPackEgress({
      entities: [wireRecord({ id: 'analyzer:ent:asset-1', egress: 'local-only' })],
    });
    expect(report.violations).toStrictEqual([
      { section: 'entities', index: 0, egress: 'local-only' },
    ]);
  });

  it('reads a record id by its section, for any section', () => {
    expect(packRecordId('entities', wireRecord({ csid: 'refkb:ent:x', id: 'nope' }))).toBe(
      'refkb:ent:x',
    );
    expect(packRecordId('assertions', { id: 'refkb:claim:sha256-1' })).toBe('refkb:claim:sha256-1');
    expect(packRecordId('links', { csid: 'refkb:ent:x' })).toBeUndefined();
    expect(packRecordId('provenance', { id: '' })).toBeUndefined();
  });
});

/**
 * The agora:83 sweep's guard. Every case here is a **type** assertion: `@ts-expect-error` fails
 * the `tsc` gate if the line it marks starts compiling, so this block goes red the day the
 * confusion becomes writable again. The runtime `expect`s exist only so vitest reports the case;
 * the check that matters happened before the test ran.
 */
describe('reading the wrong identifier key off a pack record does not compile', () => {
  const pack: PackLike = {
    entities: [{ csid: 'refkb:ent:napoleon-i' }],
    assertions: [{ id: 'refkb:claim:sha256-1' }],
  };

  it('refuses `id` on an entity record — the defect, now a compile error', () => {
    // @ts-expect-error koine keys an entity by `csid`, "never a producer-local ad-hoc id", so
    // `CsidBearing` has no `id` field for this to read.
    const wrong = pack.entities?.[0]?.id;
    expect(wrong).toBeUndefined();
    expect(packRecordId('entities', pack.entities?.[0] ?? {})).toBe('refkb:ent:napoleon-i');
  });

  it('refuses `csid` on an assertion record — the same guard, the other way', () => {
    // @ts-expect-error assertions are keyed by the content-addressed claim id (§3); `IdBearing`
    // has no `csid`, so the confusion cannot be made in this direction either.
    const wrong = pack.assertions?.[0]?.csid;
    expect(wrong).toBeUndefined();
    expect(packRecordId('assertions', pack.assertions?.[0] ?? {})).toBe('refkb:claim:sha256-1');
  });

  it('refuses an entity literal that carries a producer-local id', () => {
    // @ts-expect-error writing the shape koine rules out by name is refused at the literal.
    const entity: CsidBearing = { csid: 'refkb:ent:x', id: 'refkb:local:7' };
    expect(entity.csid).toBe('refkb:ent:x');
  });

  it('refuses a section keyed by the wrong identifier in PACK_ID_KEYS', () => {
    // The table is `satisfies { [S in PackSection]: keyof PackRecordShapes[S] }`, so this is the
    // line that would have to compile for the sections and their keys to drift apart again.
    const wrong: { [S in PackSection]: keyof PackRecordShapes[S] } = {
      ...PACK_ID_KEYS,
      // @ts-expect-error 'id' is not a key of `CsidBearing`.
      entities: 'id',
    };
    expect(wrong.entities).toBe('id');
  });
});
