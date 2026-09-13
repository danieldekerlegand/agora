/**
 * The §4.1 round-trip **corpus**, and the run over it — the thing koine's gate is a gate on.
 *
 * §4.1's closing paragraph asks for "a fixture that takes a canonical pack, emits the RDF-star /
 * PROV / JSON-LD projection, reads it back, and shows the recovered canonical re-derives the same
 * `claim` ids".  `projection.ts` supplies both halves; this module supplies the *corpus* — because
 * a round trip shown once, over one hand-written binary claim, is a demonstration rather than a
 * gate.  The properties §4.1 lists as open are exactly the ones a single claim cannot exercise:
 *
 * | § | Property | Where it is exercised |
 * |---|---|---|
 * | §3.3 | two producers, one claim id, **both** `prov` records retained through the merge | {@link CONVERGENCE_CLAIMS} |
 * | §7 | the confidence, license-class and `local-only` filters, **per encoding** | {@link FILTER_CLAIMS} |
 * | §4.1 | `valid_time` through OWL-Time (`time:hasTime` → `ProperInterval`) | {@link BINARY_CORE_CLAIMS} |
 * | §4.1 | a relation outside the binary core, omitted **with a report** | {@link ARITY_3_CLAIMS} |
 * | §3.2 rule 1 | the registry's `arg_types` token selects the rule, and nothing else may | {@link ARG_TYPE_CLAIMS} |
 *
 * **The packs are built, never typed out.**  Every one goes through {@link admitClaims} and
 * {@link buildPack}, so the corpus is packs this bridge actually produces: the §7 filters really
 * run (and what they refuse is in {@link CorpusPack.rejected}, reported rather than dropped), the
 * ids are really minted by §3, and the §3.3 merge is really performed.  A hand-typed pack would
 * prove only that the reader can read what the same file wrote.
 *
 * **The registry is koine's**, snapshotted (`@agora/schemas/fixtures`) rather than invented — with
 * the declared exceptions in {@link FIXTURE_EXTENSIONS}, each of which exists because koine's
 * published registry has no row that reaches the arm being exercised: no relation of arity > 2 for
 * §4.1's "omitted with a report", no position typed `integer` / `decimal` / `boolean` / `datetime`
 * for the rule 5 branches, and — necessarily — no untyped position at all, since koine types every
 * one it publishes.
 *
 * Nothing here is a test: `roundtrip.test.ts` asserts on it and `evidence.ts` writes it down, so
 * the same corpus backs both the gate and the artifact koine cites.
 */
import {
  canonicalJson,
  parseVocabulary,
  type ArgType,
  type Json,
  type RelationRow,
} from '@agora/schemas';
import { KOINE_VOCABULARY } from '@agora/schemas/fixtures';

import { admitClaims, type Rejection, type RelationLookup } from './admission.ts';
import { hashClaimInput, type Claim } from './claim.ts';
import { classifyLicense, type LicenseClass } from './license.ts';
import { buildPack, type GroundingPack, type PackAssertion } from './pack.ts';
import {
  AGORA_PROJECTION_NS,
  KGP_VOCABULARY,
  projectPack,
  readProjection,
  type JsonLdProjection,
  type OmittedClaim,
  type ProjectionView,
  type RdfStarProjection,
  type UnrecognisedAnnotation,
} from './projection.ts';

/** The three encodings §4.1 names. One mapping, three views — and each is round-tripped alone. */
export const ENCODINGS = ['rdf-star', 'prov', 'json-ld'] as const;

export type Encoding = (typeof ENCODINGS)[number];

/** The world the corpus is asserted in — KINP §3.4's placeholder authority, as §3.3 uses it. */
const WORLD = 'worldsim:world:alderforest';

/** The clock, fixed: a corpus with a wall-clock in it is a corpus whose bytes move on their own. */
const CREATED = '2026-08-28T00:00:00.000Z';

/**
 * The one relation in this corpus that is **not** koine's.
 *
 * §3.2 allows a registry extension of arity > 2 and §4.1 declines to project one as a bare triple
 * — "emitted through whatever reification the consuming ecosystem uses, or omitted **with a
 * report**".  koine's published registry has no such row, so refusing one requires declaring one.
 * It is marked `fixture` in its own domain, and it is the only row here a reader should not
 * expect to find in koine.
 */
