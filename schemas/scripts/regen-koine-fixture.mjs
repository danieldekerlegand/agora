// Regenerate the koine relation-registry test fixture from the koine sibling checkout.
//
// The registry is DATA and data lives in koine (ADR-0001: koine specifies, agora implements);
// agora holds the tooling, not a copy. A second AUTHORED copy of the registry is how the
// registry forks, so the snapshot under schemas/src/fixtures/koine-registry/ is DERIVED from
// koine — never hand-edited. This script is that derivation, and it is the only supported way
// to refresh the fixture.
//
// It (re)writes, verbatim from koine:
//   - src/fixtures/koine-registry.ts                     — every vocabulary TSV koine publishes,
//                                                          machine-emitted as one literal each
//   - src/fixtures/koine-registry/predicate-mapping.json — koine's bridge mappings, byte-for-byte,
//                                                          ONLY while koine still publishes them
//
// The vocabulary is koine's CONTRACT and is always published; the bridge mappings are deployment
// instance data and koine has moved them out. So the checkout is recognised by `relations.tsv`,
// and a missing `predicate-mapping.json` leaves the committed copy alone as a bundled SAMPLE
// rather than aborting the whole regeneration — the same split koine-fixture-drift.test.ts makes.
// Recognising the checkout by a file koine may retire turned "koine moved that file out" into
// "koine is not checked out", which are different failures and which left the TSVs unrefreshable.
//
//   node schemas/scripts/regen-koine-fixture.mjs          rewrite the fixture from koine
//   node schemas/scripts/regen-koine-fixture.mjs --check   verify-only: exit 1 if the committed
//                                                          fixture differs from koine, else 0
//
// Wired as `npm run -w @agora/schemas regen:koine-fixture[:check]`.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)); // schemas/scripts
const SCHEMAS_DIR = resolve(HERE, '..'); // schemas
const FIXTURE_JSON = join(SCHEMAS_DIR, 'src', 'fixtures', 'koine-registry', 'predicate-mapping.json');
const FIXTURE_TS = join(SCHEMAS_DIR, 'src', 'fixtures', 'koine-registry.ts');

// The vocabulary TSVs, in the order the loader fetches them: core first, then the domains in
// filename order. The domains are DISCOVERED from koine's own `registry/relations/` directory
// rather than listed here, because a hard-coded list silently under-snapshots: koine published
// `relations/eval.tsv` and the fixture went on mirroring four files and passing its own drift
// gate, which compares only what the fixture declares. The loader cannot
// discover them over HTTP, so a new domain file also needs a line in `vocabulary.domains`
// (`relation-registry.ts`); koine-fixture-drift.test.ts fails until it has one.
//
// `const` is the TS binding the fixture emits, derived from the file's basename
// (`cinematography.tsv` → `CINEMATOGRAPHY_RELATIONS`); `koinePath` / `registryPath` are the paths
// within koine's `registry/` and the fixture's declared `path`, which the loader keys on.
const CORE = {
  const: 'CORE_RELATIONS',
  koinePath: 'relations.tsv',
  registryPath: 'registry/relations.tsv',
};

function vocabularyFiles(koineDir) {
  const domains = readdirSync(join(koineDir, 'relations'))
    .filter((name) => name.endsWith('.tsv'))
    .sort();
  return [
    CORE,
    ...domains.map((name) => ({
      const: `${basename(name, '.tsv').toUpperCase().replace(/[^A-Z0-9]/g, '_')}_RELATIONS`,
      koinePath: `relations/${name}`,
      registryPath: `registry/relations/${name}`,
    })),
  ];
}

/**
 * koine's canonical `registry/` directory — the source this fixture is generated from. koine is
 * a SIBLING of the agora working tree (`../koine`, ADR-0001). It is resolved against the PRIMARY
 * working tree (via git's common dir) as well as this tree's own parent, so a git worktree —
 * whose own `../koine` does not exist — still finds the one checkout that does. Returns null when
 * no koine checkout is reachable, so callers can fail loudly rather than silently no-op.
 *
 * Recognised by `relations.tsv`, the relation VOCABULARY koine always publishes — never by a file
 * koine may retire. Mirrors `koineRegistryDir` in koine-fixture-drift.test.ts.
 */
function findKoineRegistryDir() {
  const roots = [resolve(SCHEMAS_DIR, '..')]; // this working tree's repo root
  try {
    const commonDir = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: SCHEMAS_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (commonDir) roots.push(dirname(commonDir)); // the primary working tree's root
  } catch {
    // git unavailable — the relative candidate above is the only one we can try.
  }
  for (const root of roots) {
    const dir = join(dirname(root), 'koine', 'registry');
    if (existsSync(join(dir, 'relations.tsv'))) return dir;
  }
  return null;
}

