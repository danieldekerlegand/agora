/**
 * The **exchange record** — KCS §9, read as koine ratified it (0.4.0, 2026-09-12).
 *
 * `facts.ts` reads the data planes: what a frame *said* in KGP/KMI/KINP shapes. This module
 * reads the other thing a producer may put on its own stream — a record that an exchange
 * happened: what was called, by whom, under what ceiling, and how it ended.
 *
 * ## Why this file was rewritten
 *
 * It used to read an `ObservedSpan` this repository invented, under a "KCS emitted-telemetry
 * extension" that did not exist: `tasks/chief/completed/55-kcs-observability-rewrite.json`
 * declared itself *gated on the ratified koine extension* and shipped the shape anyway, so
 * three ratified §5 predicates were being decided off a document koine had never written.
 * `schemas/src/conformance/gated-ship-report.ts` is the gate that refuses to let that go
 * quiet, `docs/reference/uncontracted-surfaces.md` §1.1 argues the finding, and
 * `docs/reference/koine-adr-kcs-emitted-telemetry.md` was the proposal that closed it. koine
 * folded that proposal as **§9 (the exchange record)** together with **§5.1 (evidence
 * precedence)**, and this module now reads §9's fields and no others.
 *
 * Three things the rewrite changed, each of which the old reader got wrong:
 *
 * * **The record's fields are koine's.** `callee` not `provider`, `refs` not `entities`,
 *   `capability` as KCB §7.1's `{ name, version }` **pair** rather than a bare name, and
 *   `ceiling`/`spend` as objects that each **state their unit** (§9c) rather than two loose
 *   integers. An amount carrying no unit is *not evidence* — never *within*, never zero.
 * * **`status` is a closed four-token enum** (§9d). An absent or unrecognised token reads
 *   `unknown` and MUST NOT be mapped onto a neighbour; the token that was there is kept and
 *   reported as unrecognised instead.
 * * **`tier` is the provenance trust tier and no other axis** (§9e). Three axes in this
 *   fabric are called *tier*; a record carrying KCB's **price** tier (`free`/`paid`) or a
 *   ladder rung in that field is a **non-conformant record**, and §5.1(e) says a runner
 *   reports it as one rather than comparing it. This tree's own sample emitters were doing
 *   exactly that, which is why the fixtures moved in the same change.
 *
 * A record is its emitter's assertion and nobody else's (§9g): nothing here composes a
 * record, completes a field an emitter left absent, or rewrites one. What a record is
 * *worth* against an outcome the runner observed itself is §5.1, and that lives next door in
 * {@link ./evidence.ts} — read there, not here.
 *
 * The recognition rule is §9(b)'s discriminator and nothing else: a frame is a record when
 * it says `kind: "exchange"`. A KGP delta must never be re-read as an invocation, and the
 * old `span:` envelope is gone with the rest of the invented shape.
 */
import { isJsonObject, type Json, type JsonObject } from '@agora/schemas';

import { strings } from './json.ts';

/** §9(b)'s discriminator. The one token that makes a frame a record of this shape. */
export const EXCHANGE_KIND = 'exchange';

/**
 * KCB §4's five verbs, closed **by reference** (§9b): KCB owns the set, so this list is a
 * mirror and a token outside it is unrecognised — never mapped onto a neighbour.
 */
export const EXCHANGE_VERBS = ['discover', 'describe', 'invoke', 'subscribe', 'fetch'] as const;
export type ExchangeVerb = (typeof EXCHANGE_VERBS)[number];

/** §9(d)'s closed enum. Exactly four tokens, and a record carries one of them. */
export const EXCHANGE_STATUSES = ['ok', 'refused', 'failed', 'unknown'] as const;
export type ExchangeStatus = (typeof EXCHANGE_STATUSES)[number];

/**
 * §9(e)'s axis: koine's `policy/trust-tiers.json`. NOT KGP §5's dialect tier and NOT KCB's
 * `cost.tier` price, both of which are called *tier* elsewhere in this fabric.
 */
export const TRUST_TIERS = ['curated', 'acquired', 'synthetic', 'personal'] as const;

