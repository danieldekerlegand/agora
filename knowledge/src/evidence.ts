#!/usr/bin/env node
/**
 * The §4.1 round trip written down — the committed artifact koine's gate can cite.
 *
 * `roundtrip.ts` builds the corpus and runs it; this writes the result at a path, because a
 * result that exists only in a terminal is not evidence.  koine's own audit
 * (`docs/reference/kgp-projection-gate-verification.md`) exists precisely because a `passes: true`
 * flag was read as a result and was not one — so what closes this gate has to be a file that says
 * which packs were round-tripped, through which encodings, what each one concluded, and the one
 * command that produces it again.
 *
 *     node knowledge/src/evidence.ts             # regenerate
 *     node knowledge/src/evidence.ts --check     # fail if the committed file is stale
 *
 * **Stale is a state a reader must be able to detect**, so the artifact is content-addressed over
 * everything it concluded and excludes `generated_at`: two runs over the same corpus are the same
 * evidence, and that they happened an hour apart is not a difference in what was shown.  A stale
 * file is one whose `evidence_id` no longer matches what the corpus does today, and `--check` is
 * what says so.  `evidence.test.ts` runs that check inside `make check-knowledge`, which is what
 * keeps the result *current* rather than merely committed.
 *
 * **Per ADR-0001 the flow is one-way.**  agora runs the fixture and writes this file; koine reads
 * it and records the result.  Nothing here writes to koine — {@link EVIDENCE_PATH} is resolved
 * from this module's own location and asserted to sit inside the knowledge package, so a
 * regeneration cannot reach a sibling checkout even by accident.  Evidence flows back by being
 * citable, not by being pushed.
 */
import process from 'node:process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { canonicalJson, SPEC_VERSIONS, type Json } from '@agora/schemas';

import { hashClaimInput } from './claim.ts';
import {
  ENCODINGS,
  isGreen,
  ROUNDTRIP_CORPUS,
  runRoundTrip,
  type PackResult,
} from './roundtrip.ts';

/** `knowledge/src` — this module's own directory, and the root every path below hangs off. */
const HERE = dirname(fileURLToPath(import.meta.url));

/** The knowledge package root. Everything this command writes must live under it (ADR-0001). */
const PACKAGE_ROOT = resolve(HERE, '..');

/** Where the committed artifact lives, repo-relative — the string koine's gate cites. */
export const EVIDENCE_FILE = 'knowledge/evidence/kgp-projection-roundtrip.json';

/** The absolute path of {@link EVIDENCE_FILE}, derived from this module rather than the cwd. */
export const EVIDENCE_PATH = resolve(PACKAGE_ROOT, 'evidence', 'kgp-projection-roundtrip.json');

/**
 * The one committed command that regenerates the artifact, verbatim.
 *
 * Carried *inside* the file, because the alternative is a reader who has a result and no way to
 * reproduce it, which is the same as having no result.
 */
export const EVIDENCE_COMMAND = 'node knowledge/src/evidence.ts';

/** The clause this artifact is evidence for, by koine's own path. */
export const GATE_SOURCE = 'koine/specs/grounding-pack.md §4.1';

/** koine's audit of the previous attempt — the record that says what was still open. */
export const GATE_AUDIT = 'koine/docs/reference/kgp-projection-gate-verification.md §1, §3';

/**
 * The four obligations koine's audit tabulates, and what in this run discharges each.
 *
 * Written down rather than left implicit, because the failure this artifact exists to prevent
 * was exactly a green flag that nobody could map back onto the obligations it claimed.
 */
