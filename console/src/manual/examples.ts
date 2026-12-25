/**
 * Requests to start from: the ones the scenarios on offer already make.
 *
 * The composer prefills nothing by itself, because a skeleton payload is a guess at what an
 * operator meant (`catalogue.ts`). These are not guesses. Each is a call an authored scenario
 * makes, to a capability in the catalogue, and it is only filled in when somebody picks it.
 */
import type { LibraryEntry } from '../scenarios/library.ts';
import { describePort, fieldsFor, type CataloguedProvider } from './catalogue.ts';

/** What the form starts from. */
export interface Draft {
  provider: string;
  /** The capability's position among its provider's, since two may share a name. */
  capability: number;
  /** One text for each input field, in the form's order. */
  texts: string[];
  budget: string;
}

export interface Example extends Draft {
  key: string;
  name: string;
  /** The step that makes it, and the scenario that step is in. */
  step: string;
  scenario: string;
}

export function examplesFrom(
  library: readonly LibraryEntry[],
  providers: readonly CataloguedProvider[],
): Example[] {
  const found = new Map<string, Example>();
  for (const { scenario } of library) {
    for (const step of [...(scenario.setup ?? []), ...scenario.steps]) {
      // A call that is meant to be refused shows how a rule holds, not how a capability is used.
      if (step.kind !== 'invoke' || step.expect === 'reject') continue;
      const provider = providers.find((each) => each.identity === step.participant);
      const position =
        provider?.capabilities.findIndex((each) => each.name === step.capability) ?? -1;
      const capability = provider?.capabilities[position];
      if (provider === undefined || capability === undefined) continue;
      const texts = fieldsFor(capability).map(() => '');
      const fits = (step.inputs ?? []).every((input) => {
        const at = capability.inputs.findIndex(
          (port, index) => texts[index] === '' && describePort(port) === describePort(input.port),
        );
        const text = input.ref ?? JSON.stringify(input.value, null, 2);
        // `${step.path}` stands for an answer that nothing here has asked for.
        if (at < 0 || text === undefined || text.includes('${')) return false;
        texts[at] = text;
        return true;
      });
      const key = JSON.stringify([provider.identity, position, texts]);
      if (!fits || texts.every((text) => text === '') || found.has(key)) continue;
      found.set(key, {
        key,
        provider: provider.identity,
        capability: position,
        name: capability.name,
        texts,
        budget: step.budget_units === undefined ? '' : `${step.budget_units}`,
        step: step.id,
        scenario: scenario.title,
      });
    }
  }
  return [...found.values()];
}