/** Escape a TSV blob so it is safe inside a `...` template literal. */
function asTemplateLiteral(text) {
  const escaped = text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return `\`${escaped}\``;
}

/** The full text of the generated koine-registry.ts, given koine's TSVs keyed by const name. */
function renderFixtureTs(vocabulary, tsvByConst) {
  const literals = vocabulary
    .map((v) => `const ${v.const} = ${asTemplateLiteral(tsvByConst[v.const])};\n`)
    .join('\n');
  const entries = vocabulary
    .map((v) => `  { path: '${v.registryPath}', text: ${v.const} },`)
    .join('\n');
  return `/**
 * A snapshot of the real koine relation registry, for tests only.
 *
 * GENERATED — do not edit by hand. Regenerated verbatim from the koine sibling checkout by
 * \`schemas/scripts/regen-koine-fixture.mjs\` (\`npm run -w @agora/schemas regen:koine-fixture\`).
 * That regenerator is the ONLY supported way to refresh this fixture: a second AUTHORED copy of
 * the registry is how the registry forks (ADR-0001 — koine specifies, agora implements; agora
 * holds the tooling, not a copy), so the snapshot is derived from koine and never pasted in.
 *
 * The vocabulary lives in koine and is fetched over the wire (\`relation-registry.ts\`);
 * nothing in \`@agora/schemas\`'s library surface reads what is here, and this module is exported
 * as \`@agora/schemas/fixtures\` (never from \`./index.ts\`) so it cannot become the vendored second
 * copy the registry exists to prevent. It is here because the validator has to be tested against
 * the *real* registry — a hand-written sample proves only that the validator accepts hand-written
 * samples.
 *
 * To refresh after a koine bump: run the regenerator. \`--check\` mode (\`npm run -w @agora/schemas
 * regen:koine-fixture:check\`) fails when the committed snapshot has drifted from koine.
 */
import mapping from './koine-registry/predicate-mapping.json' with { type: 'json' };
import type { VocabularyFile } from '../registry-schema.ts';

/** A sample bridge mapping: koine's last published one with one project renamed, typed as unknown. */
export const KOINE_PREDICATE_MAPPING: unknown = mapping;

${literals}
/** The vocabulary files, core first — the order the loader fetches them in. */
export const KOINE_VOCABULARY: readonly VocabularyFile[] = [
${entries}
];
`;
}

function main() {
  const check = process.argv.includes('--check');
  const koineDir = findKoineRegistryDir();
  if (!koineDir) {
    console.error(
      'koine sibling checkout not found: expected `koine/registry/relations.tsv` beside the ' +
        'agora working tree (../koine, ADR-0001). Clone koine next to agora, then re-run.',
    );
    process.exit(2);
  }

  // Retired upstream ⇒ no upstream to derive from. The committed copy stays put as a bundled
  // SAMPLE (koine-fixture-drift.test.ts asserts that same split from the other side) and the
  // vocabulary — which koine does still publish — is refreshed regardless.
  const koineMappingPath = join(koineDir, 'predicate-mapping.json');
  const koineJson = existsSync(koineMappingPath) ? readFileSync(koineMappingPath) : null;
  const vocabulary = vocabularyFiles(koineDir);
  const tsvByConst = {};
  for (const v of vocabulary) {
    tsvByConst[v.const] = readFileSync(join(koineDir, v.koinePath), 'utf8');
  }
  const fixtureTs = renderFixtureTs(vocabulary, tsvByConst);

  if (check) {
    const drifted = [];
    if (koineJson !== null && (!existsSync(FIXTURE_JSON) || !readFileSync(FIXTURE_JSON).equals(koineJson))) {
      drifted.push('src/fixtures/koine-registry/predicate-mapping.json');
    }
    if (!existsSync(FIXTURE_TS) || readFileSync(FIXTURE_TS, 'utf8') !== fixtureTs) {
      drifted.push('src/fixtures/koine-registry.ts');
    }
    if (drifted.length > 0) {
      console.error(
        `koine fixture is stale — regenerate it (npm run -w @agora/schemas regen:koine-fixture):\n  ${drifted.join('\n  ')}`,
      );
      process.exit(1);
    }
    console.log('koine fixture is up to date with koine/registry/.');
    return;
  }

  if (koineJson !== null) writeFileSync(FIXTURE_JSON, koineJson);
  writeFileSync(FIXTURE_TS, fixtureTs);
  console.log(
    `Regenerated the koine fixture from ${koineDir}` +
      (koineJson === null
        ? ' (vocabulary only — koine no longer publishes predicate-mapping.json, so the ' +
          'committed copy stays as a bundled sample).'
        : '.'),
  );
}

main();