export const OBLIGATIONS: readonly { id: string; obligation: string; evidence: string }[] = [
  {
    id: 'G1',
    obligation:
      'Emit the RDF-star / PROV / JSON-LD projection of a canonical pack, per §4.1\'s mapping ' +
      'and annotation vocabulary.',
    evidence:
      'Every pack in the corpus is projected into all three encodings; `owl_time` records that ' +
      'each valid_time travelled as time:hasTime -> time:ProperInterval, the vocabulary row the ' +
      'audit named as the emitter\'s gap.',
  },
  {
    id: 'G2',
    obligation: 'Read that projection back to a canonical pack (§4.1 rule 1).',
    evidence:
      '`byte_identical` compares JSON.stringify of the recovered pack against the projected ' +
      'subset of the original — bytes, key order included, no normalisation on either side.',
  },
  {
    id: 'G3',
    obligation:
      'Re-derive the claim id per §3 from the recovered canonical and reject any claim whose ' +
      'kgp:claimId annotation disagrees (§4.1 rule 2).',
    evidence:
      '`ids_rederived` equals `claims_projected` for every encoding of every pack. The reader ' +
      'derives from the world/relation/args read back out of the graph under the published ' +
      'signature, never from the carried hash_input, and throws on disagreement. ' +
      '`projection.test.ts` perturbs a different field per encoding and requires the throw.',
  },
  {
    id: 'G4',
    obligation:
      'What the projection declines to project appears in a report — complete or reported, ' +
      'never silently lossy (§4.1 rule 1 and the arity>2 row).',
    evidence:
      'The `arity-3` pack carries a registry extension of arity 3: it is omitted with a report ' +
      'in all three encodings and the rest of the pack still crosses. `unrecognised` records ' +
      'the same obligation in the other direction.',
  },
];

/** One pack's result, as the artifact records it. */
export interface PackEvidence {
  name: string;
  purpose: string;
  source: string;
  pack_id: string;
  producer: string;
  counts: Record<string, number>;
  /** What the §5/§7 gate refused before the pack existed — §7.2's report, never a silent drop. */
  refused: readonly { code: string; relation: string }[];
  green: boolean;
  encodings: readonly EncodingEvidence[];
}

/** One encoding's verdict on one pack. */
export interface EncodingEvidence {
  encoding: string;
  green: boolean;
  /** §4.1 rule 1: the recovered pack is byte-identical to what was projected. */
  byte_identical: boolean;
  claims_projected: number;
  /** §4.1 rule 2: recovered claims whose §3 id re-derives from the recovered canonical. */
  ids_rederived: number;
  /** §4.1 rule 1: claims omitted with a report, by code. */
  omitted: readonly { claim: string; code: string }[];
  /** Annotations the reader had no home for. Empty here; the mutation tests exercise the arm. */
  unrecognised: number;
  /** §7: the confidence / license-class / egress census of the recovered pack matches. */
  filters_survive: boolean;
  /** §7.2: records that must never have crossed. Zero, in every encoding, always. */
  local_only: number;
  /** §3.3: `prov` records recovered in total, and how many claims carried more than one. */
  provenance_records: number;
  merged_claims: number;
  /** §4.1: valid_time records, and whether each travelled as time:hasTime -> ProperInterval. */
  valid_time_records: number;
  owl_time: boolean;
  error?: string;
}

/** The artifact. */
export interface RoundTripEvidence {
  /** `sha256-` over everything below except {@link RoundTripEvidence.generated_at}. */
  evidence_id: string;
  kgp_version: string;
  /** The clause this is evidence for, and koine's audit of what was open. */
  gate: string;
  audit: string;
  /** The one command that regenerates this file. */
  command: string;
  /** The check that tells a stale artifact from a current one. */
  check_command: string;
  /** Wall-clock, and deliberately outside the address — see the module note. */
  generated_at: string;
  /** Every pack, every encoding, lossless and re-derived. */
  green: boolean;
  encodings: readonly string[];
  obligations: readonly { id: string; obligation: string; evidence: string }[];
  totals: {
    packs: number;
    encodings: number;
    round_trips: number;
    claims_projected: number;
    ids_rederived: number;
    omitted_with_report: number;
    provenance_records: number;
    merged_claims: number;
    local_only: number;
  };
  packs: readonly PackEvidence[];
}

