/**
 * A KGP claim as a producer submits it, and the §3 byte discipline that gives it its id.
 *
 * This is the one piece of the bridge that MUST be identical in every producer: KGP §3 is
 * normative that "cross-producer claim dedup works **only** if every producer reduces a claim
 * to the identical byte string before hashing", and ADR-0006 is the record of *why* that byte
 * discipline is koine's own rather than borrowed from RDF-star/JSON-LD — those model graphs and
 * annotations, and claim identity lives a layer below, in bytes.
 *
 * What is hashed is only the claim's identity-bearing content (§3.1) — `world`, `relation` and
 * the arguments. `confidence`, `embedding_model`, `valid_time`, `license`, `egress` and all of
 * `prov` are deliberately **excluded**, which is the whole point: the same fact from two
 * producers mints the same id and merges, while both provenance records survive (§3.3).
 *
 * **That convergence is domain-scoped, and KINP 0.4.0 says so out loud (§6, MA-3).** "Two
 * producers" means two producers re-expressing against the canonical entity of **one** identity
 * authority. A federation has more than one holder of that role, hence more than one canonical
 * entity per referent and more than one `…:world:consensus-reality` (§5) — and `world` is inside
 * the hash, so the same fact stamped in two domains mints **two** claim ids. That is
 * **conformant, not a defect**, and nothing here should be built to paper over it: the
 * cross-domain instrument is the §4 equivalence view (`same_as` over the entities,
 * `world_aligns_with` over the worlds), read at query time, never a shared hash. `claim.test.ts`
 * pins that reading so it cannot quietly become a dedup bug somebody "fixes".
 *
 * The signature that fixes arity and argument order is the shared registry's, never the
 * producer's ({@link canonicalClaim} takes the registry row) — so nothing here is specific to
 * whoever is submitting, and a producer cannot decide its own argument order.
 */
import { createHash } from 'node:crypto';

import type { ArgType, Json, RelationRow } from '@agora/schemas';

/** Thrown when a claim cannot be reduced to a canonical byte string at all. */
export class ClaimError extends Error {
  /** The rejection code `admitClaims` (./admission.ts) grades this failure as. */
  readonly code:
    | 'arity-mismatch'
    | 'malformed-argument'
    | 'malformed-world'
    | 'argument-type-mismatch'
    | 'untyped-position';

  constructor(message: string, code: ClaimError['code'] = 'malformed-argument') {
    super(message);
    this.name = 'ClaimError';
    this.code = code;
  }
}

/**
 * A literal argument (§3.2 rule 5), in the envelope a producer hands it over in.
 *
 * **The envelope does not decide the rule — the registry does.** KGP 0.6.0 folded INT-3: rule 1's
 * `arg_types` token at a position selects rule 3 or the rule 5 branch, and a producer "MUST NOT
 * infer the type from the argument's own syntax, from a grammar's whitespace rule, or from what
 * the value looks like". So this envelope is a *declaration* that is CHECKED against the
 * registry's token ({@link canonicalArgument}) and refused when the two disagree; it is no longer
 * what tells an identifier apart from a literal.
 *
 * `typed` is the one member with no `arg_types` token, and deliberately: rule 5 says the `^^`
 * form "cannot arise for a claim argument", because rule 1 has already named the branch. It
 * survives here because the form is still legal where a literal appears OUTSIDE `HASH_INPUT` — a
 * §4.1 projection annotation, which `projection.ts` reads and writes — and {@link
 * canonicalArgument} refuses it outright for a claim argument.
 */
export type ClaimLiteral =
  | { readonly type: 'string'; readonly value: string }
  | { readonly type: 'integer'; readonly value: number }
  | { readonly type: 'decimal'; readonly value: number }
  | { readonly type: 'boolean'; readonly value: boolean }
  | { readonly type: 'datetime'; readonly value: string }
  /** `value^^type-curie` — legal in a §4.1 projection annotation, never in a claim argument. */
  | { readonly type: 'typed'; readonly value: string; readonly datatype: string };

/** One argument of a claim: an identifier CURIE, or a literal — the registry says which. */
export type ClaimArgument = string | ClaimLiteral;

/**
 * PROV-shaped provenance (KGP §2/§7). `source` is required because "who told us this" must
 * always be answerable — it is what the merge-review queue and the trust filter read.
 */
export interface ClaimProvenance {
  /** Acquisition source: a KINP namespace, or an external authority. */
  readonly source: string;
  readonly confidence?: number;
  readonly [key: string]: Json | undefined;
}

