import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { SPEC_VERSIONS } from '../versions.ts';
import { HELD_SCHEMAS, schemaCopyProblem } from './held-schemas.ts';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const hash = (text: string): string => createHash('sha256').update(text).digest('hex');
const held = { rows: ['kft'], copy: hash('old'), read: hash('new') };

/** The verdict on our `copy` beside koine's `current`, under one hold and one held pin. */
const verdict = (copy: string, current: string, hold: typeof held | undefined, lags: object = { kft: {} }) =>
  schemaCopyProblem('x.schema.json', bytes(copy), bytes(current), hold, lags);

describe('a held schema copy', () => {
  it('may differ from exactly the koine file that was read', () => {
    expect(verdict('old', 'new', held)).toBeUndefined();
  });

  it('fails when koine changes the file again', () => {
    expect(verdict('old', 'newer', held)).toMatch(/changed the file since/);
  });

  it('fails when the copy is edited', () => {
    expect(verdict('mine', 'new', held)).toMatch(/copy was edited/);
  });

  it('fails when the copy has caught up', () => {
    expect(verdict('new', 'new', held)).toMatch(/delete its entry/);
  });

  it('fails as soon as one of its pins moves, whatever else it waits for', () => {
    const both = { ...held, rows: ['kinp', 'kft'] };
    expect(verdict('old', 'new', both, { kinp: {}, kft: {} })).toBeUndefined();
    expect(verdict('old', 'new', both, { kft: {} })).toMatch(/the kinp pin no longer is/);
  });

  it('is the only copy that may differ', () => {
    expect(verdict('old', 'new', undefined)).toMatch(/regenerate it/);
    expect(verdict('new', 'new', undefined)).toBeUndefined();
  });

  it('names pins this build has', () => {
    for (const { rows } of Object.values(HELD_SCHEMAS)) {
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(SPEC_VERSIONS).toHaveProperty(row);
    }
  });
});
