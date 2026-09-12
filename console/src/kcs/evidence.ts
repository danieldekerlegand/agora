/**
 * **Evidence precedence — KCS §5.1**, the other half of koine's 0.4.0 publication.
 *
 * Three §5 predicates can be decided off two different kinds of evidence about one exchange:
 * an outcome the runner **observed itself** on a connection it opened (§4 steps 1–2), and an
 * **exchange record** a participant emitted ({@link ./exchange.ts}, §9). They are
 * `tier_resolved`, `cost_within_ceiling` and `refused`. Until §5.1 nothing said which of the
 * two decides, or what a runner does when they disagree — and this console had it
 * **backwards**: all three read the emitted records first and fell back to the runner's own
 * outcome, which is exactly the ordering §5.1(a) forbids.
 *
 * The property §5.1 exists to guarantee, which everything here is written to make true:
 * *two conformant runners evaluating one run MUST reach the same verdict for each of these
 * three predicates.*
 *
 * ## The rules, and where each one lives below
 *
 * * **(a) A direct observation outranks an attributed record, always; the reverse ordering
 *   is forbidden.** Emission is OPTIONAL and droppable by construction (§9a), so a present
 *   record is a *declaration* rather than a *measurement*. A rule letting a record override
 *   what the runner saw would let a participant decide, by choosing what to emit, what the
 *   run concluded about it. {@link decide}.
 * * **(b) A record is bound to a step on the facts it states** — §9(b)'s `verb`,
 *   `capability`, `caller`/`callee` and the `trace`/`refs` correlation — and **never** on
 *   timing proximity, log adjacency or ordering in the log. This clause comes first because
 *   two runners that bound different records to one step would diverge before the ordering
 *   rule was ever reached. {@link recordsBoundTo}. Note what this cost: the old reader bound
 *   by `entry.step`, i.e. by log adjacency, which is the one basis §5.1(b) rules out by name.
 * * **(c) The four cases**, decided exactly as the table says and by no other rule —
 *   including the last row, which **changes how an existing predicate evaluates**: no
 *   observation and no record is now a **FAIL**, not a pass. {@link decide}.
 * * **(d) A disagreement is reported, never resolved.** The assertion FAILS, and both
 *   readings are carried in the verdict's detail, each named by the kind of evidence it came
 *   from and — for a record — by its emitter's KINP id. A verdict standing on a record is
 *   marked **attributed** so it cannot read as though the runner had seen it.
 * * **(e) What counts as a disagreement.** Comparison is on the predicate's own fact, never
 *   on the record as a whole; an **absence is not a disagreement** and a runner MUST NOT
 *   substitute a default to obtain one; and several records are attributions that are never
 *   merged — they agree, or (d) applies. {@link reading} returns `undefined` for an absence,
 *   which is what keeps a silent record out of the comparison rather than defaulted into it.
 *
 * A non-conformant record — §9's `defects`, e.g. a price tier sitting in `tier` — is
 * **reported as non-conformant rather than compared** (§5.1e), so it supplies no reading and
 * cannot manufacture a disagreement.
 */
import type { ScenarioDocument, Step } from '@agora/schemas';

import type { ExchangeRecord } from './exchange.ts';
import type { Observation, ObservationLog, Sighting } from './log.ts';

/** Which kind of evidence a reading came from (§5.1a). */
export type EvidenceKind = 'observation' | 'record';

/** One party's account of the predicate's own fact (§5.1e). */
export interface Reading<T> {
  kind: EvidenceKind;
  /** The emitter's KINP id — REQUIRED for a record, so (d) can name it. */
  emitter?: string | undefined;
  value: T;
  /** How this reading answers the predicate, in one phrase. */
  detail: string;
}

/** What {@link decide} concluded, in the shape an evaluator returns. */
export interface Decision {
  ok: boolean;
  detail: string;
  support: Observation[];
}

