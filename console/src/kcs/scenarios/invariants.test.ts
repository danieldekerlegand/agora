/**
 * The encoding preserves what the prose actually asserts — checked, not asserted.
 *
 * `scenarios.test.ts` proves every assertion a document declares held. It cannot prove the
 * document declares the *right* assertions: strip the firewall and keep the eleven liveness
 * checks and it still goes green. That gap is the difference between an encoding and a
 * summary, and it is what this file closes.
 *
 * Four checks, in increasing order of what they cost to fake:
 *
 * 1. **Every family is accounted for, in both directions.** For each scenario and each of
 *    the four invariant families, the declaration either names the assertions that carry it
 *    or says — with a reason — that nothing does. An assertion in the document that no cell
 *    claims fails; a cell that claims an assertion the document does not have fails; and a
 *    family declared silent that turns out to have an assertion after all fails hardest,
 *    because `silent` is the only way to make a family disappear.
 * 2. **The claimed assertions actually ran, and actually held.** Checked against a replay,
 *    not against the document — a declaration that names an assertion nobody evaluated is
 *    the same failure in a different costume.
 * 3. **Every family bites somewhere.** All four are load-bearing in at least one scenario,
 *    so the vocabulary is exercised rather than merely declared. And for an encoding extended
 *    past a fold — one that declares `alsoAttacks` — every family *it* carries bites, or is
 *    named `unreachable` with the reason no fixture edit can reach it. Suite-wide coverage
 *    stops meaning much once one scenario's declaration is three times the size of another's.
 * 4. **The citations still point at koine.** Each `prose` string must be present in the
 *    koine document the encoding names. koine is a sibling (ADR-0001) and may be absent —
 *    in which case this SKIPS loudly, never silently passes.
 */
import { describe, expect, it } from 'vitest';

import { KOINE_SCENARIOS } from './index.ts';
import {
  attackedFamilies,
  claimedBy,
  familyOf,
  INVARIANTS,
  isSilent,
  LOAD_BEARING,
  loadBearingOf,
  type Invariant,
} from './invariants.ts';
import { findKoineScenariosDir, readKoineProse, skippedBanner } from './koine-prose.ts';
import { replay, verdictOf } from './replay.ts';

/** Every assert step of a document, in the order the runner will evaluate them. */
function assertionsOf(entry: (typeof LOAD_BEARING)[number]) {
  return [...(entry.scenario.setup ?? []), ...entry.scenario.steps].filter(
    (step) => step.kind === 'assert',
  ) as { id: string; predicate: string }[];
}

describe('the four load-bearing invariants are declared for every encoded scenario', () => {
  it('declares one entry per encoding, and no orphans either way', () => {
    expect(LOAD_BEARING.length).toBe(KOINE_SCENARIOS.length);
    for (const encoded of KOINE_SCENARIOS) {
      const declared = loadBearingOf(encoded.scenario.id);
      expect(declared, `${encoded.scenario.id} has no load-bearing declaration`).toBeDefined();
      // The declaration cites the same prose document the encoding does, or the citation
      // gate below would be searching a different file than the one being replayed.
      expect(declared?.source).toBe(encoded.source);
    }
  });

  it('makes every family load-bearing somewhere — none is declared into irrelevance', () => {
    for (const family of INVARIANTS) {
      const carried = LOAD_BEARING.filter((entry) => !isSilent(entry.coverage[family]));
      expect(
        carried.map((entry) => entry.scenario.id).length,
        `${family} is silent in every scenario — a family nothing carries is not an invariant`,
      ).toBeGreaterThan(0);
    }
  });

  it('spreads the mutations across all four families', () => {
    // Otherwise a family could be "proved" by declaration alone, which is the failure mode
    // this whole file exists to close.
    const attacked = new Set<Invariant>(LOAD_BEARING.map((entry) => entry.mutation.family));
    expect([...attacked].sort()).toEqual([...INVARIANTS].sort());
  });

  it('leaves no family of an EXTENDED encoding proved by declaration alone', () => {
    // The bar above is suite-wide: all four bite somewhere. That is enough while a scenario
    // carries two or three family assertions, and it stops being enough for an encoding
    // extended past a fold — the families its one mutation never drew are then carrying new
    // assertions on nothing but prose, which is DR-7/DR-8's failure one level down. An entry
    // that declares `alsoAttacks` opts into the per-family bar: every family it carries is
    // attacked, or is named `unreachable` with the reason.
    const extended = LOAD_BEARING.filter((entry) => entry.alsoAttacks !== undefined);
    expect(extended.length, 'no encoding opts into the per-family bar').toBeGreaterThan(0);
    for (const entry of extended) {
      const attacked = attackedFamilies(entry);
      for (const family of INVARIANTS) {
        if (isSilent(entry.coverage[family])) continue;
        const excuse = entry.unreachable?.[family];
        if (excuse !== undefined) {
          expect(
            attacked.has(family),
            `${entry.scenario.id} declares ${family} unreachable and then attacks it — ` +
              `delete the excuse, the mutation is better`,
          ).toBe(false);
          expect(excuse.length, `${family}: an unreachable family needs a reason`)
            .toBeGreaterThan(40);
          continue;
        }
        expect(
          attacked.has(family),
          `${entry.scenario.id} carries ${family} on ` +
            `${claimedBy(entry.coverage[family]).join(', ')} and no mutation attacks it. This ` +
            `encoding opted into the per-family bar: add one, or declare the family ` +
            `unreachable with the reason no fixture edit can reach it.`,
        ).toBe(true);
      }
    }
  });

  it('names a real assertion, of the right family, in every extra mutation', () => {
    for (const entry of LOAD_BEARING) {
      const asserts = new Map(assertionsOf(entry).map((step) => [step.id, step.predicate]));
      for (const mutation of entry.alsoAttacks ?? []) {
        const predicate = asserts.get(mutation.detectedBy);
        expect(
          predicate,
          `${mutation.detectedBy} is not an assert step of ${entry.scenario.id}`,
        ).toBeDefined();
        expect(
          familyOf(predicate ?? ''),
          `${mutation.detectedBy} uses ${String(predicate)}, which is not a ` +
            `${mutation.family} predicate — an extra mutation proves the family it declares`,
        ).toBe(mutation.family);
      }
    }
  });
});

