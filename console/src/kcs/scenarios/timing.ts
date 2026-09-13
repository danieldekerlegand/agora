/**
 * What the encoded suite COSTS — measured, not asserted.
 *
 * KCS §4.4 makes a report an artifact; nothing in the spec says how long producing one may
 * take. That is a runtime concern, and it is this repo's to answer, because it decides
 * whether the encoded pressure tests sit in the default gate or behind a flag. A suite behind
 * a flag is prose again with extra steps: it runs when somebody remembers, which is the
 * failure mode the whole tasklist exists to end.
 *
 * So the cost is measured on every run rather than claimed once in a README. The clock here
 * is the REAL one (`performance.now`) and is deliberately not the run's own: a replay's
 * internal clock is an injected counter so the report is reproducible (see `replay.ts`), and
 * a measurement taken with that counter would report ticks, not milliseconds.
 *
 * The budget below is a ceiling with room in it, not a benchmark. What it is defending is a
 * single property — that nobody is ever tempted to move this suite out of `make check` — so
 * it is set well above the observed cost and fails only on a change that alters the order of
 * magnitude (a replay that started dialling, a fixture that grew a megabyte, an assertion
 * that went quadratic over the log).
 *
 * Observed on the authoring machine (Apple silicon, Node 22, one sequential pass over all
 * thirteen): **~15 ms total** warm, ~90 ms on a cold or loaded process, no single scenario
 * above ~5 ms. The whole suite costs less than the time vitest spends starting up. The budget is
 * 2 s — ~20x the worst run observed, which is the slack a shared CI runner deserves before
 * anybody is tempted to treat this number as a cost worth cutting.
 */
import type { ScenarioDocument } from '@agora/schemas';

import { KOINE_SCENARIOS } from './index.ts';
import { replay } from './replay.ts';

/**
 * The ceiling for ONE sequential pass over every encoded scenario.
 *
 * Sequential on purpose: it is the number that answers "may this live in the default gate?",
 * and a parallel figure would answer it with the machine's core count rather than with the
 * suite's cost.
 */
export const REPLAY_BUDGET_MS = 2_000;

/** What one scenario cost to replay, in real milliseconds. */
export interface ReplayTiming {
  id: string;
  /** The koine prose this replays — the thing the cost buys. */
  source: string;
  ms: number;
  /** Every replay must still be green; a fast red run is not a measurement of anything. */
  green: boolean;
}

/** Replay one scenario and record what it cost. */
export async function timeReplay(scenario: ScenarioDocument): Promise<{ ms: number; green: boolean }> {
  const started = performance.now();
  const report = await replay(scenario);
  return { ms: performance.now() - started, green: report.green };
}

/** One sequential pass over the whole encoded suite, timed per scenario. */
export async function timeSuite(): Promise<ReplayTiming[]> {
  const timings: ReplayTiming[] = [];
  for (const entry of KOINE_SCENARIOS) {
    const { ms, green } = await timeReplay(entry.scenario);
    timings.push({ id: entry.scenario.id, source: entry.source, ms, green });
  }
  return timings;
}

/** The total, which is what the budget is stated against. */
export function totalMs(timings: readonly ReplayTiming[]): number {
  return timings.reduce((sum, timing) => sum + timing.ms, 0);
}

/**
 * The recorded cost, as a table a gate run prints.
 *
 * Printed on a GREEN run as well as a red one — a number nobody sees until the day it is
 * exceeded is not a record, it is a tripwire, and the point is that the trend is visible
 * while there is still slack to spend.
 */
export function formatTimings(timings: readonly ReplayTiming[]): string {
  const width = Math.max(...timings.map((timing) => timing.id.length));
  const rows = timings.map(
    (timing) => `  ${timing.id.padEnd(width)}  ${timing.ms.toFixed(1).padStart(7)} ms`,
  );
  return [
    `KCS replay cost — ${timings.length} scenarios, one sequential pass, no network:`,
    ...rows,
    `  ${'TOTAL'.padEnd(width)}  ${totalMs(timings).toFixed(1).padStart(7)} ms ` +
      `(budget ${REPLAY_BUDGET_MS} ms)`,
  ].join('\n');
}