/** Run the corpus and shape what it concluded into the artifact, then address it. */
export function buildEvidence(
  results: readonly PackResult[] = runRoundTrip(),
  now: () => string = () => new Date().toISOString(),
): RoundTripEvidence {
  const packs = results.map(packEvidence);
  const flat = packs.flatMap((pack) => pack.encodings);
  const body: RoundTripEvidence = {
    evidence_id: '',
    kgp_version: SPEC_VERSIONS.kgp,
    gate: GATE_SOURCE,
    audit: GATE_AUDIT,
    command: EVIDENCE_COMMAND,
    check_command: `${EVIDENCE_COMMAND} --check`,
    generated_at: now(),
    green: packs.every((pack) => pack.green),
    encodings: [...ENCODINGS],
    obligations: OBLIGATIONS,
    totals: {
      packs: packs.length,
      encodings: ENCODINGS.length,
      round_trips: flat.length,
      claims_projected: sum(flat, (entry) => entry.claims_projected),
      ids_rederived: sum(flat, (entry) => entry.ids_rederived),
      omitted_with_report: sum(flat, (entry) => entry.omitted.length),
      provenance_records: sum(flat, (entry) => entry.provenance_records),
      merged_claims: sum(flat, (entry) => entry.merged_claims),
      local_only: sum(flat, (entry) => entry.local_only),
    },
    packs,
  };
  return { ...body, evidence_id: contentAddress(addressedPart(body)) };
}

/**
 * What the address is taken over: everything the run concluded, and no wall-clock.
 *
 * An explicit projection rather than a delete, so a field added to {@link RoundTripEvidence}
 * later stays *outside* the address until somebody decides it belongs inside, rather than
 * silently invalidating every id previously cited.
 */
export function addressedPart(evidence: RoundTripEvidence): Json {
  const addressed: Omit<RoundTripEvidence, 'evidence_id' | 'generated_at'> = {
    kgp_version: evidence.kgp_version,
    gate: evidence.gate,
    audit: evidence.audit,
    command: evidence.command,
    check_command: evidence.check_command,
    green: evidence.green,
    encodings: evidence.encodings,
    obligations: evidence.obligations,
    totals: evidence.totals,
    packs: evidence.packs,
  };
  return JSON.parse(JSON.stringify(addressed)) as Json;
}

/** The same `sha256-` discipline §3 mints a claim id with, over the canonical bytes. */
export function contentAddress(value: Json): string {
  return hashClaimInput(canonicalJson(value));
}

/** Re-derive the address and check it still holds — an artifact worth keeping can be challenged. */
export function verifyEvidence(evidence: RoundTripEvidence): boolean {
  return contentAddress(addressedPart(evidence)) === evidence.evidence_id;
}

/** The artifact as bytes: canonical JSON, one trailing newline, so a diff is a diff between runs. */
export function serializeEvidence(evidence: RoundTripEvidence): string {
  return `${canonicalJson(JSON.parse(JSON.stringify(evidence)) as Json)}\n`;
}

/** The committed artifact as it stands, or `undefined` when it has never been produced. */
export function readEvidence(path: string = EVIDENCE_PATH): RoundTripEvidence | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as RoundTripEvidence;
  } catch {
    return undefined;
  }
}