describe.each(LOAD_BEARING.map((entry) => [entry.scenario.id, entry] as const))(
  '%s',
  (_id, entry) => {
    const asserts = assertionsOf(entry);
    const byFamily = new Map<Invariant, string[]>(INVARIANTS.map((family) => [family, []]));
    for (const assertion of asserts) {
      const family = familyOf(assertion.predicate);
      if (family !== undefined) byFamily.get(family)?.push(assertion.id);
    }

    it('accounts for every load-bearing assertion in the document, and claims no others', () => {
      for (const family of INVARIANTS) {
        const present = byFamily.get(family) ?? [];
        const coverage = entry.coverage[family];
        const claimed = [...claimedBy(coverage)];
        if (isSilent(coverage)) {
          expect(
            present,
            `${family} is declared SILENT for ${entry.scenario.id}, but the document asserts ` +
              `${present.join(', ')}. "silent" means the pass puts no weight here — it is not ` +
              `a place to park assertions nobody wants to justify.`,
          ).toEqual([]);
          expect(coverage.silent.length, 'a silent family needs a reason').toBeGreaterThan(40);
          continue;
        }
        expect(claimed.length, `${family} claims no assertions but is not declared silent`)
          .toBeGreaterThan(0);
        expect(coverage.why.length, `${family} needs a reason`).toBeGreaterThan(40);
        // Both directions at once: a claim with no assertion behind it, and an assertion no
        // claim covers, are the same defect seen from two sides.
        expect(
          claimed.slice().sort(),
          `${family} for ${entry.scenario.id}: the declaration and the document disagree about ` +
            `which assertions carry it`,
        ).toEqual(present.slice().sort());
      }
    });

    it('names only assertions the document really has, with predicates of the right family', () => {
      const known = new Map(asserts.map((assertion) => [assertion.id, assertion.predicate]));
      for (const family of INVARIANTS) {
        for (const id of claimedBy(entry.coverage[family])) {
          const predicate = known.get(id);
          expect(predicate, `${id} is claimed for ${family} but is not an assert step`).toBeDefined();
          expect(
            familyOf(predicate ?? ''),
            `${id} uses ${String(predicate)}, which is not a ${family} predicate`,
          ).toBe(family);
        }
      }
    });

    it('replays with every load-bearing assertion evaluated and holding', async () => {
      // Against a run, not against the file. A declaration that names an assertion the runner
      // skipped (a pending predicate, a step that never fired) would otherwise read as proof.
      const report = await replay(entry.scenario);
      const evaluated = new Map(report.assertions.map((assertion) => [assertion.id, assertion]));
      for (const family of INVARIANTS) {
        for (const id of claimedBy(entry.coverage[family])) {
          const verdict = evaluated.get(id);
          expect(verdict, `${id} (${family}) was never evaluated`).toBeDefined();
          expect(verdict?.pending, `${id} (${family}) is a pending predicate, not a pass`).toBeFalsy();
          expect(verdict?.ok, `${id} (${family}) did not hold: ${verdictOf(report, id)}`).toBe(true);
        }
      }
    });
  },
);

describe('the citations still point at koine, which stays the source of truth', () => {
  const dir = findKoineScenariosDir();

  it('finds the prose document every encoding cites', () => {
    if (dir === undefined) {
      console.warn(
        skippedBanner(
          'koine citation gate',
          'The load-bearing citations were NOT checked against koine/scenarios/.',
        ),
      );
      return;
    }
    for (const entry of LOAD_BEARING) {
      expect(
        readKoineProse(dir, entry.source),
        `${entry.scenario.id} cites ${entry.source}, which koine does not hold`,
      ).toBeDefined();
    }
  });

  it('finds each load-bearing claim’s cited text in that document', () => {
    if (dir === undefined) return; // already reported above
    for (const entry of LOAD_BEARING) {
      const prose = readKoineProse(dir, entry.source)?.toLowerCase() ?? '';
      for (const family of INVARIANTS) {
        const coverage = entry.coverage[family];
        if (isSilent(coverage) || !('prose' in coverage)) continue;
        expect(
          prose.includes(coverage.prose.toLowerCase()),
          `${entry.scenario.id} claims ${family} is carried on koine's "${coverage.prose}", ` +
            `which no longer appears in ${entry.source}. Either koine moved the delta — in ` +
            `which case the encoding follows it — or the citation was never true.`,
        ).toBe(true);
      }
    }
  });
});
