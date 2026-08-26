/**
 * The assertions bite — one deliberate mutation per scenario, one red run each.
 *
 * A conformance document that has never gone red is a demo. Every check in this tree so far
 * runs the encodings against fixtures built to satisfy them, which proves the encoding is
 * executable and proves nothing at all about whether it would *notice*. So each of the twelve
 * carries one surgical edit to one loaded fixture — a `based_on` flipped to `same_as`, a
 * refusal turned into a 200, a cost pushed past its ceiling — and the run has to go red **at
 * a named assertion**, not merely somewhere.
 *
 * "At a named assertion" is the load-bearing word. A mutation that fails the run by breaking
 * the fixture's shape, or by tripping `always_completes`, would satisfy "the document FAILS"
 * while proving nothing about the invariant it was aimed at. So each mutation declares which
 * assertion must catch it, and the test also re-runs the scenario **clean** and requires that
 * same assertion to have held — the contrast is what rules out a false pass in either
 * direction.
 *
 * The edits are applied to a deep copy on the way through (`replay.ts`), so the fixtures on
 * disk are never touched and the tests stay order-independent.
 */
import { describe, expect, it } from 'vitest';

import { INVARIANTS, LOAD_BEARING } from './invariants.ts';
import { failedAssertions, replay, verdictOf } from './replay.ts';

describe.each(LOAD_BEARING.map((entry) => [entry.scenario.id, entry] as const))(
  '%s',
  (_id, entry) => {
    const { mutation } = entry;

    it(`goes red when ${mutation.family} breaks: ${mutation.breaks}`, async () => {
      // The clean run first, so "the assertion caught the mutation" is a contrast rather
      // than a claim about an assertion that might have been failing all along.
      const clean = await replay(entry.scenario);
      expect(
        clean.assertions.find((assertion) => assertion.id === mutation.detectedBy)?.ok,
        `${mutation.detectedBy} did not hold on the UNMUTATED run — the mutation below would ` +
          `prove nothing`,
      ).toBe(true);

      const injured = await replay(entry.scenario, { [mutation.fixture]: mutation.injure });
      expect(injured.green, 'the mutated fixture replayed GREEN — the encoding is a summary').toBe(
        false,
      );
      expect(
        failedAssertions(injured),
        `the mutation was supposed to be caught by ${mutation.detectedBy}, which passed. ` +
          `What failed instead: ${failedAssertions(injured).join(', ') || 'nothing'}`,
      ).toContain(mutation.detectedBy);
      // The verdict has to say what went wrong, not just that something did — §4.4's
      // per-assertion detail is what makes a red run actionable.
      expect(verdictOf(injured, mutation.detectedBy).length).toBeGreaterThan(0);
    });

    it('leaves the fixture on disk untouched, so the clean run is still clean afterwards', async () => {
      await replay(entry.scenario, { [mutation.fixture]: mutation.injure });
      const after = await replay(entry.scenario);
      expect(failedAssertions(after)).toEqual([]);
      expect(after.green).toBe(true);
    });
  },
);

describe('the mutation suite as a whole', () => {
  it('runs one mutation per scenario and every one of them is caught', async () => {
    const results = await Promise.all(
      LOAD_BEARING.map(async (entry) => {
        const injured = await replay(entry.scenario, {
          [entry.mutation.fixture]: entry.mutation.injure,
        });
        return {
          id: entry.scenario.id,
          family: entry.mutation.family,
          caught: !injured.green && failedAssertions(injured).includes(entry.mutation.detectedBy),
        };
      }),
    );
    expect(results).toHaveLength(LOAD_BEARING.length);
    expect(
      results.filter((result) => !result.caught).map((result) => result.id),
      'a mutation that nobody caught — 0 false passes is the bar',
    ).toEqual([]);
    // And the caught set covers all four families, so no family is left proved by declaration.
    expect([...new Set(results.map((result) => result.family))].sort()).toEqual(
      [...INVARIANTS].sort(),
    );
  });
});
