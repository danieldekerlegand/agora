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

/** `name(args)`: how §5 writes a predicate, anywhere. */
const CALL = /`([\w.-]+)\s*\(/g;
/** The same, or a bare `name` standing as an item of a group's list rather than in its prose. */
const LISTED = /`([\w.-]+)\s*\(|(?<=^\s*|,\s+)`([\w.-]+)`/g;

function namesIn(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map(([, called, bare]) => called ?? bare ?? '');
}

/**
 * §5's groups, from its bullets (`- **Media (KMI):** `name(args)`, …`), each under the first word
 * of its label, with its names sorted. A bullet of any other shape is an error, and so is a call
 * in §5 or its subsections to a name no group lists: skipping either would hide a difference.
 * A name §5 does not write as code is not seen.
 */
function vocabularyOf(spec: string): [group: string, names: string[]][] {
  const section = spec.split(/^(?=## )/m).find((part) => part.startsWith('## 5. ')) ?? '';
  const [list = ''] = section.split(/^(?=### )/m);
  const groups = list
    .split(/^(?=[-*+] )/m)
    .slice(1)
    .map((bullet): [string, string[]] => {
      const [, label, body] = /^- \*\*(\w+)[^\n*]*:\*\*(.*?)(?:\n\n|$)/s.exec(bullet) ?? [];
      if (label === undefined || body === undefined) throw new Error(`unreadable group: ${bullet}`);
      return [label.toLowerCase(), namesIn(body, LISTED).sort()];
    });
  const placed = groups.flatMap(([, names]) => names);
  const stray = namesIn(section, CALL).filter((name) => !placed.includes(name));
  if (stray.length > 0) throw new Error(`named in §5 but in no group: ${stray.join(', ')}`);
  return groups;
}

const SPEC = [
  '## 4. Before',
  '- **Other:** `zero(a)`.',
  '## 5. Vocabulary',
  '',
  '- **Media (KMI):** `one(a, b)`,',
  '  `two(a)` (on `a_field`, or with `expect: reject`, on a `fetch`).',
  '- **Liveness/timing:** `three(step)`.',
  '',
  'A `scenario` sets `kcs_version`; prose may name `one(a)` again.',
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
      ['media', ['one', 'two']],
      ['liveness', ['three']],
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
    ['a name with no arguments', '- **Fresh:** `extra`.\n'],
    ['a bare name late in a list', '- **Fresh:** `one(a)`, `extra`.\n'],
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
      Object.entries(ASSERTION_PLANES).map(([group, names]) => [group, [...names].sort()]),
    ).toEqual(vocabularyOf(spec));
  });
});
