import { describe, expect, it } from 'vitest';

import { createRegistry } from '@agora/registry';

import { bundledStandins } from '../fixtures/standins.ts';
import { SCENARIO_LIBRARY } from '../scenarios/library.ts';
import { catalogue } from './catalogue.ts';
import { examplesFrom } from './examples.ts';

describe('requests to start from', () => {
  const providers = catalogue({ registry: createRegistry(), standins: bundledStandins() });
  const examples = examplesFrom(SCENARIO_LIBRARY, providers);

  it('offers calls the scenarios make, to capabilities that are in the catalogue', () => {
    expect(examples.length).toBeGreaterThan(0);
    for (const example of examples) {
      const provider = providers.find((each) => each.identity === example.provider);
      expect(provider?.capabilities[example.capability]?.name).toBe(example.name);
      expect(SCENARIO_LIBRARY.some((each) => each.scenario.title === example.scenario)).toBe(true);
    }
  });

  it('offers none that waits on another answer, and none twice', () => {
    expect(examples.flatMap((each) => each.texts).filter((text) => text.includes('${'))).toEqual([]);
    expect(new Set(examples.map((each) => each.key)).size).toBe(examples.length);
  });

  it('offers nothing when no provider in them is known', () => {
    expect(examplesFrom(SCENARIO_LIBRARY, [])).toEqual([]);
  });
});
