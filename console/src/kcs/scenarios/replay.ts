/**
 * How the encoded koine scenarios are replayed — one harness, used by every one of them.
 *
 * Two properties this exists to guarantee, both of which a per-scenario copy would erode:
 *
 * 1. **No network.** The fixtures are handed to the runner directly (`bundledFixtures`) and
 *    the HTTP seam is a function that throws. A scenario whose stand-in went missing would
 *    otherwise fall through to a real `fetch` and either hang a gate or — worse — dial
 *    somebody. The console's premise is that it dials the fabric; a *replay* must dial
 *    nothing at all, and that has to be enforced rather than assumed.
 * 2. **Determinism.** The clock is injected (a fixed ISO stamp) and elapsed time is a
 *    counter, so two runs of the same document produce the same report byte for byte —
 *    which is what makes a report content-addressable (KCS §4.4) and what lets the gate
 *    diff one run against the next.
 *
 * Injuries are how a scenario is shown to *fail*: a conformance document that cannot go red
 * is a demo. Each is a surgical edit to one loaded fixture, applied to a deep copy on the
 * way through, so the bundled fixture on disk is never mutated and the tests stay
 * order-independent.
 */
import { createRegistry } from '@agora/registry';
import type { Json, ScenarioDocument } from '@agora/schemas';

import { bundledFixtures } from '../../fixtures/standins.ts';
import type { ConformanceReport } from '../outcome.ts';
import { runScenario } from '../runner.ts';

/** A surgical edit to one loaded fixture — how a scenario is proved able to go red. */
export type Injury = (document: Json) => void;

/** The fixed transaction time every replay stamps. */
export const REPLAY_NOW = '2026-08-19T00:00:00.000Z';

/**
 * The bundled fixtures, deep-copied on the way through, optionally with one damaged.
 *
 * The copy is not a nicety: the runner hands a fixture to a stand-in that reads it for the
 * length of a run, and an injury applied in place would leak into every later replay in the
 * same process — turning one red test into a cascade nobody could attribute.
 */
export function fixturesWith(injuries: Record<string, Injury> = {}): (path: string) => Promise<Json> {
  const bundled = bundledFixtures();
  return async (path: string): Promise<Json> => {
    const document = JSON.parse(JSON.stringify(await bundled(path))) as Json;
    injuries[path]?.(document);
    return document;
  };
}

/** The HTTP seam a replay is allowed: none. Reaching it at all is the failure. */
function noNetwork(): never {
  throw new Error('a replayed scenario must not dial anybody — its peers are stand-ins');
}

/** Run one encoded scenario against the bundled fixtures, with no network and a fixed clock. */
export async function replay(
  scenario: ScenarioDocument,
  injuries: Record<string, Injury> = {},
): Promise<ConformanceReport> {
  let tick = 0;
  return await runScenario(scenario, {
    registry: createRegistry(),
    fetch: noNetwork,
    fixtures: fixturesWith(injuries),
    now: () => REPLAY_NOW,
    clock: () => (tick += 1),
  });
}

/** The ids of the assertions that did not hold — the first thing a failing test should show. */
export function failedAssertions(report: ConformanceReport): string[] {
  return report.assertions.filter((assertion) => !assertion.ok).map((assertion) => assertion.id);
}

/** The ids of the steps that did not pass, each with why. */
export function failedSteps(report: ConformanceReport): string[] {
  return report.steps
    .filter((step) => step.status !== 'passed')
    .map((step) => `${step.id}: ${step.status} ${step.error ?? ''}`.trim());
}

/** One assertion's stated reason, for a test that wants to name the injury it caught. */
export function verdictOf(report: ConformanceReport, id: string): string {
  return report.assertions.find((assertion) => assertion.id === id)?.detail ?? 'not evaluated';
}

/**
 * Reach into a loaded fixture by path.
 *
 * The injuries are surgical — one field each — so this is cheaper than restating every
 * fixture's shape as a type, and it fails loudly (rather than silently no-op'ing) if a
 * fixture is renamed out from under a test.
 */
export function at(document: Json, ...path: (string | number)[]): Record<string, Json> {
  let current: unknown = document;
  for (const key of path) {
    current = (current as Record<string, unknown>)[key];
    if (current === undefined) throw new Error(`no ${String(key)} in the fixture at ${path.join('.')}`);
  }
  return current as Record<string, Json>;
}
