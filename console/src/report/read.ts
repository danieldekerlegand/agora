/**
 * A finished run, arranged for reading: what the console did, in order, and what each act left
 * in the log. The report and its map both read this, so they cannot number a step differently.
 */
import type { ScenarioDocument } from '@agora/schemas';

import type { ConformanceReport, StepOutcome } from '../kcs/outcome.ts';
import type { Observation } from '../kcs/log.ts';

/** One thing the console did. Checks are not acts: they read the log and dial nobody. */
export interface Act {
  number: number;
  step: StepOutcome;
  /** Who was asked. The console itself, where it answered out of its own index. */
  who: string;
  recorded: Observation[];
}

export const CONSOLE = 'agora:agent:console';

export function actsOf(
  report: Pick<ConformanceReport, 'steps' | 'observations'>,
  scenario: ScenarioDocument,
): Act[] {
  const asked = new Map(
    [...(scenario.setup ?? []), ...scenario.steps, ...(scenario.teardown ?? [])].map((step) => [
      step.id,
      'participant' in step ? step.participant : CONSOLE,
    ]),
  );
  return report.steps
    .filter((step) => step.kind !== 'assert')
    .map((step, index) => ({
      number: index + 1,
      step,
      who: asked.get(step.id) ?? CONSOLE,
      recorded: report.observations.filter((entry) => entry.step === step.id),
    }));
}

/** Where something stands, in the four ways the page tells apart. */
export type Standing = 'pass' | 'refused' | 'fail' | 'skipped';

/** A refusal the scenario asked for is a pass, and still worth telling from an answer. */
export function standingOf(step: StepOutcome): Standing {
  if (step.status === 'skipped') return 'skipped';
  if (step.status === 'failed') return 'fail';
  return step.refused === undefined ? 'pass' : 'refused';
}

/** What became of a step, in a few words. */
export function outcomeOf(step: StepOutcome): string {
  switch (standingOf(step)) {
    case 'pass':
      return 'answered';
    case 'refused':
      return `refused ${step.refused?.status ?? ''}, as expected`;
    case 'skipped':
      return 'not asked';
    case 'fail':
      return step.refused === undefined ? 'failed' : `refused ${step.refused.status}`;
  }
}

/** An id as a phrase: `mint-claim-offline` is what its author called it, minus the hyphens. */
export function phrase(id: string): string {
  const words = id.replace(/^kcs:/, '').replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The unit an amount was stated in, which is never converted. */
export function unit(currency: string): string {
  return currency.replaceAll('_', ' ');
}
