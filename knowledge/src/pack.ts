/**
 * Building the KGP §2 GroundingPack the bridge hands to a consumer.
 *
 * A pack is content-addressed (§2.1): `pack_id = sha256(canonical(manifest ⊕ sorted(entities) ⊕
 * sorted(assertions) ⊕ sorted(links)))`, each element canonicalized per §3 and each list sorted
 * by element id. So two bridges given the same admitted claims emit the same `pack_id`, the same
 * way two producers emitting the same fact emit the same claim id — the property the whole
 * protocol is built on, applied one level up.
 *
 * Two things this deliberately does **not** do:
 *
 * - **It does not inline entity records.** A pack from this bridge carries claims and their
 *   provenance; the entities those claims reference are the producer's own records, fetched from
 *   the producer by the consumer that wants them. The bridge is a conduit with a gate, not a
 *   second copy of anybody's knowledge store.
 * - **It does not re-order or re-word a claim.** The record carries the exact `hash_input` bytes
 *   the id was taken over, so a consumer re-verifies the id with one SHA-256 and no
 *   re-implementation of §3.2 — which is the cheapest possible way to catch a bridge that
 *   normalized differently.
 */
import { canonicalJson, DIALECT_TIERS, SPEC_VERSIONS, type DialectTier, type Json } from '@agora/schemas';

import { assertionId, canonicalIdentifier, hashClaimInput, type Claim } from './claim.ts';
import type { AdmittedClaim } from './admission.ts';

/** `<namespace>` grammar for a producer, per the koine grounding-pack schema. */
const PRODUCER = /^[a-z][a-z0-9-]*$/;

/** A pack record's PROV-shaped provenance, as the §2 envelope carries it. */
export interface PackProvenance {
  readonly source: string;
  readonly confidence: number;
  readonly [key: string]: Json | undefined;
}

/** One assertion (or link) record in a pack. */
export interface PackAssertion {
  /** The KINP assertion-envelope id: `<producer>:claim:sha256-<hex>` (identity.md §7.1). */
  readonly id: string;
  /** The bare content-addressed claim id (§3) — what two producers dedup on. */
  readonly claim: string;
  readonly world: string;
  readonly relation: string;
  readonly args: readonly Json[];
  /** The exact §3.1 `HASH_INPUT` the id was taken over, so a consumer can re-verify it. */
  readonly hash_input: string;
  readonly provenance: PackProvenance;
  readonly license: string;
  /** Always `exportable` — a `local-only` record never reaches pack construction (§7.2). */
  readonly egress: 'exportable';
  readonly confidence?: number;
  readonly valid_time?: Json;
  readonly embedding_model?: string;
  /**
   * The **other** `prov` records merged onto this claim id (§3.3, §7).
   *
   * §7 is normative that "merges preserve **all** provenance for a shared `claim` id (multiple
   * `prov` records per claim)", and §3.3's worked example ends `→ MERGE, provenance from both
   * retained`. koine's `grounding-pack.schema.json` requires exactly one `provenance` **object**
   * on a record, so the first record stays there and the rest ride here: absent on an unmerged
   * record, so a single-source pack is byte-identical to what it was before merging existed.
   */
  readonly merged_provenance?: readonly PackProvenance[];
}

/**
 * A referenced entity record (§2). Modelled so the pack type is complete and so a consumer's
 * egress re-check reads every section — this bridge emits none of them (see the module note).
 */
export interface PackEntity {
  readonly csid: string;
  readonly entityType: string;
  readonly fields: Json;
  readonly provenance: PackProvenance;
  readonly license: string;
  readonly egress?: 'exportable';
}

/** A PROV-shaped activity/agent record the assertions reference (§2). */
export interface PackAgent {
  readonly id: string;
  readonly kind?: string;
  readonly egress?: 'exportable';
}

/** The self-describing pack manifest (§2). */
export interface PackManifest {
  readonly counts: Readonly<Record<string, number>>;
  readonly created: string;
  /** The §7.1 admission ledger: license id → record count. Covers every record in the pack. */
  readonly license_policy: Readonly<Record<string, number>>;
  readonly [key: string]: Json | undefined;
}

/**
 * A KGP §2 GroundingPack, in the JSON serialization (§4 — the lossless twin of the TSV).
 *
 * A `type` rather than an `interface` on purpose: only a type alias gets TypeScript's implicit
 * index signature, and without it a pack cannot be handed to `@agora/schemas`'s own §7.2
 * consumer-side check (`assertPackEgress` takes an open record). Making the egress enforcement
 * reachable is worth more than the nominal shape.
 */
