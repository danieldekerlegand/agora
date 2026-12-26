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
  let words = id.replace(/^kcs:/, '').replaceAll('-', ' ');
  for (const [lost, said] of LOST) words = words.replace(lost, said);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What an id cannot spell: capitals, apostrophes, and a relation's name where it is one. */
const LOST: readonly (readonly [RegExp, (found: string) => string])[] = [
  [/\b(kcb|kgp|kmi|kinp|otio|vlm|gpu|cas|sfx|id)\b/g, (found) => found.toUpperCase()],
  [/\bids\b/g, () => 'IDs'],
  [/\blora\b/g, () => 'LoRA'],
  [/\b(domain|job) ([ab])s\b/g, (found) => `${found.slice(0, -2)}${found.slice(-2, -1).toUpperCase()}’s`],
  [/\b(domain|job) [ab]\b/g, (found) => found.slice(0, -1) + found.slice(-1).toUpperCase()],
  [/\b(model|master|asset|subscriber)s (?=own|keeps|license|cached|world)/g, (found) => `${found.trim().slice(0, -1)}’s `],
  [/\bauthorities entries\b/g, () => 'authorities’ entries'],
  [/\bre (judged|routable)\b/g, (found) => found.replace(' ', '-')],
  [/(?<=\b(emitted|firewall as|refused) )(same as|based on)\b/g, (found) => found.replace(' ', '_')],
];

/**
 * Why a check is made, and where that is written. An author who opens with a reference
 * (`Step 3 held — …`) has said two things, and the reader wants the second one first.
 */
export function reasonOf(title: string): { why: string; from?: string } {
  const [, from, why] = /^([^—]{1,48}?) — (.+)$/s.exec(title) ?? [];
  if (from === undefined || why === undefined || !/\d|^Delta /.test(from)) return { why: title };
  return { why: why.charAt(0).toUpperCase() + why.slice(1), from };
}

/** A sentence of evidence as a person reads it. The log keeps the unit as it was stated. */
export function plain(detail: string): string {
  return detail.replaceAll('budget_units', 'budget units');
}

/** An amount in the unit it was stated in. */
export function amount(units: number, currency: string): string {
  return `${units} ${units === 1 ? unit(currency).replace(/s$/, '') : unit(currency)}`;
}

/** The unit an amount was stated in, which is never converted. */
export function unit(currency: string): string {
  return currency.replaceAll('_', ' ');
}