export const ARITY_3_EXTENSION: RelationRow = extension(
  'fixture:traded_with_via',
  ['from', 'to', 'via'],
  ['id', 'id', 'id'],
  'the arity>2 case §4.1 omits with a report',
);

/**
 * The rule 5 branches koine's own registry does not reach.
 *
 * KGP §3.2 rule 1 (folded at 0.6.0) hands the choice of rule to the registry's `arg_types` token,
 * and koine's thirty-one published rows type twenty-nine positions `id` and two `string` — so the
 * `integer`, `decimal`, `boolean` and `datetime` branches have no published relation to be
 * exercised over. Declaring one apiece is the honest way to keep covering them: the alternative is
 * emitting an integer at a position koine types `string`, which is precisely what rule 1 forbids.
 */
export const LITERAL_EXTENSIONS: readonly RelationRow[] = [
  extension('fixture:frame_index', ['frame', 'index'], ['id', 'integer'], "rule 5's integer branch"),
  extension(
    'fixture:frame_confidence',
    ['frame', 'score'],
    ['id', 'decimal'],
    "rule 5's decimal branch",
  ),
  extension('fixture:frame_is_key', ['frame', 'flag'], ['id', 'boolean'], "rule 5's boolean branch"),
  extension(
    'fixture:frame_captured_at',
    ['frame', 'at'],
    ['id', 'datetime'],
    "rule 5's date/time branch",
  ),
];

/**
 * The one row that types NOTHING — the case §3.2's "A position the registry does not type" exists
 * for, and the only way to reach it, since every row koine publishes is typed at every position.
 * A claim over it is refused rather than guessed at: there is no default and no fallback.
 */
export const UNTYPED_EXTENSION: RelationRow = {
  relation: 'fixture:untyped_link',
  arity: 2,
  argRoles: ['a', 'b'],
  symmetric: false,
  tier: 'grounding-only',
  domain: 'fixture',
  description:
    'A registry EXTENSION declared by agora for this corpus only (KGP §3.2): a relation a ' +
    'participant minted and did not type, which is one of the two cases §3.2 names. Not a koine ' +
    'relation.',
  source: 'agora:knowledge/src/roundtrip.ts',
};

/** Every row this corpus declares that koine does not publish, in one place a reader can check. */
export const FIXTURE_EXTENSIONS: readonly RelationRow[] = [
  ARITY_3_EXTENSION,
  ...LITERAL_EXTENSIONS,
  UNTYPED_EXTENSION,
];

function extension(
  relation: string,
  argRoles: readonly string[],
  argTypes: readonly ArgType[],
  why: string,
): RelationRow {
  return {
    relation,
    arity: argRoles.length,
    argRoles,
    argTypes,
    symmetric: false,
    tier: 'grounding-only',
    domain: 'fixture',
    description:
      `A registry EXTENSION declared by agora for this corpus only (KGP §3.2): ${why}. ` +
      'Not a koine relation.',
    source: 'agora:knowledge/src/roundtrip.ts',
  };
}

const KOINE_ROWS = new Map(parseVocabulary(KOINE_VOCABULARY).map((row) => [row.relation, row]));
const EXTENSION_ROWS = new Map(FIXTURE_EXTENSIONS.map((row) => [row.relation, row]));

/** koine's published registry, plus the declared extensions. */
export const ROUNDTRIP_RELATIONS: RelationLookup = (relation) =>
  EXTENSION_ROWS.get(relation) ?? KOINE_ROWS.get(relation);

/* ── the packs ───────────────────────────────────────────────────────────────────────── */

/**
 * Every §3.2 argument shape, both OWL-Time interval shapes, and a link — the widest single pack.
 *
 * `cine:commands` is the pressure test's own relation (koine `registry/relations/cinematography.tsv`),
 * which is why §3.3's worked example is written over it.
 *
 * "Every shape" is now read off the REGISTRY, not off the values: rule 1 (KGP 0.6.0) types each
 * position, so each claim here sits on a relation whose token names the branch it travels under.
 * The `^^` typed-literal form is absent because rule 5 closed it off for a claim argument —
 * {@link ARG_TYPE_CLAIMS} is where it appears now, as something the gate refuses.
 */