/**
 * §5.1(b) — the records bound to a step, on the facts they state.
 *
 * A record binds when every fact **both** sides state agrees: the verb the step's kind names
 * in KCB §4, the capability name, the callee, and the `refs` correlation for a `fetch`. A
 * fact only one side states cannot disagree, so it does not block the bind; a fact neither
 * side states leaves nothing to bind on, and a record that matches nothing is **not evidence
 * for that step** and is ignored for it.
 *
 * A record whose `verb` was unrecognised (§9b) binds to nothing: KCB owns that set, and
 * guessing which step an unrecognised verb meant is the mapping §9(b) forbids.
 */
export function recordsBoundTo(
  scenario: ScenarioDocument,
  log: ObservationLog,
  stepId: string,
): Sighting<ExchangeRecord>[] {
  const step = scenario.steps.find((candidate) => candidate.id === stepId);
  if (step === undefined) return [];
  const verb = verbOf(step);
  if (verb === undefined) return [];
  return log.exchangesSeen().filter((sighting) => binds(sighting.value, step, verb));
}

/**
 * Records the run saw that bound to **no** step (§5.1b's *MAY be reported as unbound*).
 *
 * Reported rather than dropped silently: a record nobody could bind is the emitter's
 * assertion about something, and a runner that let it vanish would be hiding the one signal
 * that its own binding facts are too narrow.
 */
export function unboundRecords(
  scenario: ScenarioDocument,
  log: ObservationLog,
): Sighting<ExchangeRecord>[] {
  const bound = new Set<ExchangeRecord>();
  for (const step of scenario.steps) {
    for (const sighting of recordsBoundTo(scenario, log, step.id)) bound.add(sighting.value);
  }
  return log.exchangesSeen().filter((sighting) => !bound.has(sighting.value));
}

/**
 * §5.1(c)'s four cases, and (d)'s reporting rule. This is the whole of the evaluation order;
 * no evaluator below may apply another.
 *
 * `observation` is the runner's own reading of the predicate's fact, or `undefined` where it
 * held none — and `undefined` means *the runner observed nothing about this fact*, never
 * *the fact was absent*, which is the distinction (e) turns on. `fromRecord` is asked for
 * each bound record and returns `undefined` for a record that says nothing about the fact,
 * so an absence supplies nothing to compare instead of being defaulted into a comparison.
 */
