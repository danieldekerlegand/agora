/**
 * The committed artifact, and whether it can be believed.
 *
 * `roundtrip.ts` runs the corpus; this file is about the result somebody else can *cite*. Four
 * failures matter here and each has a test:
 *
 * 1. **Stale.** A committed result that no longer describes what the corpus does is worse than
 *    none, because it is cited with confidence. `--check` re-runs and compares the address.
 * 2. **Unaddressed.** A file whose id cannot be re-derived from its own contents proves nothing.
 * 3. **Unmapped.** A green flag nobody can trace back to the obligation it claims is exactly the
 *    failure koine's audit recorded, so the artifact names G1–G4 and what discharges each.
 * 4. **Reaching into koine.** Per ADR-0001 evidence flows back by being citable. The writer
 *    refuses any path outside the knowledge package, so a regeneration cannot edit a sibling.
 */
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SPEC_VERSIONS } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import {
  buildEvidence,
  evidenceDrift,
  EVIDENCE_COMMAND,
  EVIDENCE_FILE,
  EVIDENCE_PATH,
  formatEvidence,
  GATE_AUDIT,
  GATE_SOURCE,
  main,
  OBLIGATIONS,
  readEvidence,
  serializeEvidence,
  verifyEvidence,
  writeEvidence,
  type RoundTripEvidence,
} from './evidence.ts';
import { ENCODINGS, ROUNDTRIP_CORPUS } from './roundtrip.ts';

/** The artifact as committed. Absent is a failure in its own right — see the first test. */
const committed = readEvidence();

describe('the committed artifact', () => {
  it('exists, and says what it is evidence of', () => {
    expect(committed, `${EVIDENCE_FILE} is missing — run \`${EVIDENCE_COMMAND}\``).toBeDefined();
    const evidence = committed as RoundTripEvidence;

    // Everything koine's gate has to read off it without opening a second file: the clause, the
    // audit that said what was open, the corpus, the encodings, and the command that repeats it.
    expect(evidence.gate).toBe(GATE_SOURCE);
    expect(evidence.audit).toBe(GATE_AUDIT);
    expect(evidence.command).toBe(EVIDENCE_COMMAND);
    expect(evidence.check_command).toBe(`${EVIDENCE_COMMAND} --check`);
    expect(evidence.kgp_version).toBe(SPEC_VERSIONS.kgp);
    expect(evidence.encodings).toEqual([...ENCODINGS]);
    expect(evidence.packs.map((pack) => pack.name)).toEqual(
      ROUNDTRIP_CORPUS.map((entry) => entry.name),
    );
  });

  it('maps its result onto the four obligations koine tabulates, not onto a bare flag', () => {
    const evidence = committed as RoundTripEvidence;
    expect(evidence.obligations.map((entry) => entry.id)).toEqual(['G1', 'G2', 'G3', 'G4']);
    expect(evidence.obligations).toEqual(OBLIGATIONS);
    for (const entry of evidence.obligations) {
      expect(entry.evidence.length, entry.id).toBeGreaterThan(0);
    }
  });

  it('records every round trip green, and re-derives every claim id it projected', () => {
    const evidence = committed as RoundTripEvidence;
    expect(evidence.green).toBe(true);
    expect(evidence.totals.round_trips).toBe(evidence.packs.length * ENCODINGS.length);
    expect(evidence.totals.ids_rederived).toBe(evidence.totals.claims_projected);
    // §7.2: zero, in every encoding, always.
    expect(evidence.totals.local_only).toBe(0);
    // §3.3: the merge happened, and it happened in all three encodings.
    expect(evidence.totals.merged_claims).toBe(ENCODINGS.length);
    // §4.1's arity>2 row: omitted with a report, once per encoding.
    expect(evidence.totals.omitted_with_report).toBe(ENCODINGS.length);
    for (const pack of evidence.packs) {
      for (const encoding of pack.encodings) {
        expect(encoding.error, `${pack.name}/${encoding.encoding}`).toBeUndefined();
        expect(encoding.byte_identical).toBe(true);
        expect(encoding.filters_survive).toBe(true);
        expect(encoding.owl_time).toBe(true);
      }
    }
  });

  it('is current — the corpus today produces the id the file records', () => {
    const drift = evidenceDrift(committed, buildEvidence());
    expect(drift, drift.join('\n')).toEqual([]);
  });

  it('is content-addressed over what it concluded, and the address holds', () => {
    expect(verifyEvidence(committed as RoundTripEvidence)).toBe(true);
    // The wall clock is deliberately outside the address: two runs over the same corpus are the
    // same evidence, however far apart they happened.
    const later = { ...(committed as RoundTripEvidence), generated_at: '2099-01-01T00:00:00.000Z' };
    expect(verifyEvidence(later)).toBe(true);
    expect(evidenceDrift(later, buildEvidence())).toEqual([]);
  });

  it('is the bytes on disk, canonical and newline-terminated', () => {
    expect(readFileSync(EVIDENCE_PATH, 'utf8')).toBe(
      serializeEvidence(committed as RoundTripEvidence),
    );
  });
});

describe('staleness is detectable, which is the only reason to commit a result', () => {
  it('names the pack whose verdict moved, and how to regenerate', () => {
    const fresh = buildEvidence();
    const stale: RoundTripEvidence = {
      ...fresh,
      evidence_id: 'sha256-0000000000000000000000000000000000000000000000000000000000000000',
      green: false,
      packs: fresh.packs.map((pack, index) =>
        index === 0
          ? {
              ...pack,
              green: false,
              encodings: pack.encodings.map((entry) => ({ ...entry, green: false })),
            }
          : pack,
      ),
    };
    const drift = evidenceDrift(stale, fresh);
    expect(drift[0]).toContain('is stale');
    expect(drift.join('\n')).toContain('green: false → true');
    expect(drift.join('\n')).toContain(`${fresh.packs[0]?.name ?? ''} / rdf-star: red → green`);
    expect(drift.at(-1)).toContain(EVIDENCE_COMMAND);
  });

  it('reports an artifact that was never produced rather than passing quietly', () => {
    expect(evidenceDrift(undefined, buildEvidence())[0]).toContain('does not exist');
  });
});

describe('the command', () => {
  it('--check exits 0 against the committed artifact', () => {
    expect(main(['node', 'evidence.ts', '--check'])).toBe(0);
  });

  it('refuses a flag it does not know rather than guessing at one', () => {
    expect(main(['node', 'evidence.ts', '--force'])).toBe(2);
  });

  it('says the verdict first, in words, with the path and the command', () => {
    const text = formatEvidence(buildEvidence());
    expect(text).toContain('GREEN');
    expect(text).toContain(EVIDENCE_FILE);
    expect(text).toContain(EVIDENCE_COMMAND);
    for (const entry of ROUNDTRIP_CORPUS) expect(text).toContain(entry.name);
  });
});

describe('ADR-0001: the evidence flows back by citation, never by writing', () => {
  it('refuses to write outside the knowledge package — a sibling checkout included', () => {
    expect(() => writeEvidence(buildEvidence(), join(tmpdir(), 'kgp-roundtrip.json'))).toThrow(
      /outside/u,
    );
    expect(() =>
      writeEvidence(buildEvidence(), join(EVIDENCE_PATH, '..', '..', '..', 'koine', 'x.json')),
    ).toThrow(/ADR-0001/u);
  });
});