export const BINARY_CORE_CLAIMS: readonly Claim[] = [
  {
    world: WORLD,
    relation: 'cine:commands',
    args: [`${WORLD}:ent:npc-renaud`, `${WORLD}:ent:army-of-ash`],
    confidence: 0.55,
    valid_time: { start: '2026-01-01T00:00:00.000Z', end: '2026-06-01T00:00:00.000Z' },
    embedding_model: 'analyzer:model:e5-large',
    license: 'CC-BY-4.0',
    prov: {
      source: 'analyzer',
      confidence: 0.55,
      activity: 'analyzer:agent:run-1a2b',
      extracted: true,
      window: { from: 12, to: 44 },
    },
  },
  {
    world: WORLD,
    relation: 'cine:says',
    args: [`${WORLD}:ent:npc-renaud`, { type: 'string', value: 'Hold the ford.' }],
    // Open-ended: §4.1's vocabulary table omits the missing bound rather than encoding a sentinel.
    valid_time: { start: '2026-01-01T00:00:00.000Z' },
    license: 'CC0-1.0',
    prov: { source: 'worldsim', confidence: 1 },
  },
  {
    // koine types `cine:reads`'s second position `string`, so the OCR text travels under rule 5's
    // string branch — not because it looks like prose, but because the registry says so (rule 1).
    world: WORLD,
    relation: 'cine:reads',
    args: [`${WORLD}:ent:frame-8842`, { type: 'string', value: 'GARRISON 4200' }],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.8 },
  },
  // The four rule 5 branches koine's registry types no position with, over the extension rows
  // declared for exactly that gap. Emitting these at `cine:reads` instead would be the INT-3
  // defect itself: one observation, two producers, two renderings, two claim ids.
  {
    world: WORLD,
    relation: 'fixture:frame_index',
    args: [`${WORLD}:ent:frame-8842`, { type: 'integer', value: 4200 }],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.8 },
  },
  {
    world: WORLD,
    relation: 'fixture:frame_confidence',
    args: [`${WORLD}:ent:frame-8843`, { type: 'decimal', value: 0.5 }],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.8 },
  },
  {
    world: WORLD,
    relation: 'fixture:frame_is_key',
    args: [`${WORLD}:ent:frame-8844`, { type: 'boolean', value: true }],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.8 },
  },
  {
    world: WORLD,
    relation: 'fixture:frame_captured_at',
    args: [`${WORLD}:ent:frame-8845`, { type: 'datetime', value: '2026-03-04T05:06:07.000Z' }],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.8 },
  },
  {
    // A KINP reserved relation: the pack files it under `links`, and it is symmetric, so §3.2
    // rule 2 sorts its operands before hashing — a re-derivation the registry has to supply.
    world: WORLD,
    relation: 'same_as',
    args: [`${WORLD}:ent:npc-renaud`, 'cs:person:Q4204'],
    license: 'CC0-1.0',
    prov: { source: 'refkb', confidence: 0.98 },
  },
];

/**
 * §3.3's worked example, both halves.
 *
 * Before reconciliation the two producers' claims mint **different** ids — "convergence not yet
 * possible", and conformant.  After the resolver links the extracted entity to the canonical one
 * and the extraction is re-expressed, both reduce to the identical `HASH_INPUT`, mint the identical
 * id, and **merge with the provenance of both retained**.  Submitted in one batch so the merge is
 * this build's, not a reader's imagination.
 */
export const CONVERGENCE_CLAIMS: readonly Claim[] = [
  {
    world: WORLD,
    relation: 'cine:commands',
    args: [`${WORLD}:ent:npc-renaud`, `${WORLD}:ent:army-of-ash`],
    license: 'CC-BY-4.0',
    prov: { source: 'worldsim', confidence: 1 },
  },
  {
    // The re-expressed extraction: the same fact, now naming the canonical entities.
    world: WORLD,
    relation: 'cine:commands',
    args: [`${WORLD}:ent:npc-renaud`, `${WORLD}:ent:army-of-ash`],
    license: 'CC-BY-4.0',
    prov: { source: 'analyzer', confidence: 0.55, activity: 'analyzer:agent:run-1a2b' },
  },
  {
    // The same extraction BEFORE reconciliation — its own local ids, so its own claim id.
    world: WORLD,
    relation: 'cine:commands',
    args: ['analyzer:local:ent:e-8842', 'analyzer:local:ent:e-8842-army'],
    license: 'CC-BY-4.0',
    prov: { source: 'analyzer', confidence: 0.55, activity: 'analyzer:agent:run-1a2b' },
  },
];