/** A claim as it arrives from a producer — the KINP assertion envelope (identity.md §7.1). */
export interface Claim {
  /** The world this is asserted in (KINP §5), as a canonical CURIE. */
  readonly world: string;
  /** A relation name from the shared vocabulary. An unregistered one is rejected, not coined. */
  readonly relation: string;
  /** Arguments in the registry's published order — arity and order are not producer-dependent. */
  readonly args: readonly ClaimArgument[];
  /** Excluded from the hash (§3.1); a first-class filter (§7). */
  readonly confidence?: number;
  /** Excluded from the hash (§3.1). */
  readonly valid_time?: Json;
  /** Excluded from the hash (§3.1) — a consumer whose model differs re-embeds (§9 decision 2). */
  readonly embedding_model?: string;
  readonly prov?: ClaimProvenance;
  /** SPDX id or ecosystem pseudo-id; the §7.1 admission axis. Rides on the record, not the hash. */
  readonly license?: string;
  /** The §7.2 egress class, when the record carries its own. */
  readonly egress?: string;
  /** The id the producer minted, when it minted one. Re-derived here and cross-checked. */
  readonly id?: string;
}

/** True when an argument is a typed literal rather than an identifier. */
export function isClaimLiteral(value: unknown): value is ClaimLiteral {
  return typeof value === 'object' && value !== null && 'type' in value && 'value' in value;
}

/** `[A-Za-z0-9][A-Za-z0-9._-]*` — the segment grammar shared by KINP ids and `cs:` entity ids. */
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * An identifier argument in canonical CURIE form (§3.2 rule 3): NFC, with the namespace and
 * kind segments lowercased. The local id is opaque and is never case-folded — `cs:culture:Q11768`
 * and `worldsim:world:alderforest:ent:npc-renaud` both survive verbatim below their kind.
 *
 * A **provisional-local** id (`analyzer:local:ent:e-8842`, §3.3) is emitted as-is: it will
 * re-normalize once the resolver reconciles it (KINP §6), so folding it here would only mint a
 * second id for a reference that is already known to be temporary.
 *
 * The IRI form is never accepted — §3.2 rule 3 is explicit that arguments are emitted as the
 * canonical CURIE, "never the IRI".
 */
export function canonicalIdentifier(value: string): string {
  const nfc = value.normalize('NFC');
  const parts = nfc.split(':');
  if (parts.length < 3 || parts.some((part) => part === '' || /\s/.test(part))) {
    throw new ClaimError(
      `${show(value)} is not a CURIE identifier (\`<namespace>:<kind>:<local-id>\`, KINP §3.2)`,
    );
  }
  const [namespace = '', second = ''] = parts;
  if (!SEGMENT.test(namespace) || !SEGMENT.test(second)) {
    throw new ClaimError(`${show(value)} has a namespace or kind segment outside the grammar`);
  }
  // A provisional-local id is emitted as-is; it re-normalizes post-reconciliation (§3.2 rule 3).
  if (second.toLowerCase() === 'local') return nfc;
  const worldScoped = parts.length >= 5 && second.toLowerCase() === 'world';
  const kindIndex = worldScoped ? 3 : 1;
  const kind = parts[kindIndex];
  if (kind === undefined || !SEGMENT.test(kind)) {
    throw new ClaimError(`${show(value)} has no kind segment at position ${String(kindIndex + 1)}`);
  }
  const out = [...parts];
  out[0] = namespace.toLowerCase();
  out[1] = second.toLowerCase();
  out[kindIndex] = kind.toLowerCase();
  return out.join(':');
}

/** A literal argument's canonical byte form (§3.2 rule 5). */
export function canonicalLiteral(literal: ClaimLiteral): string {
  switch (literal.type) {
    case 'string':
      return quote(literal.value);
    case 'integer':
      if (!Number.isSafeInteger(literal.value)) {
        throw new ClaimError(`integer literal ${String(literal.value)} is not a safe integer`);
      }
      // String() already yields base-10 with no leading zeros, no `+`, and `-0` → `0`.
      return String(literal.value);
    case 'decimal':
      return canonicalDecimal(literal.value);
    case 'boolean':
      return literal.value ? 'true' : 'false';
    case 'datetime':
      return canonicalDateTime(literal.value);
    case 'typed':
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*:[^\s:]+$/.test(literal.datatype)) {
        throw new ClaimError(`${show(literal.datatype)} is not a type CURIE (\`prefix:name\`)`);
      }
      return `${quote(literal.value)}^^${literal.datatype.normalize('NFC')}`;
  }
}

