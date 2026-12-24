#!/usr/bin/env node
/**
 * The live run written down — a committed artifact koine's ratification gates can cite.
 *
 * `run.ts` opens the connections and `summary.ts` says how much of the run was real. Neither
 * leaves anything behind, and a result that exists only in a terminal is not evidence: koine's
 * gate promotes `candidate → ratified` on the **machine-replayable** pass of a pressure test,
 * and what it can cite has to be a file, at a path, that says which participants listened,
 * which were delta-N recordings, what each scenario concluded, and how to produce it again.
 *
 * Per ADR-0001 the flow is one-way. agora runs the suite and writes this file; koine reads it
 * and records the result. **Nothing here writes to koine** — {@link EVIDENCE_PATH} is resolved
 * from this module's own location and asserted to sit inside the console package, so a
 * regeneration cannot reach a sibling checkout even by accident. Evidence flows back by being
 * citable, not by being pushed.
 *
 * ## Stale is a state a reader must be able to detect
 *
 * So the artifact is **content-addressed** over what it observed and **regenerable by one
 * committed command**:
 *
 *     node console/src/live/evidence.ts            # regenerate
 *     node console/src/live/evidence.ts --check     # fail if the committed file is stale
 *
 * The address covers everything the run concluded and excludes `generated_at` — the same split
 * `kcs/archive.ts` makes for a report, and for the same reason: two runs that observed the same
 * fabric are the same evidence, and that they happened an hour apart is not a difference in
 * what was seen. So a stale file is not "an old timestamp" (which proves nothing either way);
 * it is a file whose `evidence_id` no longer matches what the suite does today, and `--check`
 * is what says so. The check runs in the console's gate (`evidence.test.ts`), which is what
 * keeps the committed result current rather than merely committed.
 */
import process from 'node:process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { canonicalJson, SPEC_VERSIONS, type Json } from '@agora/schemas';

import { contentAddress } from '../kcs/archive.ts';
import { KOINE_SCENARIOS } from '../kcs/scenarios/index.ts';
import type { FixtureLoader } from '../kcs/standin.ts';
import {
  percent,
  runLiveSuite,
  type LiveCoverage,
  type LiveScenarioSummary,
  type LiveSuiteSummary,
  type LiveVerdict,
} from './summary.ts';

/** `console/src/live` — this module's own directory, and the root every path below hangs off. */
const HERE = dirname(fileURLToPath(import.meta.url));

/** The console package root. Everything this command writes must live under it (ADR-0001). */
const PACKAGE_ROOT = resolve(HERE, '..', '..');

/** Where the committed artifact lives, repo-relative — the string koine's gate cites. */
export const EVIDENCE_FILE = 'console/evidence/kcs-live-run.json';

/** The absolute path of {@link EVIDENCE_FILE}, derived from this module rather than the cwd. */
export const EVIDENCE_PATH = resolve(PACKAGE_ROOT, 'evidence', 'kcs-live-run.json');

/**
 * The one committed command that regenerates the artifact, verbatim.
 *
 * It is carried *inside* the file because the alternative is a reader who has a result and no
 * way to reproduce it, which is the same as having no result.
 */
export const EVIDENCE_COMMAND = 'node console/src/live/evidence.ts';

/**
 * Who is listening when this evidence is produced.
 *
 * A cast is a claim about **adoption**, so it is a list of identities and nothing else: moving
 * a name in or out is the whole diff between a more and a less real run, and no encoded
 * document changes either way (KCS delta N). The peers absent from it are absent for a stated
 * reason — promoting one whose steps assert `cost_within_ceiling` goes red today, because
 * neither the MCP nor the A2A wire extracts routing metadata (only the openai wire reads
 * `body.agora`). That gap is visible in this artifact as a stand-in rather than papered over,
 * which is the point of writing the ratio down at all.
 *
 * `summary.test.ts` runs the suite with exactly this cast and asserts the coverage it produces,
 * so a name added here without re-measuring turns the gate red rather than the artifact wrong.
 */
export const LIVE_CAST: readonly string[] = [
  'worldsim:agent:author',
  'analyzer:agent:pipeline',
  'refkb:agent:resolver',
  'orchestrator:agent:host',
  'mediastore:agent:adapter',
];