/**
 * §7's three filters, each with something that crosses and something that does not.
 *
 * The `local-only` claim is the one that matters most: §7.2 filters it "at pack construction, not
 * left to the consumer", so it must be absent from the pack and therefore from every encoding —
 * "a `local-only` claim that round-trips into a shareable one is a containment breach".
 */
export const FILTER_CLAIMS: readonly Claim[] = [
  {
    world: WORLD,
    relation: 'cine:shows',
    args: [`${WORLD}:ent:shot-1`, `${WORLD}:ent:npc-renaud`],
    confidence: 0.95,
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.95 },
  },
  {
    world: WORLD,
    relation: 'cine:shows',
    args: [`${WORLD}:ent:shot-2`, `${WORLD}:ent:army-of-ash`],
    confidence: 0.4,
    license: 'CC-BY-4.0',
    prov: { source: 'analyzer', confidence: 0.4 },
  },
  {
    // §7.1: share-alike is outside the default allowlist — refused per record, with a report.
    world: WORLD,
    relation: 'cine:shows',
    args: [`${WORLD}:ent:shot-3`, `${WORLD}:ent:npc-renaud`],
    confidence: 0.9,
    license: 'CC-BY-SA-4.0',
    prov: { source: 'analyzer', confidence: 0.9 },
  },
  {
    // §7.2: never crosses a project boundary, whatever else is true of it.
    world: WORLD,
    relation: 'media:mentions',
    args: [`${WORLD}:ent:asset-9`, `${WORLD}:ent:npc-renaud`],
    confidence: 0.99,
    license: 'CC0-1.0',
    egress: 'local-only',
    prov: { source: 'mediastore', confidence: 0.99 },
  },
  {
    // §7.1 again, from the other side: no license at all, so no allowlist can admit it.
    world: WORLD,
    relation: 'cine:shows',
    args: [`${WORLD}:ent:shot-4`, `${WORLD}:ent:army-of-ash`],
    confidence: 0.9,
    prov: { source: 'analyzer', confidence: 0.9 },
  },
];

/** §4.1's arity>2 row: one claim inside the binary core, one outside it. */
export const ARITY_3_CLAIMS: readonly Claim[] = [
  {
    world: WORLD,
    relation: 'cine:shows',
    args: [`${WORLD}:ent:shot-7`, `${WORLD}:ent:npc-renaud`],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.7 },
  },
  {
    world: WORLD,
    relation: ARITY_3_EXTENSION.relation,
    args: [`${WORLD}:ent:npc-renaud`, 'cs:person:Q4204', 'cs:place:Q88'],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.4 },
  },
];

/**
 * §3.2 rule 1, folded at KGP 0.6.0 — **the registry types the position, and nothing else may.**
 *
 * INT-3 is the finding this closes: three participants rendered one observation three ways because
 * each read the argument's own syntax to decide whether it was a CURIE or a literal, so one fact
 * minted three claim ids and merged with nothing. The fold makes the `arg_types` token the only
 * evidence, and makes every other source of evidence a MUST NOT — the value's syntax, a grammar's
 * whitespace rule, what the value looks like.
 *
 * One claim crosses and four are refused, each refusal naming a different way the rule can be
 * broken. They are in the corpus rather than only in a unit test because a rule that has never
 * been seen to bite on a real pack is a rule nobody can cite.
 */
export const ARG_TYPE_CLAIMS: readonly Claim[] = [
  {
    // Conformant: koine types `cine:says` `id|string`, and that is how it travels.
    world: WORLD,
    relation: 'cine:says',
    args: [`${WORLD}:ent:npc-renaud`, { type: 'string', value: 'The ford holds.' }],
    license: 'CC0-1.0',
    prov: { source: 'worldsim', confidence: 1 },
  },
  {
    // The INT-3 defect itself: an utterance that happens to have no whitespace, emitted as a bare
    // identifier because it "looks like" one. The registry types the position `string`.
    world: WORLD,
    relation: 'cine:says',
    args: [`${WORLD}:ent:npc-renaud`, 'cs:phrase:hold'],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.6 },
  },
  {
    // The mirror image: an entity operand wrapped in a literal envelope at a position typed `id`.
    world: WORLD,
    relation: 'cine:commands',
    args: [`${WORLD}:ent:npc-renaud`, { type: 'string', value: `${WORLD}:ent:army-of-ash` }],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.6 },
  },
  {
    // Rule 5's `value^^type-curie`, which "cannot arise for a claim argument" once rule 1 has the
    // registry name the branch. Still legal in a §4.1 projection annotation; never inside
    // HASH_INPUT.
    world: WORLD,
    relation: 'cine:reads',
    args: [`${WORLD}:ent:frame-8846`, { type: 'typed', value: '3', datatype: 'ex:rank' }],
    license: 'CC-BY-4.0',
    prov: { source: 'analyzer', confidence: 0.8 },
  },
  {
    // The other case §3.2 names: a relation a participant minted and did not type. Not
    // canonicalizable — no default, no fallback, and the value's own syntax is not evidence.
    world: WORLD,
    relation: UNTYPED_EXTENSION.relation,
    args: [`${WORLD}:ent:npc-renaud`, `${WORLD}:ent:army-of-ash`],
    license: 'CC0-1.0',
    prov: { source: 'analyzer', confidence: 0.6 },
  },
];