/** KCB §7.1's identity pair (§9b) — never the name alone. `0.0.0` is §7.1's unknown-version. */
export interface ExchangeCapability {
  name: string;
  /** Absent reads *unstated*, never *any version*. */
  version?: string | undefined;
}

/**
 * A KCB §5 quantity with the unit it denominates in (§9c).
 *
 * `unit` is absent only when the emitter omitted it, and that absence is load-bearing: an
 * un-denominated amount is not evidence for `cost_within_ceiling`, so it is kept as stated
 * rather than defaulted to the observer's own unit.
 */
export interface ExchangeAmount {
  budget_units: number;
  unit?: string | undefined;
  /** §9(c): the issuing host, SHOULD be present where the exchange crossed a domain. */
  issuer?: string | undefined;
}

/** W3C Trace Context Level 1 values **as propagated** (§9e) — never minted here. */
export interface ExchangeTrace {
  trace_id: string;
  parent_id?: string | undefined;
}

/** One exchange as its emitter reported it (§9b) — ids and scalars, never payloads. */
export interface ExchangeRecord {
  /** One of KCB §4's five, or undefined when the token was outside the set. */
  verb?: ExchangeVerb | undefined;
  capability?: ExchangeCapability | undefined;
  caller?: string | undefined;
  callee?: string | undefined;
  /**
   * `null` is the emitter's positive "this exchange is not world-scoped"; `undefined` is
   * *unstated*, which §9(b) forbids reading as `null` — the distinction §5's
   * `source_world_is(asset, world|null)` already draws.
   */
  world?: string | null | undefined;
  /** The provenance trust tier the deciding participant resolved. Absent = unresolved. */
  tier?: string | undefined;
  /** Always present: §9(b) says an absent or unrecognised token *reads* `unknown`. */
  status: ExchangeStatus;
  /** §9(d): permitted with `refused` and `failed`, forbidden with `ok`. */
  status_detail?: string | undefined;
  ceiling?: ExchangeAmount | undefined;
  spend?: ExchangeAmount | undefined;
  started_at?: string | undefined;
  ended_at?: string | undefined;
  /** KINP ids the exchange touched, as the emitter listed them. Empty = unstated. */
  refs: string[];
  trace?: ExchangeTrace | undefined;
  /**
   * Ways this record departs from §9, in the emitter's own terms.
   *
   * Kept rather than corrected, because §9(g) forbids an observer to rewrite a field and
   * §5.1(e) requires a runner to **report** a non-conformant record instead of comparing
   * it. An empty array is a record that said nothing §9 refuses.
   */
  defects: string[];
}

/**
 * The record a frame carries, or `undefined` when it carries none.
 *
 * Recognition is §9(b)'s discriminator and nothing else — `kind: "exchange"`. A record that
 * then turns out to omit a REQUIRED field is still read (§9b's `status` row says so in
 * terms: *a defect in the emitter never licenses an inference in the reader*); what it omits
 * lands in {@link ExchangeRecord.defects}.
 */
export function readExchangeRecord(value: Json | undefined): ExchangeRecord | undefined {
  if (!isJsonObject(value)) return undefined;
  if (value.kind !== EXCHANGE_KIND) return undefined;

  const defects: string[] = [];
  const record: ExchangeRecord = { status: 'unknown', refs: strings(value.refs), defects };

  const verb = text(value.verb);
  if (verb === undefined) defects.push('no `verb` — §9(b) requires one');
  else if (isVerb(verb)) record.verb = verb;
  else defects.push(`\`verb\` ${verb} is not one of KCB §4's five — unrecognised, not mapped`);

  const capability = readCapability(value.capability, defects);
  if (capability !== undefined) record.capability = capability;

  const caller = text(value.caller);
  const callee = text(value.callee);
  if (caller === undefined) defects.push('no `caller` — §9(b) requires both parties');
  else record.caller = caller;
  if (callee === undefined) defects.push('no `callee` — §9(b) requires both parties');
  else record.callee = callee;

  // `null` is a stated fact and `undefined` is not; §9(b) forbids collapsing them.
  if (value.world === null) record.world = null;
  else {
    const world = text(value.world);
    if (world !== undefined) record.world = world;
  }

  const tier = text(value.tier);
  if (tier !== undefined) {
    record.tier = tier;
    if (!TRUST_TIERS.includes(tier as (typeof TRUST_TIERS)[number])) {
      defects.push(
        `\`tier\` ${tier} is not a provenance trust tier — §9(e) reserves this field for that ` +
          `axis, and a price tier or a ladder rung in it is a non-conformant record`,
      );
    }
  }

  readStatus(value, record, defects);
  const ceiling = readAmount(value.ceiling, 'ceiling', defects);
  if (ceiling !== undefined) record.ceiling = ceiling;
  const spend = readAmount(value.spend, 'spend', defects);
  if (spend !== undefined) record.spend = spend;
  if (
    record.ceiling?.unit !== undefined &&
    record.spend?.unit !== undefined &&
    record.ceiling.unit !== record.spend.unit
  ) {
    defects.push(
      `\`spend\` is denominated in ${record.spend.unit} against a ceiling in ` +
        `${record.ceiling.unit} — §9(c) forbids converting either into the other`,
    );
  }

  readInstants(value, record, defects);
  const trace = readTrace(value.trace, defects);
  if (trace !== undefined) record.trace = trace;
  return record;
}