/** One scenario's result, as the artifact records it. */
export interface ScenarioEvidence {
  scenario: string;
  title: string;
  /** The koine prose pass this replays (`koine/scenarios/*.md`) — what the gate is a gate on. */
  source: string;
  /** The spec that pass gates, by koine's short name. */
  gates: string;
  /** Every step and every assertion held. */
  green: boolean;
  verdict: LiveVerdict;
  live_pass: boolean;
  coverage: EvidenceCoverage;
  /** The identities that were really listening. */
  live: readonly string[];
  /** The identities driven by a delta-N recording, each with the recording that drove it. */
  standins: readonly { identity: string; fixtures: string }[];
  transport_failures: readonly string[];
}

/** Live against stood in, plus the percentage a reader actually scans. */
export interface EvidenceCoverage {
  live: number;
  standin: number;
  total: number;
  percent: string;
}

/** The artifact. */
export interface LiveRunEvidence {
  /** `sha256-` over everything below except {@link LiveRunEvidence.generated_at}. */
  evidence_id: string;
  kcs_version: string;
  /** The one command that regenerates this file. */
  command: string;
  /** The check that tells a stale artifact from a current one. */
  check_command: string;
  /** Wall-clock, and deliberately outside the address — see the module note. */
  generated_at: string;
  verdict: LiveVerdict;
  green: boolean;
  /** Every participant slot live **and** green. Narrower than `green`, deliberately. */
  live_pass: boolean;
  cast: readonly string[];
  coverage: EvidenceCoverage;
  scenarios: readonly ScenarioEvidence[];
  /** Each distinct identity, with the scenarios it listened in and the ones it was recorded in. */
  participants: readonly { identity: string; live: number; standin: number }[];
  transport_failures: readonly string[];
}

/**
 * The stand-in recordings, read **off disk** rather than through the bundler.
 *
 * `fixtures/standins.ts` imports its JSON as modules, which is Vite's job and not Node's: run
 * from a shell, a bare `import x from './x.json'` needs an import attribute the browser build
 * has no use for. Reading the same files by the path a scenario already names them at keeps
 * this command runnable as `node console/src/live/evidence.ts` — the repo's convention for a
 * script (`node schemas/src/validate.ts`) — without a build step standing between a person and
 * the evidence. Same bytes either way: these are the files the bundled map is built from.
 */
export function diskFixtures(root: string = resolve(PACKAGE_ROOT, 'src')): FixtureLoader {
  return async (path: string): Promise<Json> => {
    const target = resolve(root, path);
    if (!target.startsWith(`${root}/`)) {
      throw new Error(`refusing to read a fixture outside ${root}: ${path}`);
    }
    return await Promise.resolve(JSON.parse(readFileSync(target, 'utf8')) as Json);
  };
}

export interface EvidenceOptions {
  /** Injectable clock, so a test can produce a byte-stable artifact. */
  now?: (() => string) | undefined;
  /** Where the stand-in recordings come from. Defaults to {@link diskFixtures}. */
  fixtures?: FixtureLoader | undefined;
}

/**
 * Run the whole encoded suite over live links and address what it observed.
 *
 * The cast is a parameter and the scenarios are not: the suite is koine's thirteen pressure tests
 * as `kcs/scenarios/index.ts` lists them, so an encoding koine adds shows up here as a scenario
 * missing from the artifact rather than as an artifact nobody noticed was partial.
 */
export async function produceEvidence(
  cast: readonly string[] = LIVE_CAST,
  options: EvidenceOptions = {},
): Promise<LiveRunEvidence> {
  const summary = await runLiveSuite({
    scenarios: KOINE_SCENARIOS.map((entry) => entry.scenario),
    cast,
    fixtures: options.fixtures ?? diskFixtures(),
  });
  return await buildEvidence(summary, cast, options);
}