/** One pack in the corpus, with the obligation it is here to exercise. */
export interface CorpusPack {
  readonly name: string;
  /** The clause this pack exists to exercise, in koine's own words. */
  readonly purpose: string;
  readonly source: string;
  readonly pack: GroundingPack;
  /** What the §5/§7 gate refused before the pack existed — reported, never dropped. */
  readonly rejected: readonly Rejection[];
}

function corpusPack(
  name: string,
  purpose: string,
  source: string,
  claims: readonly Claim[],
  producer: string,
): CorpusPack {
  const { admitted, rejected } = admitClaims(claims, { relations: ROUNDTRIP_RELATIONS });
  return {
    name,
    purpose,
    source,
    pack: buildPack(admitted, { producer, created: CREATED }),
    rejected,
  };
}

/** The corpus: five packs, each answering one property §4.1 or §3.2 lists as unexercised. */
export const ROUNDTRIP_CORPUS: readonly CorpusPack[] = [
  corpusPack(
    'binary-core',
    'Every §3.2 argument shape, both OWL-Time interval shapes (§4.1: time:hasTime → ' +
      'ProperInterval), an embedding model, non-scalar prov, and a KINP link relation.',
    'koine/specs/grounding-pack.md §3.2, §4.1',
    BINARY_CORE_CLAIMS,
    'analyzer',
  ),
  corpusPack(
    'convergence',
    'KGP §3.3: two producers, one claim id, "MERGE, provenance from both retained" — beside the ' +
      'same extraction before reconciliation, which mints its own id and does not merge.',
    'koine/specs/grounding-pack.md §3.3, §7',
    CONVERGENCE_CLAIMS,
    'worldsim',
  ),
  corpusPack(
    'filters',
    'KGP §7: the confidence, license-class and local-only axes, each with something that crosses ' +
      'and something the gate refuses with a report.',
    'koine/specs/grounding-pack.md §7, §7.1, §7.2',
    FILTER_CLAIMS,
    'analyzer',
  ),
  corpusPack(
    'arity-3',
    'KGP §4.1: a relation outside the binary core is omitted WITH a report, and the rest of the ' +
      'pack still crosses.',
    'koine/specs/grounding-pack.md §4.1 mapping table',
    ARITY_3_CLAIMS,
    'analyzer',
  ),
  corpusPack(
    'arg-types',
    'KGP §3.2 rule 1 (0.6.0, INT-3): the registry\'s arg_types token selects the rule an argument ' +
      'is emitted under, and a producer that reads the value instead — or reaches for the `^^` ' +
      'form, or asserts over a position nothing types — is refused at pack construction.',
    'koine/specs/grounding-pack.md §3.2 rule 1, rule 5',
    ARG_TYPE_CLAIMS,
    'analyzer',
  ),
];

/* ── the run ─────────────────────────────────────────────────────────────────────────── */

/**
 * The §7 axes, counted off a pack.
 *
 * §7 is normative that "these axes survive every serialization" — so the census of the recovered
 * pack must equal the census of the original, per encoding.  Counting them is the only way to say
 * that: a pack whose licenses all read `proprietary` after a round trip is still byte-comparable
 * record by record, but it is not the same pack to a §7.1 allowlist.
 */