export function decide<T>(options: {
  observation: Reading<T> | undefined;
  records: Sighting<ExchangeRecord>[];
  fromRecord: (record: ExchangeRecord) => Reading<T> | undefined;
  /** Does this reading satisfy the predicate? */
  holds: (reading: Reading<T>) => boolean;
  /** Do two readings of the fact agree (§5.1e)? Defaults to `Object.is`. */
  agree?: (left: Reading<T>, right: Reading<T>) => boolean;
  support: Observation[];
  /** Prefix for every verdict this call produces — the step id and what was asserted. */
  subject: string;
}): Decision {
  const { observation, records, fromRecord, holds, support, subject } = options;
  const agree = options.agree ?? ((left, right) => Object.is(left.value, right.value));

  const malformed = records.filter((sighting) => sighting.value.defects.length > 0);
  const attributed: Reading<T>[] = [];
  for (const sighting of records) {
    // §5.1(e): a non-conformant record is reported as one rather than compared.
    if (sighting.value.defects.length > 0) continue;
    const reading = fromRecord(sighting.value);
    if (reading !== undefined) attributed.push(reading);
  }
  const note =
    malformed.length === 0
      ? ''
      : ` (${malformed.length} non-conformant record(s) reported, not compared: ` +
        `${malformed.map((sighting) => sighting.value.defects[0]).join('; ')})`;

  if (observation !== undefined) {
    const disagreeing = attributed.filter((record) => !agree(observation, record));
    if (disagreeing.length > 0) {
      // §5.1(d): fail, and carry BOTH readings. The ordering fixes which account a runner
      // may report as its own finding; it does not make a contradiction disappear.
      return {
        ok: false,
        detail:
          `${subject}: the run did not establish it — ${describe(observation)} disagrees with ` +
          `${disagreeing.map(describe).join('; ')}. §5.1(d) fails the assertion and reports ` +
          `both readings rather than resolving them${note}`,
        support,
      };
    }
    // Rows 1 and 2: decided by the observation. A record that agrees corroborates and adds
    // no weight, so it is named but does not move the verdict.
    const corroboration =
      attributed.length === 0 ? '' : ` (corroborated by ${attributed.length} record(s))`;
    return {
      ok: holds(observation),
      detail: `${subject}: ${observation.detail}${corroboration}${note}`,
      support,
    };
  }

  if (attributed.length === 0) {
    // Row 6. This is where §5.1 changes an existing verdict, and it is stated plainly: an
    // assertion with no evidence does not pass. Reading "nothing refused it" as a pass is
    // the fail-open inversion this fabric refuses by name everywhere else.
    return {
      ok: false,
      detail:
        `${subject}: no evidence — the runner observed nothing and no §9 record bound to the ` +
        `step. §5.1(c)'s last row fails an assertion with no evidence${note}`,
      support,
    };
  }

  const [first, ...rest] = attributed as [Reading<T>, ...Reading<T>[]];
  const divergent = rest.filter((record) => !agree(first, record));
  if (divergent.length > 0) {
    // Row 5. Several attributions, never merged (§5.1e / ADR-0014).
    return {
      ok: false,
      detail:
        `${subject}: two attributions disagree and are never merged — ` +
        `${[first, ...divergent].map(describe).join('; ')}. §5.1(d)${note}`,
      support,
    };
  }
  // Row 4: decided by the record, and reported as an ATTRIBUTED assertion, not as an
  // observation (§5.1d). The emitter is named because a verdict standing on a participant's
  // own account of itself is still a verdict — it just may not read as the runner's.
  return {
    ok: holds(first),
    detail: `${subject}: attributed — ${describe(first)}, and the runner observed none${note}`,
    support,
  };
}

/** One reading, named by the kind of evidence it came from (§5.1d). */
function describe<T>(reading: Reading<T>): string {
  return reading.kind === 'observation'
    ? `observed ${reading.detail}`
    : `record from ${reading.emitter ?? 'an unnamed emitter'} states ${reading.detail}`;
}

/** A record's reading of a fact, or `undefined` for an absence (§5.1e). */
export function reading<T>(
  record: ExchangeRecord,
  value: T | undefined,
  detail: string,
): Reading<T> | undefined {
  if (value === undefined) return undefined;
  return { kind: 'record', emitter: record.callee ?? record.caller, value, detail };
}

/** An observation of a fact, or `undefined` where the runner held none. */
export function observed<T>(value: T | undefined, detail: string): Reading<T> | undefined {
  if (value === undefined) return undefined;
  return { kind: 'observation', value, detail };
}

/** Which of KCB §4's five verbs a step's kind names. `resolve` and `emit` name none. */
function verbOf(step: Step): ExchangeRecord['verb'] {
  switch (step.kind) {
    case 'invoke':
      return 'invoke';
    case 'fetch':
      return 'fetch';
    case 'subscribe':
      return 'subscribe';
    default:
      return undefined;
  }
}

/** §5.1(b)'s bind, on the facts the record states and the step declares. */
function binds(record: ExchangeRecord, step: Step, verb: ExchangeRecord['verb']): boolean {
  if (record.verb !== verb) return false;
  let matched = false;
  if (record.capability !== undefined && 'capability' in step && step.capability !== undefined) {
    if (record.capability.name !== step.capability) return false;
    matched = true;
  }
  if (record.callee !== undefined && 'participant' in step) {
    if (record.callee !== step.participant) return false;
    matched = true;
  }
  if (step.kind === 'fetch' && record.refs.length > 0) {
    if (!record.refs.includes(step.asset)) return false;
    matched = true;
  }
  if (step.kind === 'subscribe' && step.world !== undefined && record.world != null) {
    if (record.world !== step.world) return false;
    matched = true;
  }
  return matched;
}