/**
 * One argument, emitted under the rule the REGISTRY types its position with (§3.2 rule 1).
 *
 * `type` is the `arg_types` token at this position, and it is the only thing that selects the
 * rule: `id` → rule 3, anything else → that branch of rule 5. The argument's own shape is checked
 * against the token and never consulted to choose it — "the whitespace-free rendering of a short
 * span is exactly the heuristic that produced the divergence this rule exists to stop" (INT-3).
 *
 * A disagreement is REFUSED rather than coerced. Coercing would mint a `claim` id under a rule the
 * registry did not name, which is the same divergence wearing a helpful face.
 */
export function canonicalArgument(argument: ClaimArgument, type: ArgType): string {
  if (type === 'id') {
    if (typeof argument !== 'string') {
      throw new ClaimError(
        `the registry types this position \`id\` (§3.2 rule 3, a canonical CURIE) but the claim ` +
          `carries a ${isClaimLiteral(argument) ? `${argument.type} literal` : 'non-identifier'} — ` +
          `a producer emits an argument under the rule its position is typed with (rule 1)`,
        'argument-type-mismatch',
      );
    }
    return canonicalIdentifier(argument);
  }
  if (typeof argument === 'string') {
    throw new ClaimError(
      `the registry types this position \`${type}\` (§3.2 rule 5) but the claim carries a bare ` +
        `identifier ${show(argument)} — a literal argument travels in its literal envelope, and ` +
        `the registry's token is what names the branch (rule 1)`,
      'argument-type-mismatch',
    );
  }
  if (!isClaimLiteral(argument)) {
    throw new ClaimError(`${show(String(argument))} is neither an identifier nor a literal`);
  }
  if (argument.type === 'typed') {
    throw new ClaimError(
      `rule 5's \`value^^type-curie\` form cannot arise for a claim argument — rule 1 has the ` +
        `registry name the branch (here: \`${type}\`), so the \`^^\` form is closed off inside ` +
        `HASH_INPUT and remains available only in a §4.1 projection annotation, which carries no ` +
        `claim identity`,
      'argument-type-mismatch',
    );
  }
  if (argument.type !== type) {
    throw new ClaimError(
      `the registry types this position \`${type}\` but the claim declares a ` +
        `\`${argument.type}\` literal — the two must agree, and the registry is the one that ` +
        `decides (§3.2 rule 1)`,
      'argument-type-mismatch',
    );
  }
  return canonicalLiteral(argument);
}

/**
 * `HASH_INPUT` for a claim (§3.1): `world · "|" · relation · "(" · arg1 · "," · … · ")"`, with
 * no insignificant whitespace anywhere (rule 6).
 *
 * `row` is the **registry's** published signature, so arity is checked, every argument is emitted
 * under the rule that position's `arg_types` token names (rule 1), and a symmetric relation's
 * operands are sorted ascending before emission (rule 2) — which is what makes `same_as(a,b)` and
 * `same_as(b,a)` one claim.
 */
export function canonicalClaim(claim: Claim, row: RelationRow): string {
  if (claim.relation !== row.relation) {
    throw new ClaimError(
      `claim relation ${show(claim.relation)} does not match the registry row ${show(row.relation)}`,
    );
  }
  if (claim.args.length !== row.arity) {
    throw new ClaimError(
      `${row.relation} is published with arity ${String(row.arity)} (${row.argRoles.join(', ')}) ` +
        `but the claim carries ${String(claim.args.length)} argument(s) — arity and argument ` +
        `order are the registry's, not the producer's (KGP §3.2 rule 1)`,
      'arity-mismatch',
    );
  }
  let world: string;
  try {
    world = canonicalIdentifier(claim.world);
  } catch (error) {
    throw new ClaimError(
      `world: ${error instanceof Error ? error.message : String(error)}`,
      'malformed-world',
    );
  }
  const types = claim.args.map((_, index) => argTypeAt(row, index));
  const args = claim.args.map((argument, index) => canonicalArgument(argument, types[index]!));
  if (row.symmetric) args.sort(byBytes);
  return `${world}|${row.relation}(${args.join(',')})`;
}

/**
 * The `arg_types` token typing one argument position, or a refusal (§3.2, "A position the registry
 * does not type").
 *
 * **There is no default and no fallback.** `id` is not a default, `string` is not a default, and
 * the value's own syntax is not evidence. A position the registry does not type is not
 * canonicalizable, so a producer refuses to mint the id rather than guessing one no other
 * participant would mint — failing closed is the cheap side of the trade, because the cost of
 * refusing is fetching a current registry and the cost of guessing is a claim that merges with
 * nothing and is discovered only by its absence.
 */
