import type { Json } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import {
  correlationOf,
  durationMs,
  idsInExchange,
  readExchangeRecord,
  summariseExchange,
} from './exchange.ts';

/** KCS §9(b)'s own worked example, field for field. */
const RECORD = {
  kind: 'exchange',
  verb: 'invoke',
  capability: { name: 'compose', version: '1.4.0' },
  caller: 'orchestrator:agent:planner',
  callee: 'mediastore:agent:composer',
  world: 'worldsim:world:alderforest',
  tier: 'synthetic',
  status: 'ok',
  ceiling: {
    budget_units: 5000,
    unit: 'orchestrator:credit',
    issuer: 'orchestrator:agent:host',
  },
  spend: { budget_units: 1200, unit: 'orchestrator:credit' },
  started_at: '2026-09-12T14:03:11.482Z',
  ended_at: '2026-09-12T14:03:14.006Z',
  refs: ['mediastore:asset:sha256-9f2a1c7d', 'analyzer:activity:1a2b'],
  trace: {
    trace_id: '4bf92f3577b34da6a3ce929d0e0e4736',
    parent_id: '00f067aa0ba902b7',
  },
};

/** {@link RECORD} with one field taken away — an emitter's silence, which is not a null. */
function without(field: keyof typeof RECORD): Json {
  const rest: Record<string, unknown> = { ...RECORD };
  delete rest[field];
  return rest as Json;
}

