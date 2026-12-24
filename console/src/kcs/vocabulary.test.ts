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

/** §5's own bullets (`- **Media (KMI):** `name(args)`, …`), keyed by each label's first word. */
function vocabularyOf(spec: string): Record<string, string[]> {
  const section = /^## 5\. [^\n]*\n(.*?)^##/ms.exec(spec)?.[1] ?? '';
  return Object.fromEntries(
    [...section.matchAll(/^- \*\*(\w+)[^\n]*?:\*\*(.*?)(?=^- |^\n)/gms)].map(([, label = '', body = '']) => [
      label.toLowerCase(),
      [...body.matchAll(/`(\w+)\(/g)].map(([, name = '']) => name),
    ]),
  );
}

describe('the §5 vocabulary, against koine', () => {
  it('reads the names out of §5 and nothing else', () => {
    const spec = [
      '## 5. Vocabulary',
      '',
      '- **Media (KMI):** `one(a, b)`,',
      '  `two(a)` (with `expect: reject`).',
      '- **Liveness/timing:** `three(step)`.',
      '',
      'Prose after the list naming `four(a)`.',
      '',
      '### 5.1 Precedence',
      '- **Other:** `five(a)`.',
    ].join('\n');
    expect(vocabularyOf(spec)).toEqual({ media: ['one', 'two'], liveness: ['three'] });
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
    expect(ASSERTION_PLANES).toEqual(vocabularyOf(spec));
  });
});
