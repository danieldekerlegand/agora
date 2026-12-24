/**
 * Every encoded koine pressure test, replayed.
 *
 * A conformance document that has never been run is a document, not a test — so the suite
 * here is deliberately uniform: each encoding replays against its bundled stand-ins with
 * no network, and every step and every assertion has to hold. What that proves is narrow and
 * worth stating: the encoding is *executable*, the fixtures are fabric-shaped enough for the
 * production fact extraction to read them, and the §5 evaluators find what the prose says is
 * there.
 *
 * What it does **not** prove is that the assertions bite. That is a separate obligation — one
 * deliberate mutation per scenario, each turning the run red — and it belongs in its own
 * file, because a green suite that could not go red is exactly the failure mode a conformance
 * console exists to prevent.
 */
import { describe, expect, it } from 'vitest';

import { ASSERTION_NAMES } from '../assertions.ts';
import { EXTENSION_ASSERTIONS } from '../extensions.ts';
import { KOINE_SCENARIOS } from './index.ts';
import { failedAssertions, failedSteps, replay, verdictOf } from './replay.ts';

describe.each(KOINE_SCENARIOS.map((entry) => [entry.scenario.id, entry] as const))(
  '%s',
  (_id, entry) => {
    it('replays green — every step and every assertion', async () => {
      const report = await replay(entry.scenario);
      expect(failedSteps(report)).toEqual([]);
      expect(
        failedAssertions(report).map((id) => `${id}: ${verdictOf(report, id)}`),
      ).toEqual([]);
      expect(report.green).toBe(true);
      // Every assertion the document declares was actually evaluated, and none of them was
      // "declared vocabulary this build cannot evaluate yet" — a pending predicate is not a
      // pass, and a scenario built on one would be reporting a property nobody checked.
      const asserts = [...(entry.scenario.setup ?? []), ...entry.scenario.steps]
        .filter((step) => step.kind === 'assert');
      expect(report.assertions).toHaveLength(asserts.length);
      expect(report.assertions.filter((assertion) => assertion.pending)).toEqual([]);
    });

    it('says out loud that no participant was live (delta N)', async () => {
      // Every peer in every one of them is stood in for. A green run that did not announce that
      // would be the most misleading artifact the commons could publish — and the flag is
      // also delta N's only observable, since §5 has no vocabulary for how a peer was reached.
      const report = await replay(entry.scenario);
      expect(report.stubbed).toBe(true);
      for (const participant of report.participants) {
        expect(participant.stubbed).toBe(true);
        expect(participant.note).toMatch(/not a live connection/);
      }
    });

    it('marks every console extension with the clause it covers, and nothing in KCS §5', async () => {
      const report = await replay(entry.scenario);
      for (const { predicate, extension } of report.assertions) {
        expect(extension, predicate).toBe(EXTENSION_ASSERTIONS[predicate]);
        expect(extension === undefined, predicate).toBe(ASSERTION_NAMES.includes(predicate));
      }
    });

    it('carries the log slice that supports each verdict (§4.4)', async () => {
      // §4.4: "per-assertion pass/fail + the supporting log slice". An assertion that passed
      // on no observations at all would be a verdict about nothing — the `capability_*` and
      // path predicates read the registry index rather than the log, so they are exempt and
      // named here rather than silently tolerated.
      const overIndex = ['capability_path_exists'];
      const report = await replay(entry.scenario);
      for (const assertion of report.assertions) {
        if (overIndex.includes(assertion.predicate)) continue;
        expect(
          assertion.support.length,
          `${assertion.id} (${assertion.predicate}) passed with no supporting observation`,
        ).toBeGreaterThan(0);
      }
    });
  },
);
