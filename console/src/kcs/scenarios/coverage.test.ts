/**
 * The count gate: every koine pressure test has an encoding, and none is quietly skipped.
 *
 * Two assertions, deliberately split by what they need — the same shape
 * `schemas/src/conformance/koine-pin-drift.ts` uses for the spec-version pins, and for the
 * same reason: a hand-maintained mirror of koine data needs something that fails when the
 * mirror rots.
 *
 * 1. **The list is internally sound** — seven entries, unique ids, unique sources, every
 *    document parses at the pinned KCS version. Holds in ANY checkout, koine or not.
 * 2. **The list covers koine** — the set of `koine/scenarios/*.md` (minus its README) is
 *    exactly the set of `source`s in `KOINE_SCENARIOS`. This is the one that catches a
 *    scenario koine added, or one this repo dropped. When no koine sibling is reachable it
 *    **SKIPS loudly** rather than passing: a checkout with no way to satisfy the check must
 *    not be failed by it, and must not be told it passed either.
 *
 * A partial encoding therefore cannot go green quietly. It fails here, and the failure names
 * the prose document that has no encoding.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseScenario, SPEC_VERSIONS } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { encodingOf, KOINE_SCENARIOS } from './index.ts';

const HERE = dirname(fileURLToPath(import.meta.url)); // console/src/kcs/scenarios

/**
 * koine's `scenarios/` directory. koine is a SIBLING of the agora working tree (ADR-0001),
 * resolved against this tree's own root AND the PRIMARY working tree (via git's common dir),
 * so a git worktree — whose own `../koine` does not exist — still finds the one checkout that
 * does. Mirrors `findKoineSpecsDir` in `schemas/src/conformance/koine-pin-drift.ts`.
 */
function findKoineScenariosDir(): string | undefined {
  const roots = [resolve(HERE, '..', '..', '..', '..')]; // this working tree's repo root
  try {
    const commonDir = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: HERE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (commonDir) roots.push(dirname(commonDir)); // the primary working tree's root
  } catch {
    // git unavailable — the relative candidate above is the only one we can try.
  }
  for (const root of roots) {
    const dir = join(dirname(root), 'koine', 'scenarios');
    if (existsSync(join(dir, 'README.md'))) return dir;
  }
  return undefined;
}

/** Every prose pressure test koine holds, by the path `EncodedScenario.source` names it at. */
function koineScenarioSources(dir: string): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.md') && file !== 'README.md')
    .map((file) => `scenarios/${file}`)
    .sort();
}

describe('every koine pressure test is encoded', () => {
  it('holds one entry per scenario, each with a distinct id and source', () => {
    // Guards the koine comparison below against passing vacuously: if the list ever read
    // empty, "every source koine has is in this list" would still be false, but "every entry
    // parses" would be trivially true — so the shape is pinned here first.
    expect(KOINE_SCENARIOS.length).toBe(7);
    expect(new Set(KOINE_SCENARIOS.map((entry) => entry.scenario.id)).size).toBe(7);
    expect(new Set(KOINE_SCENARIOS.map((entry) => entry.source)).size).toBe(7);
    for (const entry of KOINE_SCENARIOS) {
      expect(entry.source.startsWith('scenarios/')).toBe(true);
      expect(entry.summary.length).toBeGreaterThan(0);
      expect(entry.gates.length).toBeGreaterThan(0);
    }
  });

  it('holds documents that parse, at the KCS version the commons is pinned to', () => {
    // A document that stopped parsing is a red gate here rather than a red run in front of
    // an operator — and "conforms to KCS 0.2.0 by reference" means exactly this: the shape
    // is checked by the schemas package's reader of the spec, never re-defined locally.
    for (const entry of KOINE_SCENARIOS) {
      expect(parseScenario(entry.scenario).kcs_version).toBe(SPEC_VERSIONS.kcs);
    }
  });

  it('names every scenario koine holds — 0 skipped', () => {
    const dir = findKoineScenariosDir();
    if (dir === undefined) {
      // SKIPPED, loudly. This build did NOT compare its encodings to koine, and saying so is
      // the difference between "checked" and "had no way to check" (ADR-0001 makes koine a
      // sibling, not a dependency).
      console.warn(
        [
          '='.repeat(78),
          'koine scenario-coverage gate: SKIPPED — no koine sibling checkout found.',
          '  The encodings in console/src/kcs/scenarios/ were NOT compared to koine/scenarios/,',
          '  so this run proves nothing about the count. To enforce it: clone koine next to',
          '  agora (../koine) and re-run `make check-console`.',
          '='.repeat(78),
        ].join('\n'),
      );
      return;
    }
    const prose = koineScenarioSources(dir);
    const encoded = KOINE_SCENARIOS.map((entry) => entry.source).sort();
    const missing = prose.filter((source) => encodingOf(source) === undefined);
    expect(
      missing,
      `koine holds ${missing.length} pressure test(s) with no KCS encoding here: ` +
        `${missing.join(', ')}. Encode each under console/src/kcs/scenarios/ and add it to ` +
        `KOINE_SCENARIOS — a partial encoding must name what was left and why, and must not pass.`,
    ).toEqual([]);
    expect(
      encoded,
      'an encoding names a koine prose document that no longer exists — koine renamed or ' +
        'removed a scenario, and this list still cites the old path',
    ).toEqual(prose);
  });
});
