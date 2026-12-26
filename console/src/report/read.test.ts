import { describe, expect, it } from 'vitest';

import { amount, phrase, reasonOf } from './read.ts';

describe('what an id says', () => {
  it.each([
    ['kcs:mint-claim-offline', 'Mint claim offline'],
    ['domain-a-recorded-the-firewall-as-based-on', 'Domain A recorded the firewall as based_on'],
    ['the-second-authority-emitted-based-on-instead', 'The second authority emitted based_on instead'],
    ['domain-bs-claim-stayed-in-domain-bs-world', 'Domain B’s claim stayed in domain B’s world'],
    ['the-base-models-own-license-refuses-the-cloud', 'The base model’s own license refuses the cloud'],
    // Here the same words are English, not the relation.
    ['the-voice-model-is-based-on-its-checkpoint', 'The voice model is based on its checkpoint'],
    ['the-finetuned-vlm-is-composable', 'The finetuned VLM is composable'],
  ])('%s', (id, said) => {
    expect(phrase(id)).toBe(said);
  });
});

describe('why a check is made', () => {
  it('puts the reason before the reference its author opened with', () => {
    expect(reasonOf('Step 3 held — a machine claim must be attributable')).toEqual({
      why: 'A machine claim must be attributable',
      from: 'Step 3 held',
    });
  });

  it('leaves a sentence with a dash of its own as it is', () => {
    const title = 'A zero ceiling was honored — projected and actual (KCB §5)';
    expect(reasonOf(title)).toEqual({ why: title });
  });
});

it('says one unit of a unit', () => {
  expect(amount(1, 'budget_units')).toBe('1 budget unit');
  expect(amount(0, 'budget_units')).toBe('0 budget units');
});