export interface FilterCensus {
  /** §7's confidence filter, at the 0.9 floor the spec's own example uses. */
  readonly confidence_at_or_above_0_9: number;
  /** §7.1: the class each record's license falls in, as an allowlist reads it. */
  readonly license_classes: Readonly<Partial<Record<LicenseClass, number>>>;
  /** §7.1's admission ledger, as the manifest carries it. */
  readonly license_policy: Readonly<Record<string, number>>;
  /** §7.2: records that must never have crossed a boundary. Zero, in every encoding, always. */
  readonly local_only: number;
  /** §7/§3.3: `prov` records in total — a merge that lost one shows up here as a smaller number. */
  readonly provenance_records: number;
  /** §3.3: claim ids carrying more than one `prov` record — the merges that happened. */
  readonly merged_claims: number;
  /** §4.1: records carrying a `valid_time`, which the OWL-Time shape has to carry across. */
  readonly valid_time_records: number;
}

function records(pack: GroundingPack): readonly PackAssertion[] {
  return [...pack.assertions, ...pack.links];
}

export function censusOf(pack: GroundingPack): FilterCensus {
  const classes: Partial<Record<LicenseClass, number>> = {};
  let above = 0;
  let localOnly = 0;
  let provRecords = 0;
  let merged = 0;
  let validTime = 0;
  for (const record of records(pack)) {
    const licenseClass = classifyLicense(record.license);
    classes[licenseClass] = (classes[licenseClass] ?? 0) + 1;
    if ((record.confidence ?? record.provenance.confidence) >= 0.9) above += 1;
    if (record.egress !== 'exportable') localOnly += 1;
    const also = record.merged_provenance ?? [];
    provRecords += 1 + also.length;
    if (also.length > 0) merged += 1;
    if (record.valid_time !== undefined) validTime += 1;
  }
  return {
    confidence_at_or_above_0_9: above,
    license_classes: classes,
    license_policy: pack.manifest.license_policy,
    local_only: localOnly,
    provenance_records: provRecords,
    merged_claims: merged,
    valid_time_records: validTime,
  };
}

/** One encoding's verdict on one pack. */
export interface EncodingResult {
  readonly encoding: Encoding;
  /**
   * `JSON.stringify` of the recovered pack against the projected subset — bytes, key order
   * included, with no normalisation on either side.  The subset is the original pack minus what
   * the emitter reported as omitted, because §4.1 rule 1 promises losslessness "for every claim
   * it projects" and names the rest in the report.
   */
  readonly byte_identical: boolean;
  readonly claims_projected: number;
  /** §4.1 rule 2: recovered claims whose §3 id re-derives from the recovered canonical. */
  readonly ids_rederived: number;
  /** §4.1 rule 1: what the emitter declined to project, named rather than dropped. */
  readonly omitted: readonly OmittedClaim[];
  /** §4.1: annotations the reader had no home for — carried into the report, never dropped. */
  readonly unrecognised: readonly UnrecognisedAnnotation[];
  /** §7: the axes counted off the recovered pack agree with the original, class for class. */
  readonly filters_survive: boolean;
  readonly census: FilterCensus;
  /** §4.1: every `valid_time` travelled as `time:hasTime` → `time:ProperInterval`. */
  readonly owl_time_shape: boolean;
  readonly error?: string;
}

/** Serialize and re-parse, so nothing in the round trip rides on object identity. */
function overTheWire<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function viewOf(pack: GroundingPack, encoding: Encoding): ProjectionView {
  const projection = projectPack(pack);
  if (encoding === 'rdf-star') return overTheWire(projection.rdfStar);
  if (encoding === 'prov') return overTheWire(projection.prov);
  return overTheWire(projection.jsonLd);
}

const HAS_TIME = `${KGP_VOCABULARY.time}hasTime`;
const PROPER_INTERVAL = `${KGP_VOCABULARY.time}ProperInterval`;
const STATEMENT = `${AGORA_PROJECTION_NS}statement`;

/**
 * How many claim nodes in a view carry §4.1's OWL-Time shape.
 *
 * Read off the **encoded** view rather than off the pack, per encoding, because that is the
 * question: JSON-LD spells `time:ProperInterval` as an `@type` and RDF-star as a `termType`, and
 * "the emitter declares it in its context" is not the same as "the encoding carries it".
 */