/** Every KINP id a record touched, in first-seen order — what the log stamps its entry with. */
export function idsInExchange(record: ExchangeRecord): string[] {
  const seen = new Set<string>();
  const world = typeof record.world === 'string' ? record.world : undefined;
  for (const id of [record.caller, record.callee, world, ...record.refs]) {
    if (id !== undefined) seen.add(id);
  }
  return [...seen];
}

/** The record in one line — the feed's row, and the timeline's detail. */
export function summariseExchange(record: ExchangeRecord): string {
  const what = [record.verb, capabilityLabel(record.capability)]
    .filter((part) => part !== undefined)
    .join(' ');
  const between = [record.caller, record.callee].filter((part) => part !== undefined).join(' → ');
  const cost = record.spend === undefined ? '' : ` · ${amountLabel(record.spend)}`;
  const tier = record.tier === undefined ? '' : ` · tier ${record.tier}`;
  return `${what || 'exchange'}${between === '' ? '' : ` (${between})`}${tier}${cost} · ${record.status}`;
}

/**
 * How a record correlates with others, or `undefined` when it carries no correlation.
 *
 * §9(e) profiles correlation **by reference** — W3C Trace Context Level 1, as propagated —
 * and mints no koine identifier for a record. So this is the `trace` pair and nothing else:
 * a record with no `trace` reads *uncorrelated*, which is what the field's absent-reading
 * says, and a caller that needs a stable key for one must supply its own rather than expect
 * the emitter to have minted one.
 */
export function correlationOf(record: ExchangeRecord): string | undefined {
  const trace = record.trace;
  if (trace === undefined) return undefined;
  return trace.parent_id === undefined ? trace.trace_id : `${trace.trace_id}:${trace.parent_id}`;
}

/**
 * How long the exchange took, from the two instants the emitter stated (§9b).
 *
 * Derived, never synthesized: §9 fixes `started_at` / `ended_at` and mints no duration, so
 * an observer that holds only one of them holds no duration either — §9(g) forbids filling
 * a field an emitter left absent, and this returns `undefined` rather than guessing.
 */
export function durationMs(record: ExchangeRecord): number | undefined {
  if (record.started_at === undefined || record.ended_at === undefined) return undefined;
  const started = Date.parse(record.started_at);
  const ended = Date.parse(record.ended_at);
  if (!Number.isFinite(started) || !Number.isFinite(ended)) return undefined;
  return ended - started;
}

/** `name@version`, or the bare name where §9(b)'s version half was left unstated. */
export function capabilityLabel(capability: ExchangeCapability | undefined): string | undefined {
  if (capability === undefined) return undefined;
  return capability.version === undefined
    ? capability.name
    : `${capability.name}@${capability.version}`;
}

/** An amount with its unit, or the bare number when the emitter denominated nothing. */
export function amountLabel(amount: ExchangeAmount): string {
  return amount.unit === undefined
    ? `${amount.budget_units} units (no unit stated)`
    : `${amount.budget_units} ${amount.unit}`;
}