export type GroundingPack = {
  readonly kgp_version: string;
  readonly pack_id: string;
  readonly producer: string;
  readonly worlds: readonly string[];
  readonly kind: 'snapshot' | 'delta';
  readonly basis: string | null;
  readonly dialect: DialectTier;
  readonly entities: readonly PackEntity[];
  readonly assertions: readonly PackAssertion[];
  readonly links: readonly PackAssertion[];
  readonly provenance: readonly PackAgent[];
  readonly manifest: PackManifest;
};

export interface PackOptions {
  /** The KINP namespace of the participant the claims came from. */
  readonly producer: string;
  /** Snapshot (default) or delta (§6). A delta must name the `pack_id` it applies against. */
  readonly kind?: 'snapshot' | 'delta';
  readonly basis?: string | null;
  /** Overrides the worlds derived from the claims — for a snapshot that declares its scope. */
  readonly worlds?: readonly string[];
  /** ISO-8601 UTC. Supplied by the caller: a clock read inside a builder is untestable. */
  readonly created: string;
}

/** Thrown when a pack cannot be built from what it was given. */
export class PackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PackError';
  }
}

/** Build the pack for a batch of already-admitted claims. Nothing is re-checked here. */
export function buildPack(
  admitted: readonly AdmittedClaim[],
  options: PackOptions,
): GroundingPack {
  if (!PRODUCER.test(options.producer)) {
    throw new PackError(
      `producer ${JSON.stringify(options.producer)} is not a KINP namespace ` +
        `(\`[a-z][a-z0-9-]*\`, identity.md §3.4)`,
    );
  }
  const kind = options.kind ?? 'snapshot';
  const basis = options.basis ?? null;
  if (kind === 'delta' && basis === null) {
    throw new PackError('a delta pack must name the pack_id it applies against (KGP §6)');
  }
  if (kind === 'snapshot' && basis !== null) {
    throw new PackError('a snapshot has no basis (KGP §6) — only a delta applies against one');
  }

  const rawAssertions: PackAssertion[] = [];
  const rawLinks: PackAssertion[] = [];
  for (const entry of admitted) {
    (entry.link ? rawLinks : rawAssertions).push(recordFor(entry, options.producer));
  }
  const assertions = mergeConverged(rawAssertions);
  const links = mergeConverged(rawLinks);
  assertions.sort(byId);
  links.sort(byId);

  const worlds =
    options.worlds !== undefined
      ? [...options.worlds].map(canonicalIdentifier).sort(byBytes)
      : [...new Set(admitted.map((entry) => canonicalIdentifier(entry.claim.world)))].sort(byBytes);
  if (worlds.length === 0) {
    throw new PackError('a pack is scoped to at least one world (KGP §2, KINP §5)');
  }

  const manifest: PackManifest = {
    counts: { entities: 0, assertions: assertions.length, links: links.length },
    created: options.created,
    license_policy: licensePolicy([...assertions, ...links]),
  };

  const body = {
    kgp_version: SPEC_VERSIONS.kgp,
    producer: options.producer,
    worlds,
    kind,
    basis,
    dialect: dialectOf(admitted),
    entities: [] as readonly PackEntity[],
    assertions,
    links,
    provenance: [] as readonly PackAgent[],
    manifest,
  };
  // Written in the §2 envelope's own order (`kgp_version / pack_id / producer / …`), which is
  // also the order {@link GroundingPack} declares. `{ ...body, pack_id }` would put the address
  // last, and a pack is compared byte for byte through the §4.1 round trip — key order included.
  const { kgp_version, ...rest } = body;
  return { kgp_version, pack_id: packId(body), ...rest };
}

/**
 * §2.1's content address over a pack body: the canonical bytes of the manifest and the three
 * id-sorted record lists. `canonicalJson` supplies the byte discipline (sorted keys, no
 * insignificant whitespace) that §3 requires of every content address in the fabric.
 */
export function packId(body: {
  readonly manifest: PackManifest;
  readonly entities: readonly PackEntity[];
  readonly assertions: readonly PackAssertion[];
  readonly links: readonly PackAssertion[];
}): string {
  // One cast, at the hashing boundary: every field above is JSON by construction, but the
  // structural types above do not carry `Json`'s index signature.
  const parts = {
    manifest: body.manifest,
    entities: body.entities,
    assertions: body.assertions,
    links: body.links,
  } as unknown as Json;
  return hashClaimInput(canonicalJson(parts));
}

/** The highest dialect tier any admitted claim needs — what a consumer must be able to evaluate. */
export function dialectOf(admitted: readonly AdmittedClaim[]): DialectTier {
  let highest = 0;
  for (const entry of admitted) {
    highest = Math.max(highest, DIALECT_TIERS.indexOf(entry.row.tier));
  }
  return DIALECT_TIERS[highest] ?? 'grounding-only';
}

