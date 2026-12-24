/**
 * The vocabulary drift gate: `ASSERTION_PLANES` is koine's KCS §5, name for name.
 *
 * This was a count of eighteen, and eighteen was the size of both lists while they differed in two
 * names (koine's finding DR-10). So the comparison reads koine's text, and skips loudly where no
 * koine sibling is checked out.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ASSERTION_PLANES } from './assertions.ts';
import { findKoineScenariosDir, skippedBanner } from './scenarios/koine-prose.ts';

/** The names in `text` written `name(args)`, which is how §5 writes every predicate, once each. */
function callsIn(text: string): string[] {
  return [...new Set([...text.matchAll(/`([\w.-]+)\s*\(/g)].map(([, name = '']) => name))];
}

/**
 * §5's groups, from its bullets (`- **Media (KMI):** `name(args)`, …`), each under the first word
 * of its label, sorted, with its names sorted. A call anywhere in §5 to a name no group lists is an error,
 * so a group written some other way is reported and not skipped. A name written without its
 * parentheses is read as prose, and a call in another group's prose as that group listing it.
 */
function vocabularyOf(spec: string): [group: string, names: string[]][] {
  const section = spec.split(/^(?=## )/m).find((part) => part.startsWith('## 5. ')) ?? '';
  const [list = ''] = section.split(/^(?=### )/m);
  const groups = list.split(/^(?=[-*+] )/m).flatMap((bullet): [string, string[]][] => {
    const [, label, body] = /^- \*\*(\w+)[^\n*]*:\*\*(.*?)(?:\n\n|$)/s.exec(bullet) ?? [];
    return label === undefined || body === undefined
      ? []
      : [[label.toLowerCase(), callsIn(body).sort()]];
  });
  const placed = groups.flatMap(([, names]) => names);
  const stray = callsIn(section).filter((name) => !placed.includes(name));
  if (stray.length > 0) throw new Error(`named in §5 but in no group: ${stray.join(', ')}`);
  return groups.sort();
}

const SPEC = [
  '## 4. Before',
  '- **Other:** `zero(a)`.',
  '## 5. Vocabulary',
  '',
  '- **Media (KMI):** `one(a, b)`,',
  '  `two(a)` (unlike `one(a)`; on `a_field`, `b_field` or `expect: reject`).',
  '- **Liveness/timing:** `three(step)`.',
  '',
  'A `scenario` sets `kcs_version`; prose may name `one(a)` again.',
  '- a run is `n` steps',
  '',
  '### 5.1 Precedence',
  '- a clause about `three(step)`, and `not_ours`, which §5 does not name',
  '',
  '## 6. After',
  '- **Other:** `four(a)`.',
].join('\n');

describe('the §5 vocabulary, against koine', () => {
  it('reads the names out of §5 and nothing else', () => {
    expect(vocabularyOf(SPEC)).toEqual([
      ['liveness', ['three']],
      ['media', ['one', 'two']],
    ]);
  });

  it.each([
    ['a second group with the same first word', '- **Media/training:** `extra(a)`.\n'],
    ['a colon outside the bold', '- **Fresh**: `extra(a)`.\n'],
    ['a dash for the colon', '- **Fresh** — `extra(a)`.\n'],
    ['a plain label', '- Fresh: `extra(a)`.\n'],
    ['a linked label', '- **[Fresh](x.md):** `extra(a)`.\n'],
    ['another bullet mark', '* **Fresh:** `extra(a)`.\n'],
    ['prose after the list', '\nAlso `extra(a)`.\n'],
    ['a subsection', '\n### 5.0 More\n- **Fresh:** `extra(a)`.\n'],
    ['a spaced call', '- **Fresh:** `extra (a)`.\n'],
    ['a hyphenated name', '- **Fresh:** `extra-name(a)`.\n'],
  ])('never overlooks a predicate added as %s', (_how, added) => {
    const read = (): unknown => vocabularyOf(SPEC.replace('- **Liveness', `${added}- **Liveness`));
    let result: unknown;
    try {
      result = read();
    } catch {
      return; // refused, which fails the gate below as surely as a different list does
    }
    expect(result).not.toEqual(vocabularyOf(SPEC));
  });

  it('declares exactly the predicates koine names, in koine’s groups', () => {
    const scenarios = findKoineScenariosDir();
    if (scenarios === undefined) {
      console.warn(
        skippedBanner(
          'koine KCS §5 vocabulary gate',
          'ASSERTION_PLANES was NOT compared to koine, so a predicate koine added or renamed ' +
            'would not be noticed.',
        ),
      );
      return;
    }
    const spec = readFileSync(join(scenarios, '..', 'specs', 'conformance-scenario.md'), 'utf8');
    expect(
      Object.entries(ASSERTION_PLANES)
        .map(([group, names]) => [group, [...names].sort()])
        .sort(),
    ).toEqual(vocabularyOf(spec));
  });
});
