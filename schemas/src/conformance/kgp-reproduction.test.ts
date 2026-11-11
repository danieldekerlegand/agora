/**
 * KGP 0.6.1 §7.1.1 — `provenance.reproduction`, replayed from data.
 *
 * The cases are DATA (`cases/kgp-reproduction.json`), not code: each names a golden fixture, a
 * JSON pointer and a value to set there, and the verdict the artifact validator owes. The Python
 * `jsonschema` twin replays the same file (`provider-router/tests/test_artifact_conformance.py`),
 * so the two validators cannot disagree about the 0.6.1 shape without one suite going red.
 *
 * The invalid cases are the ones with teeth: koine's 0.6.0 `$defs/provenance` was an open object,
 * so every one of them validated before the vendored `provenance.schema.json` was refreshed — a
 * snapshot that loses `$defs/reproduction` turns them red.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { validate, type ArtifactName } from '../validator.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

interface ReproductionCase {
  name: string;
  base: ArtifactName;
  at: string;
  value: unknown;
  expect: 'valid' | 'invalid';
}

const CORPUS = JSON.parse(readFileSync(join(HERE, 'cases', 'kgp-reproduction.json'), 'utf8')) as {
  cases: ReproductionCase[];
};

/** Set `value` at an RFC 6901 pointer whose parent already exists. */
function setAt(target: Record<string, unknown>, pointer: string, value: unknown): void {
  const tokens = pointer
    .split('/')
    .slice(1)
    .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'));
  const last = tokens.pop();
  if (last === undefined) throw new Error(`pointer ${pointer} names the root`);
  let node: unknown = target;
  for (const token of tokens) {
    node = (node as Record<string, unknown>)[token];
    if (typeof node !== 'object' || node === null) throw new Error(`pointer ${pointer} has no parent`);
  }
  (node as Record<string, unknown>)[last] = value;
}

function instanceFor(entry: ReproductionCase): Record<string, unknown> {
  const instance = JSON.parse(
    readFileSync(join(HERE, 'fixtures', `${entry.base}.json`), 'utf8'),
  ) as Record<string, unknown>;
  setAt(instance, entry.at, entry.value);
  return instance;
}

describe('KGP 0.6.1 §7.1.1 reproduction cases (cases/kgp-reproduction.json)', () => {
  it('carries both verdicts, so neither half can pass vacuously', () => {
    const verdicts = new Set(CORPUS.cases.map((entry) => entry.expect));
    expect([...verdicts].sort()).toEqual(['invalid', 'valid']);
  });

  it.each(CORPUS.cases.map((entry) => [entry.name, entry] as const))('%s', (_name, entry) => {
    const errors = validate(entry.base, instanceFor(entry));
    if (entry.expect === 'valid') expect(errors).toEqual([]);
    else expect(errors.length).toBeGreaterThan(0);
  });
});