/** Shape a finished suite summary into the artifact, and address it. */
export async function buildEvidence(
  summary: LiveSuiteSummary,
  cast: readonly string[],
  options: EvidenceOptions = {},
): Promise<LiveRunEvidence> {
  const now = options.now ?? (() => new Date().toISOString());
  const body = {
    evidence_id: '',
    kcs_version: SPEC_VERSIONS.kcs,
    command: EVIDENCE_COMMAND,
    check_command: `${EVIDENCE_COMMAND} --check`,
    generated_at: now(),
    verdict: summary.verdict,
    green: summary.green,
    live_pass: summary.livePass,
    cast: [...cast].sort((left, right) => left.localeCompare(right)),
    coverage: coverageOf(summary.coverage),
    scenarios: summary.scenarios.map(scenarioEvidence),
    participants: summary.participants.map((entry) => ({
      identity: entry.identity,
      live: entry.live,
      standin: entry.standin,
    })),
    transport_failures: summary.transportFailures,
  } satisfies LiveRunEvidence;
  return { ...body, evidence_id: await contentAddress(canonicalJson(addressedPart(body))) };
}

/**
 * What the address is taken over: everything the run concluded, and no wall-clock.
 *
 * Written as an explicit projection for the same reason `archive.ts`'s is — a field added to
 * {@link LiveRunEvidence} later stays *outside* the address until somebody decides it belongs
 * inside, rather than silently invalidating every id previously cited.
 */
export function addressedPart(evidence: LiveRunEvidence): Json {
  const addressed: Omit<LiveRunEvidence, 'evidence_id' | 'generated_at'> = {
    kcs_version: evidence.kcs_version,
    command: evidence.command,
    check_command: evidence.check_command,
    verdict: evidence.verdict,
    green: evidence.green,
    live_pass: evidence.live_pass,
    cast: evidence.cast,
    coverage: evidence.coverage,
    scenarios: evidence.scenarios,
    participants: evidence.participants,
    transport_failures: evidence.transport_failures,
  };
  return JSON.parse(JSON.stringify(addressed)) as Json;
}

/** Re-derive the address and check it still holds — an artifact worth keeping can be challenged. */
export async function verifyEvidence(evidence: LiveRunEvidence): Promise<boolean> {
  return (await contentAddress(canonicalJson(addressedPart(evidence)))) === evidence.evidence_id;
}

/** The artifact as bytes: canonical JSON, one trailing newline, so a diff is a diff between runs. */
export function serializeEvidence(evidence: LiveRunEvidence): string {
  return `${canonicalJson(JSON.parse(JSON.stringify(evidence)) as Json)}\n`;
}

/** The committed artifact as it stands, or `undefined` when it has never been produced. */
export function readEvidence(path: string = EVIDENCE_PATH): LiveRunEvidence | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as LiveRunEvidence;
  } catch {
    return undefined;
  }
}

/** Write the artifact where {@link EVIDENCE_PATH} says, refusing any path outside this package. */
export function writeEvidence(evidence: LiveRunEvidence, path: string = EVIDENCE_PATH): void {
  const target = resolve(path);
  if (!target.startsWith(`${PACKAGE_ROOT}/`)) {
    throw new Error(
      `refusing to write live-run evidence to ${target}: it is outside ${PACKAGE_ROOT}. ` +
        'Per ADR-0001 this command produces an artifact inside agora and never edits a sibling ' +
        'checkout — koine cites the result, it is not written into.',
    );
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, serializeEvidence(evidence), 'utf8');
}

/**
 * `--check` against a freshly produced run: is the committed artifact current?
 *
 * Compares the **address**, not the bytes, so a re-run that observed the same fabric is
 * current however long ago it was written. Anything else — a scenario that changed verdict, a
 * peer that stopped listening, a cast that moved, an encoding koine added — moves the id, and
 * that is the finding.
 */
