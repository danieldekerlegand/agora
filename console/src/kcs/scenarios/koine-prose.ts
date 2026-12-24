/**
 * Where koine's prose lives, and how this tree reads it — **read-only, always**.
 *
 * Three gates need the same lookup: the count gate (`coverage.test.ts`, every prose document
 * has an encoding), the vocabulary gate (`../vocabulary.test.ts`, the assertion list is koine's §5)
 * and the citation gate (`invariants.test.ts`, every load-bearing claim still points at text koine
 * actually holds). One copy, because a second is how they quietly start disagreeing about which
 * checkout they compared against.
 *
 * ADR-0001 makes koine a **sibling**, not a dependency: it may simply not be there. All
 * three therefore skip loudly rather than fail when it is absent, and none ever opens a
 * koine file for anything but reading — the prose is the source of truth, and this repo's
 * half of KCS §6 is the encoding, never an edit to the thing it encodes.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)); // console/src/kcs/scenarios

/**
 * koine's `scenarios/` directory, resolved against this tree's own root AND the PRIMARY
 * working tree (via git's common dir) — so a git worktree, whose own `../koine` does not
 * exist, still finds the one checkout that does. Mirrors `findKoineSpecsDir` in
 * `schemas/src/conformance/koine-pin-drift.ts`.
 */
export function findKoineScenariosDir(): string | undefined {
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

/**
 * One prose document, by the koine-relative path an encoding cites it at
 * (`scenarios/e2e-….md`), or `undefined` when the file is not there.
 */
export function readKoineProse(dir: string, source: string): string | undefined {
  const file = join(dir, source.replace(/^scenarios\//, ''));
  if (!existsSync(file)) return undefined;
  return readFileSync(file, 'utf8');
}

/** The banner a skipped koine gate prints — a skip nobody notices is a silent pass. */
export function skippedBanner(gate: string, consequence: string): string {
  return [
    '='.repeat(78),
    `${gate}: SKIPPED — no koine sibling checkout found.`,
    `  ${consequence}`,
    '  To enforce it: clone koine next to agora (../koine) and re-run `make check-console`.',
    '='.repeat(78),
  ].join('\n');
}