function isVerb(value: string): value is ExchangeVerb {
  return (EXCHANGE_VERBS as readonly string[]).includes(value);
}

/**
 * §9(b): KCB §7.1's pair. A bare string is the shape §7.1 rules out in terms, so it is read
 * as the name it states and recorded as a defect rather than silently accepted as a pair.
 */
function readCapability(value: Json | undefined, defects: string[]): ExchangeCapability | undefined {
  if (typeof value === 'string' && value !== '') {
    defects.push(
      `\`capability\` is the bare name ${value} — §9(b) requires KCB §7.1's { name, version } pair`,
    );
    return { name: value };
  }
  if (!isJsonObject(value)) return undefined;
  const name = text(value.name);
  if (name === undefined) {
    defects.push('`capability` states no `name`');
    return undefined;
  }
  const version = text(value.version);
  const capability: ExchangeCapability = { name };
  if (version !== undefined) capability.version = version;
  return capability;
}

function readStatus(value: JsonObject, record: ExchangeRecord, defects: string[]): void {
  const token = text(value.status);
  if (token === undefined) {
    defects.push('no `status` — §9(b) requires one, and an absent token reads `unknown`');
  } else if ((EXCHANGE_STATUSES as readonly string[]).includes(token)) {
    record.status = token as ExchangeStatus;
  } else {
    defects.push(
      `\`status\` ${token} is not one of §9(d)'s four — it reads \`unknown\`, and MUST NOT be ` +
        `mapped onto a neighbour`,
    );
  }
  const detail = text(value.status_detail);
  if (detail === undefined) return;
  record.status_detail = detail;
  if (record.status === 'ok') {
    defects.push('`status_detail` accompanies `ok` — §9(d) permits it only with a failure');
  }
}

function readAmount(
  value: Json | undefined,
  field: string,
  defects: string[],
): ExchangeAmount | undefined {
  if (typeof value === 'number') {
    defects.push(`\`${field}\` is a bare number — §9(b) requires { budget_units, unit }`);
    return { budget_units: value };
  }
  if (!isJsonObject(value)) return undefined;
  const units = value.budget_units;
  if (typeof units !== 'number') {
    defects.push(`\`${field}\` states no numeric \`budget_units\``);
    return undefined;
  }
  const amount: ExchangeAmount = { budget_units: units };
  const unit = text(value.unit);
  if (unit === undefined) {
    defects.push(
      `\`${field}\` carries no \`unit\` — §9(c) makes an un-denominated amount *unstated*, ` +
        `never *within* and never zero`,
    );
  } else amount.unit = unit;
  const issuer = text(value.issuer);
  if (issuer !== undefined) amount.issuer = issuer;
  return amount;
}

/** §9(b): `started_at` / `ended_at` are OPTIONAL **and together**, in KGP §3.2's fixed form. */
function readInstants(value: JsonObject, record: ExchangeRecord, defects: string[]): void {
  const started = text(value.started_at);
  const ended = text(value.ended_at);
  if (started !== undefined) record.started_at = started;
  if (ended !== undefined) record.ended_at = ended;
  if ((started === undefined) !== (ended === undefined)) {
    defects.push('`started_at` and `ended_at` are OPTIONAL *and together* — §9(b)');
  }
  for (const [field, instant] of [
    ['started_at', started],
    ['ended_at', ended],
  ] as const) {
    if (instant !== undefined && !INSTANT.test(instant)) {
      defects.push(`\`${field}\` ${instant} is not KGP §3.2's fixed form (UTC, Z, milliseconds)`);
    }
  }
}

/** KGP §3.2: ISO-8601, UTC, `Z` suffix, millisecond precision. Reused here, not re-minted. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function readTrace(value: Json | undefined, defects: string[]): ExchangeTrace | undefined {
  if (!isJsonObject(value)) return undefined;
  const traceId = text(value.trace_id);
  if (traceId === undefined) {
    defects.push('`trace` states no `trace_id`');
    return undefined;
  }
  const trace: ExchangeTrace = { trace_id: traceId };
  const parentId = text(value.parent_id);
  if (parentId !== undefined) trace.parent_id = parentId;
  return trace;
}

function text(value: Json | undefined): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}