function recordFor(entry: AdmittedClaim, producer: string): PackAssertion {
  const claim: Claim = entry.claim;
  const confidence = claim.prov?.confidence ?? claim.confidence ?? 1;
  const provenance: PackProvenance = {
    ...claim.prov,
    source: claim.prov?.source ?? producer,
    confidence,
  };
  return {
    id: assertionId(producer, entry.id),
    claim: entry.id,
    world: canonicalIdentifier(claim.world),
    relation: claim.relation,
    args: claim.args as readonly Json[],
    hash_input: entry.canonical,
    provenance,
    license: claim.license ?? '',
    egress: 'exportable',
    ...(claim.confidence === undefined ? {} : { confidence: claim.confidence }),
    ...(claim.valid_time === undefined ? {} : { valid_time: claim.valid_time }),
    ...(claim.embedding_model === undefined ? {} : { embedding_model: claim.embedding_model }),
  };
}

/**
 * §3.3's merge: records that minted the **same** claim id become one record retaining **all**
 * their provenance.
 *
 * This is the property the whole protocol is built on, one level up from the hash. Two producers
 * that reduced the same fact to the same bytes mint the same id (§3.1) — §3.3's worked example
 * ends `→ identical HASH_INPUT → identical claim_id → MERGE, provenance from both retained` —
 * and §7 makes the retention normative: "merges preserve **all** provenance for a shared `claim`
 * id". Emitting the two records side by side instead would hand a consumer two rows keyed by one
 * id and leave the merge (and its provenance) to them.
 *
 * **Deterministic, because §2.1 is a content address.** The surviving record is chosen by
 * canonical bytes rather than by arrival order, so the same claims in any order still build the
 * same pack — the property `pack.test.ts` pins.
 *
 * **Loud where §3.3 is silent.** §3.3 says provenance merges; it says nothing about which
 * `license`, `confidence` or `valid_time` wins when two records carrying one claim id disagree
 * on them. Picking one silently would drop a §7.1 ledger entry or a §7 filter axis on the floor,
 * so a disagreement outside `provenance` is a {@link PackError} naming the field.
 */
function mergeConverged(records: readonly PackAssertion[]): PackAssertion[] {
  const groups = new Map<string, PackAssertion[]>();
  for (const record of records) {
    const group = groups.get(record.claim);
    if (group === undefined) groups.set(record.claim, [record]);
    else group.push(record);
  }
  const merged: PackAssertion[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    if (first === undefined) continue;
    if (group.length === 1) {
      merged.push(first);
      continue;
    }
    // Sorted by the record's FULL canonical bytes, provenance included: within a group the rest
    // of the record is identical by construction (see below), so provenance is the only thing
    // that can order them — and it has to, or which `prov` record survives as the primary would
    // depend on arrival order and §2.1's address would stop being one.
    const sorted = [...group].sort((a, b) =>
      byBytes(canonicalJson(a as unknown as Json), canonicalJson(b as unknown as Json)),
    );
    const base = sorted[0] as PackAssertion;
    const rest = sorted.slice(1);
    for (const other of rest) assertOnlyProvenanceDiffers(base, other);
    // Deduped by canonical bytes: two producers that reported *identically* are one record of
    // "who told us this", not two. A different confidence or source is a different record.
    const seen = new Set([canonicalJson(base.provenance as unknown as Json)]);
    const also: PackProvenance[] = [];
    for (const other of rest) {
      const bytes = canonicalJson(other.provenance as unknown as Json);
      if (seen.has(bytes)) continue;
      seen.add(bytes);
      also.push(other.provenance);
    }
    // Spread-then-add, so `merged_provenance` lands last: a pack is compared byte for byte
    // through the §4.1 round trip, and key order is part of what round-trips.
    merged.push(also.length === 0 ? base : { ...base, merged_provenance: also });
  }
  return merged;
}

/** A record's canonical bytes without its provenance — what a merge must agree on. */
function recordBytes(record: PackAssertion): string {
  const rest: Record<string, Json> = { ...(record as unknown as Record<string, Json>) };
  delete rest.provenance;
  delete rest.merged_provenance;
  return canonicalJson(rest as unknown as Json);
}

function assertOnlyProvenanceDiffers(base: PackAssertion, other: PackAssertion): void {
  if (recordBytes(base) === recordBytes(other)) return;
  throw new PackError(
    `two records mint the claim id ${base.claim} but disagree outside their provenance: ` +
      `${recordBytes(base)} vs ${recordBytes(other)}. KGP §3.3 merges the provenance of a shared ` +
      `claim id and §7 keeps all of it, but neither says which license, confidence or valid_time ` +
      `wins — so this build refuses rather than dropping one of them silently`,
  );
}

/** license id → record count, covering every record in the pack (§7.1). */
function licensePolicy(records: readonly PackAssertion[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const record of records) {
    counts[record.license] = (counts[record.license] ?? 0) + 1;
  }
  return counts;
}

function byId(a: PackAssertion, b: PackAssertion): number {
  return byBytes(a.id, b.id);
}

function byBytes(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
