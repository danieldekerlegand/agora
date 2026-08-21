import { describe, expect, it } from 'vitest';

import { idsInSpan, readSpan, summariseSpan } from './spans.ts';

/** A provider's own record of an exchange it served for somebody else. */
const EXCHANGE = {
  kind: 'exchange',
  id: 'processor:span:sha256-3f77c1',
  provider: 'processor:agent:ingest',
  caller: 'consumer:agent:composer',
  verb: 'invoke',
  capability: 'media.analyse',
  world: 'producer:world:sample',
  tier: 'local-model',
  status: 'ok',
  budget_units: 120,
  actual_units: 18,
  started_at: '2026-07-22T11:04:31.018Z',
  duration_ms: 2140,
  entities: ['processor:asset:blake3-7c19ab'],
};

describe('reading emitted exchange telemetry', () => {
  it('reads every field a provider stated about an exchange it served', () => {
    const span = readSpan(EXCHANGE);
    expect(span).toMatchObject({
      verb: 'invoke',
      capability: 'media.analyse',
      caller: 'consumer:agent:composer',
      provider: 'processor:agent:ingest',
      tier: 'local-model',
      status: 'ok',
      actual_units: 18,
      duration_ms: 2140,
      entities: ['processor:asset:blake3-7c19ab'],
    });
  });

  it('reads a span out of an envelope as readily as a flat frame', () => {
    const span = readSpan({ span: { verb: 'fetch', provider: 'processor:agent:ingest' } });
    expect(span?.verb).toBe('fetch');
    expect(span?.provider).toBe('processor:agent:ingest');
  });

  it('accepts only the ratified exchange discriminator and span envelope', () => {
    expect(readSpan({ kind: 'span', verb: 'invoke' })).toBeUndefined();
    expect(readSpan({ kind: 'telemetry', verb: 'invoke' })).toBeUndefined();
    expect(readSpan({ type: 'exchange', verb: 'invoke' })).toBeUndefined();
    expect(readSpan({ exchange: { verb: 'invoke' } })).toBeUndefined();
    expect(readSpan({ telemetry: { verb: 'invoke' } })).toBeUndefined();
  });

  it('does not translate provisional telemetry field aliases', () => {
    const span = readSpan({
      kind: 'exchange',
      verb: 'invoke',
      span_id: 'wrong-id',
      server: 'wrong-provider',
      client: 'wrong-caller',
      outcome: 'wrong-status',
      at: 'wrong-time',
    });
    expect(span).toMatchObject({ verb: 'invoke' });
    expect(span).not.toHaveProperty('id');
    expect(span).not.toHaveProperty('provider');
    expect(span).not.toHaveProperty('caller');
    expect(span).not.toHaveProperty('status');
    expect(span).not.toHaveProperty('started_at');
  });

  it('does not read a KGP delta as an invocation', () => {
    // The whole point of the narrow recognition rule: a monitor that inferred control-plane
    // events out of knowledge-plane ones would report exchanges nobody made.
    expect(
      readSpan({
        kgp_version: '0.4.0',
        kind: 'delta',
        assertions: [{ relation: 'contains', subject: 'producer:world:w:ent:a' }],
      }),
    ).toBeUndefined();
  });

  it('refuses a telemetry frame that says neither what was done nor to what', () => {
    expect(readSpan({ kind: 'exchange', provider: 'processor:agent:ingest' })).toBeUndefined();
  });

  it('keeps a stated ceiling of none apart from an emitter that mentioned no ceiling', () => {
    expect(readSpan({ kind: 'exchange', verb: 'invoke', budget_units: null })?.budget_units).toBe(
      null,
    );
    expect(readSpan({ kind: 'exchange', verb: 'invoke' })?.budget_units).toBeUndefined();
  });

  it('names every KINP id the exchange touched, once each', () => {
    const span = readSpan(EXCHANGE);
    expect(span && idsInSpan(span)).toEqual([
      'processor:agent:ingest',
      'consumer:agent:composer',
      'producer:world:sample',
      'processor:asset:blake3-7c19ab',
    ]);
  });

  it('summarises an exchange as who asked whom for what, and what it cost', () => {
    const span = readSpan(EXCHANGE);
    expect(span && summariseSpan(span)).toBe(
      'invoke media.analyse (consumer:agent:composer → processor:agent:ingest) · tier local-model · 18 units · ok',
    );
  });

  it('reads nothing out of a body that is not an object', () => {
    expect(readSpan(undefined)).toBeUndefined();
    expect(readSpan('exchange')).toBeUndefined();
    expect(readSpan([{ kind: 'exchange', verb: 'invoke' }])).toBeUndefined();
  });
});