function owlTimeNodes(view: ProjectionView, encoding: Encoding): number {
  if (encoding === 'json-ld') {
    const document = view as JsonLdProjection;
    let count = 0;
    for (const node of document['@graph']) {
      const graph = (node as Record<string, Json>)['@graph'];
      const first = Array.isArray(graph) ? graph[0] : undefined;
      const statement = (first as Record<string, Json> | undefined)?.[STATEMENT];
      const interval = (statement as Record<string, Json> | undefined)?.[HAS_TIME];
      if ((interval as Record<string, Json> | undefined)?.['@type'] === PROPER_INTERVAL) count += 1;
    }
    return count;
  }
  const { records: rows } = view as RdfStarProjection;
  return rows.filter((row) => {
    const interval = row.annotations[HAS_TIME];
    return interval?.termType === 'ProperInterval';
  }).length;
}

/** The original pack minus what the emitter declined to project — what rule 1 promises back. */
export function projectedSubset(pack: GroundingPack, omitted: readonly OmittedClaim[]): GroundingPack {
  const dropped = new Set(omitted.map((entry) => entry.claim));
  return {
    ...pack,
    assertions: pack.assertions.filter((record) => !dropped.has(record.claim)),
    links: pack.links.filter((record) => !dropped.has(record.claim)),
  };
}

/** Project one pack into one encoding, read it back, and say what held. */
export function roundTripEncoding(pack: GroundingPack, encoding: Encoding): EncodingResult {
  const emitted = projectPack(pack);
  const view = viewOf(pack, encoding);
  const expected = projectedSubset(pack, emitted.report.omitted);
  const base = {
    encoding,
    claims_projected: expected.assertions.length + expected.links.length,
    omitted: emitted.report.omitted,
  };
  try {
    const reading = readProjection(view, { relations: ROUNDTRIP_RELATIONS });
    const recovered = reading.pack;
    const rederived = records(recovered).filter(
      (record) => hashClaimInput(record.hash_input) === record.claim,
    ).length;
    return {
      ...base,
      byte_identical: JSON.stringify(recovered) === JSON.stringify(expected),
      ids_rederived: rederived,
      unrecognised: reading.report.unrecognised,
      filters_survive:
        canonicalJson(censusOf(recovered) as unknown as Json) ===
        canonicalJson(censusOf(expected) as unknown as Json),
      census: censusOf(recovered),
      owl_time_shape: owlTimeNodes(view, encoding) === censusOf(expected).valid_time_records,
    };
  } catch (error) {
    // A throw is a result, not a crash: `--check` has to be able to write down a red round trip.
    return {
      ...base,
      byte_identical: false,
      ids_rederived: 0,
      unrecognised: [],
      filters_survive: false,
      census: censusOf(pack),
      owl_time_shape: false,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    };
  }
}

/** One pack's verdict, across all three encodings. */
export interface PackResult {
  readonly name: string;
  readonly purpose: string;
  readonly source: string;
  readonly pack_id: string;
  readonly producer: string;
  readonly counts: Readonly<Record<string, number>>;
  /** What the §5/§7 gate refused before this pack existed, by code — §7.2's "report, never drop". */
  readonly refused: readonly { code: string; relation: string }[];
  readonly census: FilterCensus;
  readonly green: boolean;
  readonly encodings: readonly EncodingResult[];
}

export function roundTripPack(entry: CorpusPack): PackResult {
  const encodings = ENCODINGS.map((encoding) => roundTripEncoding(entry.pack, encoding));
  return {
    name: entry.name,
    purpose: entry.purpose,
    source: entry.source,
    pack_id: entry.pack.pack_id,
    producer: entry.pack.producer,
    counts: entry.pack.manifest.counts,
    refused: entry.rejected.map((rejection) => ({
      code: rejection.code,
      relation: rejection.relation,
    })),
    census: censusOf(entry.pack),
    green: encodings.every(isGreen),
    encodings,
  };
}

/** What a green encoding is: lossless, every id re-derived, the §7 axes intact, OWL-Time carried. */
export function isGreen(result: EncodingResult): boolean {
  return (
    result.error === undefined &&
    result.byte_identical &&
    result.ids_rederived === result.claims_projected &&
    result.filters_survive &&
    result.owl_time_shape &&
    result.census.local_only === 0
  );
}

/** The whole corpus, every encoding. */
export function runRoundTrip(corpus: readonly CorpusPack[] = ROUNDTRIP_CORPUS): readonly PackResult[] {
  return corpus.map(roundTripPack);
}
