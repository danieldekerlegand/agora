#!/usr/bin/env node
// check-no-skips.mjs <gate log> — fail when a gate, or a test inside one, did not run.
//
// Hosted CI runs this over the output of the whole gate. A skip is right on a laptop missing a
// toolchain and wrong in CI, where everything is installed, so every skip there must have one of
// the ALLOWED reasons. Each runner's own total is compared with the reasons it printed, and a
// runner with no results at all is a failure: a log this cannot read must not look like a pass.
//
// pytest prints its reasons only when asked: run the gate with PYTEST_ADDOPTS=-rs.

import { readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

/** Skips this repo cannot, or deliberately does not, avoid in CI. */
const ALLOWED = [
  /the \[litellm\] extra is not installed/,
  /the lugh sibling \(.*\) is absent/,
  /could not import 'culturescrape'/,
  /set AGORA_LIVE_VENDOR_TEST=1/,
];

/**
 * vitest prints a count and no reasons. These two are the branches for a host WITHOUT koine, and
 * for a koine that DOES publish a predicate mapping; the opposite of each ran.
 */
const VITEST_SKIPS = 2;

const path = process.argv[2];
if (!path) {
  console.error('usage: check-no-skips.mjs <gate log>');
  process.exit(2);
}

// Colour, and the timestamp a downloaded hosted log puts on each line.
const lines = stripVTControlCharacters(readFileSync(path, 'utf8'))
  .split('\n')
  .map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, '').trimEnd());

const matching = (pattern) => lines.filter((line) => pattern.test(line));
/** The sum of `pattern`'s first capture over every line it matches. */
const total = (pattern, from = lines) =>
  from.reduce((sum, line) => sum + Number(pattern.exec(line)?.[1] ?? 0), 0);

const problems = [];

// Each runner's summary lines. eunit indents its own; common test does not.
const pytest = matching(/^\d+ (passed|failed|skipped|error).* in [\d.]+s/);
const vitest = matching(/^\s*Tests\s+\d+ /);
const cargo = matching(/^test result: /);
const eunit = matching(/^\s+(All \d+ tests passed\.|Failed: \d+\.\s+Skipped: \d+\.\s+Passed: \d+\.)/);
const ct = matching(/\bPassed \d+ tests\.|^All \d+ tests passed\.$/);
for (const [runner, found] of Object.entries({ pytest, vitest, cargo, eunit, 'common test': ct })) {
  if (found.length === 0) problems.push(`no ${runner} results in the log`);
}

// Skips that state a reason: whole gates (and one eunit test, which prints), pytest, common test.
const gates = matching(/SKIPPED — |SKIPPED: |— skipping|: SKIP \(/);
const pytestReasons = matching(/^SKIPPED \[\d+\]/);
const ctReasons = matching(/\{tc_(user|auto)_skip,/);
const stated = [...gates, ...pytestReasons, ...ctReasons];
problems.push(...stated.filter((line) => !ALLOWED.some((reason) => reason.test(line))));

/** Fail when a runner's own count is not the one expected. */
function expectCount(what, actual, expected) {
  if (actual !== expected) problems.push(`${what}: ${actual}, expected ${expected}`);
}
expectCount('pytest tests skipped, against the reasons printed', total(/(\d+) skipped/, pytest), total(/^SKIPPED \[(\d+)\]/));
expectCount('common test cases skipped, against the reasons printed', total(/^Skipped (\d+) /), ctReasons.length);
expectCount('vitest tests skipped', total(/(\d+) skipped/, vitest), VITEST_SKIPS);
expectCount('vitest tests marked todo', total(/(\d+) todo/, vitest), 0);
expectCount('eunit tests skipped', total(/Skipped: (\d+)/, eunit), 0);
expectCount('cargo tests ignored', total(/(\d+) ignored/, cargo), 0);
expectCount('pytest tests xfailed', total(/(\d+) xfailed/, pytest), 0);

if (problems.length > 0) {
  console.error('no-skips: FAIL — not everything ran:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`no-skips: OK — ${stated.length} skip line(s), all on the allow-list`);