/** Write the artifact where {@link EVIDENCE_PATH} says, refusing any path outside this package. */
export function writeEvidence(evidence: RoundTripEvidence, path: string = EVIDENCE_PATH): void {
  const target = resolve(path);
  if (!target.startsWith(`${PACKAGE_ROOT}/`)) {
    throw new Error(
      `refusing to write round-trip evidence to ${target}: it is outside ${PACKAGE_ROOT}. ` +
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
 * Compares the **address**, not the bytes, so a re-run over the same corpus is current however
 * long ago it was written. Anything else — a pack that stopped round-tripping, an encoding that
 * lost a `prov` record, a claim that stopped re-deriving, a pack added to the corpus — moves the
 * id, and that is the finding.
 */
export function evidenceDrift(
  committed: RoundTripEvidence | undefined,
  fresh: RoundTripEvidence,
): string[] {
  if (committed === undefined) {
    return [`${EVIDENCE_FILE} does not exist — run \`${EVIDENCE_COMMAND}\` to produce it`];
  }
  if (committed.evidence_id === fresh.evidence_id) return [];
  const drift = [
    `${EVIDENCE_FILE} is stale: it records ${committed.evidence_id}, ` +
      `this run produced ${fresh.evidence_id}`,
  ];
  if (committed.green !== fresh.green) {
    drift.push(`  green: ${String(committed.green)} → ${String(fresh.green)}`);
  }
  for (const pack of fresh.packs) {
    const before = committed.packs.find((other) => other.name === pack.name);
    if (before === undefined) {
      drift.push(`  ${pack.name}: not in the committed artifact`);
      continue;
    }
    if (before.pack_id !== pack.pack_id) {
      drift.push(`  ${pack.name}: pack_id ${before.pack_id} → ${pack.pack_id}`);
    }
    for (const encoding of pack.encodings) {
      const was = before.encodings.find((other) => other.encoding === encoding.encoding);
      if (was === undefined || was.green === encoding.green) continue;
      drift.push(
        `  ${pack.name} / ${encoding.encoding}: ${was.green ? 'green' : 'red'} → ` +
          `${encoding.green ? 'green' : 'red'}${encoding.error === undefined ? '' : ` (${encoding.error})`}`,
      );
    }
  }
  for (const pack of committed.packs) {
    if (!fresh.packs.some((other) => other.name === pack.name)) {
      drift.push(`  ${pack.name}: committed, but this run did not produce it`);
    }
  }
  drift.push(`  regenerate with \`${EVIDENCE_COMMAND}\``);
  return drift;
}

/** The artifact as a paragraph a person reads — the verdict first, then pack by pack. */
export function formatEvidence(evidence: RoundTripEvidence): string {
  const totals = evidence.totals;
  const lines = [
    `KGP §4.1 projection round trip — ${evidence.green ? 'GREEN' : 'RED'}`,
    `${String(totals.round_trips)} round trips ` +
      `(${String(totals.packs)} packs × ${String(totals.encodings)} encodings), ` +
      `${String(totals.ids_rederived)}/${String(totals.claims_projected)} claim ids re-derived, ` +
      `${String(totals.provenance_records)} prov records, ` +
      `${String(totals.omitted_with_report)} omitted with a report, ` +
      `${String(totals.local_only)} local-only`,
    `${evidence.evidence_id}`,
    `${EVIDENCE_FILE} — regenerate with \`${evidence.command}\``,
    '',
  ];
  for (const pack of evidence.packs) {
    lines.push(
      `${pack.green ? 'green' : 'RED  '}  ${pack.name} (${pack.pack_id}) — ` +
        pack.encodings
          .map((entry) => `${entry.encoding}:${entry.green ? 'ok' : 'RED'}`)
          .join(' ') +
        ` — ${pack.source}`,
    );
  }
  return lines.join('\n');
}

function packEvidence(result: PackResult): PackEvidence {
  return {
    name: result.name,
    purpose: result.purpose,
    source: result.source,
    pack_id: result.pack_id,
    producer: result.producer,
    counts: { ...result.counts },
    refused: result.refused,
    green: result.green,
    encodings: result.encodings.map((entry) => ({
      encoding: entry.encoding,
      green: isGreen(entry),
      byte_identical: entry.byte_identical,
      claims_projected: entry.claims_projected,
      ids_rederived: entry.ids_rederived,
      omitted: entry.omitted.map((omission) => ({ claim: omission.claim, code: omission.code })),
      unrecognised: entry.unrecognised.length,
      filters_survive: entry.filters_survive,
      local_only: entry.census.local_only,
      provenance_records: entry.census.provenance_records,
      merged_claims: entry.census.merged_claims,
      valid_time_records: entry.census.valid_time_records,
      owl_time: entry.owl_time_shape,
      ...(entry.error === undefined ? {} : { error: entry.error }),
    })),
  };
}

function sum<T>(items: readonly T[], of: (item: T) => number): number {
  let total = 0;
  for (const item of items) total += of(item);
  return total;
}

/**
 * The CLI. `0` = written / current, `1` = stale (with the drift named), `2` = usage.
 *
 * Never calls `process.exit` itself so a test can assert the code, the same shape as
 * `schemas/src/validate.ts` and `console/src/live/evidence.ts`.
 */
export function main(argv: readonly string[]): number {
  const flags = argv.slice(2);
  const check = flags.includes('--check');
  if (flags.some((flag) => flag !== '--check')) {
    console.error(`usage: ${EVIDENCE_COMMAND} [--check]`);
    return 2;
  }
  const fresh = buildEvidence(runRoundTrip(ROUNDTRIP_CORPUS));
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

// When run directly (`node src/evidence.ts`), exit with the CLI's code; when imported, do nothing
// but export the pieces. Same ESM main-module idiom as `schemas/src/validate.ts`.
const argv1 = process.argv[1];
if (argv1 !== undefined && import.meta.url === pathToFileURL(argv1).href) {
  process.exit(main(process.argv));
}