export function evidenceDrift(
  committed: LiveRunEvidence | undefined,
  fresh: LiveRunEvidence,
): string[] {
  if (committed === undefined) {
    return [`${EVIDENCE_FILE} does not exist — run \`${EVIDENCE_COMMAND}\` to produce it`];
  }
  if (committed.evidence_id === fresh.evidence_id) return [];
  const drift = [
    `${EVIDENCE_FILE} is stale: it records ${committed.evidence_id}, ` +
      `this run observed ${fresh.evidence_id}`,
  ];
  if (committed.verdict !== fresh.verdict) {
    drift.push(`  verdict: ${committed.verdict} → ${fresh.verdict}`);
  }
  const was = committed.coverage;
  const now = fresh.coverage;
  if (was.live !== now.live || was.total !== now.total) {
    drift.push(`  coverage: ${was.live}/${was.total} live → ${now.live}/${now.total} live`);
  }
  for (const entry of fresh.scenarios) {
    const before = committed.scenarios.find((other) => other.scenario === entry.scenario);
    if (before === undefined) {
      drift.push(`  ${entry.scenario}: not in the committed artifact`);
    } else if (before.green !== entry.green || before.verdict !== entry.verdict) {
      drift.push(
        `  ${entry.scenario}: ${verdictLine(before)} → ${verdictLine(entry)}`,
      );
    }
  }
  for (const entry of committed.scenarios) {
    if (!fresh.scenarios.some((other) => other.scenario === entry.scenario)) {
      drift.push(`  ${entry.scenario}: committed, but this run did not produce it`);
    }
  }
  drift.push(`  regenerate with \`${EVIDENCE_COMMAND}\``);
  return drift;
}

/** The artifact as a paragraph a person reads — the ratio first, per KCS's own honesty rule. */
export function formatEvidence(evidence: LiveRunEvidence): string {
  const lines = [
    `KCS over live links — ${evidence.verdict.toUpperCase().replace(/-/gu, ' ')}`,
    `${evidence.coverage.percent} of participant slots live ` +
      `(${evidence.coverage.live} live, ${evidence.coverage.standin} stand-in, ` +
      `${evidence.coverage.total} total)`,
    `${evidence.evidence_id}`,
    `${EVIDENCE_FILE} — regenerate with \`${evidence.command}\``,
    '',
  ];
  for (const entry of evidence.scenarios) {
    lines.push(
      `${entry.green ? 'green' : 'RED  '}  ${entry.scenario} — ` +
        `${entry.coverage.live}/${entry.coverage.total} live (${entry.verdict}) — ${entry.source}`,
    );
  }
  return lines.join('\n');
}

function scenarioEvidence(entry: LiveScenarioSummary): ScenarioEvidence {
  const encoded = KOINE_SCENARIOS.find((candidate) => candidate.scenario.id === entry.scenario);
  return {
    scenario: entry.scenario,
    title: entry.title,
    source: encoded?.source ?? '(unencoded)',
    gates: encoded?.gates ?? '(unstated)',
    green: entry.green,
    verdict: entry.verdict,
    live_pass: entry.livePass,
    coverage: coverageOf(entry.coverage),
    live: entry.live,
    standins: entry.standins,
    transport_failures: entry.transportFailures,
  };
}

function coverageOf(coverage: LiveCoverage): EvidenceCoverage {
  return {
    live: coverage.live,
    standin: coverage.standin,
    total: coverage.total,
    percent: percent(coverage),
  };
}

function verdictLine(entry: ScenarioEvidence): string {
  return `${entry.green ? 'green' : 'red'} (${entry.verdict})`;
}

/**
 * The CLI. `0` = written / current, `1` = stale (with the drift named), `2` = usage.
 *
 * Never calls `process.exit` itself so a test can assert the code, the same shape as
 * `schemas/src/validate.ts`.
 */
export async function main(argv: readonly string[]): Promise<number> {
  const flags = argv.slice(2);
  const check = flags.includes('--check');
  if (flags.some((flag) => flag !== '--check')) {
    console.error(`usage: ${EVIDENCE_COMMAND} [--check]`);
    return 2;
  }
  const fresh = await produceEvidence();
  if (!check) {
    writeEvidence(fresh);
    console.log(formatEvidence(fresh));
    console.log(`\nwrote ${EVIDENCE_FILE}`);
    return 0;
  }
  const drift = evidenceDrift(readEvidence(), fresh);
  if (drift.length > 0) {
    for (const line of drift) console.error(line);
    return 1;
  }
  console.log(`${EVIDENCE_FILE} is current (${fresh.evidence_id})`);
  return 0;
}

// When run directly (`node src/live/evidence.ts`), exit with the CLI's code; when imported, do
// nothing but export the pieces. Same ESM main-module idiom as `schemas/src/validate.ts`.
const argv1 = process.argv[1];
if (argv1 !== undefined && import.meta.url === pathToFileURL(argv1).href) {
  process.exit(await main(process.argv));
}