function argTypeAt(row: RelationRow, index: number): ArgType {
  const type = row.argTypes?.[index];
  if (type === undefined) {
    throw new ClaimError(
      `${row.relation} argument ${String(index + 1)} (${row.argRoles[index] ?? '?'}) carries no ` +
        `\`arg_types\` token in this registry copy, so it is not canonicalizable (KGP §3.2): ` +
        `there is no default and no fallback. Obtain a registry copy that types the position, or ` +
        `publish the missing types, before asserting the claim`,
      'untyped-position',
    );
  }
  return type;
}

/** `sha256-<lowerhex>` of a `HASH_INPUT` (§3.1). SHA-256 is mandated for interoperability. */
export function hashClaimInput(input: string): string {
  return `sha256-${createHash('sha256').update(input, 'utf8').digest('hex')}`;
}

/** The content-addressed claim id of one claim under its published signature (§3). */
export function claimId(claim: Claim, row: RelationRow): string {
  return hashClaimInput(canonicalClaim(claim, row));
}

/**
 * The KINP assertion-envelope id a pack record carries (identity.md §7.1):
 * `<namespace>:claim:<claim-id>`. The namespace is the *minting* producer's; the claim id
 * inside it is content-addressed, so two producers' envelopes carry the same id after the colon
 * and dedup on it.
 */
export function assertionId(namespace: string, id: string): string {
  return `${namespace}:claim:${id}`;
}

/* ── literal canonicalization ────────────────────────────────────────────────────────── */

/** NFC, wrapped in `"`, with inner `"` and `\` backslash-escaped — and no other escapes. */
function quote(value: string): string {
  return `"${value.normalize('NFC').replace(/[\\"]/g, (char) => `\\${char}`)}"`;
}

/** ISO-8601 in UTC, `Z` suffix, millisecond precision fixed (§3.2 rule 5). */
function canonicalDateTime(value: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) {
    throw new ClaimError(`${show(value)} is not a date/time literal`);
  }
  return at.toISOString();
}

/**
 * Shortest round-tripping base-10, no trailing zeros, no exponent unless |exp| ≥ 16, lowercase
 * `e` (§3.2 rule 5).
 *
 * JavaScript's own `String(n)` is the shortest round-tripping form but switches to exponential
 * at 1e21 / 1e-7 rather than at the rule's ±16, so the digits are taken from it and the
 * *placement* of the point is redone here. A positive exponent carries no `+`: the rule names
 * only a lowercase `e`, and a sign that carries no information is one more byte two producers
 * could disagree about.
 */
export function canonicalDecimal(value: number): string {
  if (!Number.isFinite(value)) {
    throw new ClaimError(`decimal literal ${String(value)} is not a finite number`);
  }
  if (value === 0) return '0';
  const sign = value < 0 ? '-' : '';
  const [digits, exponent] = shortestDigits(Math.abs(value));
  const scientific = exponent + digits.length - 1;
  if (Math.abs(scientific) >= 16) {
    const first = digits.slice(0, 1);
    const rest = digits.slice(1);
    const mantissa = rest === '' ? first : `${first}.${rest}`;
    return `${sign}${mantissa}e${String(scientific)}`;
  }
  if (exponent >= 0) return `${sign}${digits}${'0'.repeat(exponent)}`;
  const point = digits.length + exponent;
  if (point > 0) return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
  return `${sign}0.${'0'.repeat(-point)}${digits}`;
}

/**
 * The shortest round-tripping digits of a positive finite number and their base-10 exponent:
 * `value === Number(digits) * 10 ** exponent`, with no leading or trailing zeros in `digits`.
 */
function shortestDigits(value: number): [string, number] {
  const text = String(value);
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(text);
  if (match === null) throw new ClaimError(`cannot canonicalize the decimal ${text}`);
  const [, whole = '', fraction = '', exponent = '0'] = match;
  const stripped = `${whole}${fraction}`.replace(/^0+/, '');
  const trimmed = stripped.replace(/0+$/, '');
  const scale = Number(exponent) - fraction.length + (stripped.length - trimmed.length);
  return [trimmed, scale];
}

/** Ascending by code unit — the ordering §3.2 rule 2 sorts a symmetric relation's operands by. */
function byBytes(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function show(value: string): string {
  return JSON.stringify(value);
}