describe('reading a §9 exchange record', () => {
  it('reads every field §9(b) names, and finds nothing wrong with the spec’s own example', () => {
    const record = readExchangeRecord(RECORD);
    expect(record).toMatchObject({
      verb: 'invoke',
      capability: { name: 'compose', version: '1.4.0' },
      caller: 'orchestrator:agent:planner',
      callee: 'mediastore:agent:composer',
      world: 'worldsim:world:alderforest',
      tier: 'synthetic',
      status: 'ok',
      spend: { budget_units: 1200, unit: 'orchestrator:credit' },
      refs: ['mediastore:asset:sha256-9f2a1c7d', 'analyzer:activity:1a2b'],
    });
    expect(record?.defects).toEqual([]);
  });

  /**
   * §9(b): the `kind` discriminator is what makes a record recognisable, rather than its
   * fields being guessed at. The `span:` envelope this console used to accept was part of
   * the shape it invented, and koine minted no envelope — so it is not a record.
   */
  it('recognises a record only by §9(b)’s discriminator', () => {
    expect(readExchangeRecord({ span: { verb: 'invoke', callee: 'a:agent:b' } })).toBeUndefined();
    expect(readExchangeRecord({ kind: 'span', verb: 'invoke' })).toBeUndefined();
    expect(readExchangeRecord({ kind: 'telemetry', verb: 'invoke' })).toBeUndefined();
    expect(readExchangeRecord({ type: 'exchange', verb: 'invoke' })).toBeUndefined();
    expect(readExchangeRecord({ assertions: [] })).toBeUndefined();
  });

  /** KCB §7.2's ignore-unknown-fields rule, reused by §9(b) rather than restated. */
  it('ignores a field it does not recognise and never reads one as though it were another', () => {
    const record = readExchangeRecord({
      ...RECORD,
      provider: 'wrong:agent:provider',
      entities: ['wrong:ent:one'],
      actual_units: 99_999,
      duration_ms: 42,
      span_id: 'wrong-id',
    });
    expect(record?.callee).toBe('mediastore:agent:composer');
    expect(record?.refs).toEqual(['mediastore:asset:sha256-9f2a1c7d', 'analyzer:activity:1a2b']);
    expect(record?.spend?.budget_units).toBe(1200);
    expect(record?.defects).toEqual([]);
  });

  /** §9(b): a closed set BY REFERENCE — KCB owns it, so a stray token is never mapped. */
  it('does not map an unrecognised verb onto a neighbour', () => {
    const record = readExchangeRecord({ ...RECORD, verb: 'emit' });
    expect(record?.verb).toBeUndefined();
    expect(record?.defects.join(' ')).toContain('not one of KCB §4');
  });

  /** §9(d): exactly four tokens, an unrecognised one reads `unknown` and stays reported. */
  it('reads an unrecognised status as `unknown` rather than as its nearest neighbour', () => {
    expect(readExchangeRecord({ ...RECORD, status: 'error' })?.status).toBe('unknown');
    expect(readExchangeRecord({ ...RECORD, status: 'error' })?.defects.join(' ')).toContain(
      'MUST NOT be mapped onto a neighbour',
    );
    const silent = without('status');
    expect(readExchangeRecord(silent)?.status).toBe('unknown');
  });

  /** §9(d): a description is permitted only with a failure — OpenTelemetry's `Status` rule. */
  it('reports a `status_detail` that accompanies `ok`', () => {
    const record = readExchangeRecord({ ...RECORD, status_detail: 'all fine' });
    expect(record?.defects.join(' ')).toContain('§9(d) permits it only with a failure');
    expect(readExchangeRecord({ ...RECORD, status: 'refused', status_detail: 'no grant' })?.defects)
      .toEqual([]);
  });

  /**
   * §9(e): three axes in this fabric are called *tier* and this field carries exactly one of
   * them. A price tier or a ladder rung in it is a non-conformant record, not a tier.
   */
  it('reports a price tier or a ladder rung in `tier` as non-conformant', () => {
    for (const tier of ['paid', 'free', 'local-model', 'horn-safe']) {
      const record = readExchangeRecord({ ...RECORD, tier });
      expect(record?.tier).toBe(tier);
      expect(record?.defects.join(' ')).toContain('§9(e) reserves this field');
    }
    for (const tier of ['curated', 'acquired', 'synthetic', 'personal']) {
      expect(readExchangeRecord({ ...RECORD, tier })?.defects).toEqual([]);
    }
  });

  /** §9(c): an amount carrying no unit is not evidence — it reads *unstated*. */
  it('reports an un-denominated amount rather than lending it the observer’s own unit', () => {
    const record = readExchangeRecord({ ...RECORD, spend: { budget_units: 1200 } });
    expect(record?.spend).toEqual({ budget_units: 1200 });
    expect(record?.defects.join(' ')).toContain('never *within* and never zero');
  });

  /** §9(c): where both are present the unit MUST be the same, and neither side converts. */
  it('reports a spend denominated in a different unit from its ceiling', () => {
    const record = readExchangeRecord({
      ...RECORD,
      spend: { budget_units: 1200, unit: 'mediastore:credit' },
    });
    expect(record?.defects.join(' ')).toContain('forbids converting');
  });

  /**
   * §9(b): `null` is the emitter's positive *not world-scoped*; absent is *unstated*, and an
   * observer MUST NOT read the second as the first.
   */
  it('keeps an explicit null world apart from an unstated one', () => {
    expect(readExchangeRecord({ ...RECORD, world: null })?.world).toBeNull();
    const unstated = without('world');
    expect(readExchangeRecord(unstated)?.world).toBeUndefined();
  });

  /** §9(b): KCB §7.1's pair, never the name alone — which is what §7.1 says in terms. */
  it('reports a bare capability name as the shape §7.1 rules out', () => {
    const record = readExchangeRecord({ ...RECORD, capability: 'compose' });
    expect(record?.capability).toEqual({ name: 'compose' });
    expect(record?.defects.join(' ')).toContain("KCB §7.1's { name, version } pair");
  });

  /** §9(b): both parties are REQUIRED, and a missing one is the emitter's defect, not ours. */
  it('reports a record that names only one party', () => {
    const oneSided = without('callee');
    const record = readExchangeRecord(oneSided);
    expect(record?.callee).toBeUndefined();
    expect(record?.defects.join(' ')).toContain('no `callee`');
  });

  /** §9(b): the two instants are OPTIONAL *and together*, in KGP §3.2's fixed form. */
  it('reports a half-stated interval and an instant outside KGP §3.2’s form', () => {
    const halfOpen = without('ended_at');
    expect(readExchangeRecord(halfOpen)?.defects.join(' ')).toContain('*and together*');
    expect(
      readExchangeRecord({ ...RECORD, ended_at: '2026-09-12T14:03:14Z' })?.defects.join(' '),
    ).toContain("KGP §3.2's fixed form");
  });

  it('derives a duration from the two instants and refuses to guess one from either alone', () => {
    expect(durationMs(readExchangeRecord(RECORD)!)).toBe(2524);
    const halfOpen = without('ended_at');
    expect(durationMs(readExchangeRecord(halfOpen)!)).toBeUndefined();
  });

  /** §9(e): correlation is W3C Trace Context, profiled by reference and never minted here. */
  it('correlates on the trace pair, and reads a record without one as uncorrelated', () => {
    expect(correlationOf(readExchangeRecord(RECORD)!)).toBe(
      '4bf92f3577b34da6a3ce929d0e0e4736:00f067aa0ba902b7',
    );
    const uncorrelated = without('trace');
    expect(correlationOf(readExchangeRecord(uncorrelated)!)).toBeUndefined();
  });

  it('stamps the log with every KINP id the record touched, world included', () => {
    expect(idsInExchange(readExchangeRecord(RECORD)!)).toEqual([
      'orchestrator:agent:planner',
      'mediastore:agent:composer',
      'worldsim:world:alderforest',
      'mediastore:asset:sha256-9f2a1c7d',
      'analyzer:activity:1a2b',
    ]);
  });

  it('summarises a record in the emitter’s own terms, unit included', () => {
    expect(summariseExchange(readExchangeRecord(RECORD)!)).toBe(
      'invoke compose@1.4.0 (orchestrator:agent:planner → mediastore:agent:composer) · ' +
        'tier synthetic · 1200 orchestrator:credit · ok',
    );
  });
});
