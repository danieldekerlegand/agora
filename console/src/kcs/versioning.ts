/**
 * The versioning assertions — KCS §7 open question 1's **escape hatch**, and nothing more.
 *
 * ## Why this file exists and why it is not `assertions.ts`
 *
 * `koine/scenarios/e2e-live-schema-mutation.md` break-tests KCB §7 and ends with finding
 * **V-8**: encoding that pass as a KCS document needs ten assertions, and *four of them have
 * no predicate* — KCS §5's control-plane group (`capability_path_exists`,
 * `cost_within_ceiling`, `tier_resolved`, `dangling_ref_tolerated`, `refused`) predates
 * KCB §7 entirely, so "this digest moved", "this digest moved at an unchanged version",
 * "the successor is served beside its predecessor" and "the deprecation was visible before
 * its removal" are unassertable. V-8 files that as **evidence for KCS open question 1**
 * (*"a fixed vocabulary vs. a small predicate DSL … Leaning: fixed core + an escape
 * hatch"*), explicitly **not** as a demand on a ratified spec.
 *
 * ## And then the deltas were folded, which cost more rather than less
 *
 * Those four were measured against KCB **0.4.x**. koine has since folded V-1…V-11 and written
 * down, in that scenario's § *Conformance case — the assertions the folded text requires*, the
 * thirteen things a replay must now observe — **F1–F13** — because *"re-running that encoding
 * unchanged against KCB 0.5.0 would assert the same subset and say nothing about §2.4, §4.4,
 * §7.1 step 5 or §7.3g."* The section's own arithmetic: ten of the thirteen have no §5
 * predicate and two of the remaining three borrow a neighbour's meaning, *"the same gap the
 * pass already recorded, at roughly twice the size, because a folded clause asserts more than
 * an unfolded one."*
 *
 * Measured here rather than estimated: **twelve** new predicates carry F1–F13 beside the five
 * above, and every one of the thirteen rows needed at least one extension. That is V-8's cost
 * re-measured after the fold, and it is filed the same way V-8 filed the first number — as
 * evidence for open question 1, never as a demand on KCS.
 *
 * So these are the escape hatch, and the separation from `assertions.ts` is the whole point:
 *
 * * §5's vocabulary is a **closed list of seventeen**, cited to koine and asserted against it
 *   by `assertions.test.ts`. Adding a predicate to it here would be agora re-specifying a
 *   ratified contract, which ADR-0001 puts in koine and not in a runtime.
 * * These names are **console extensions**, reported as such. A scenario using one is
 *   asserting something KCS 0.2.0 cannot say, and the report should let a reader see that.
 * * An unknown predicate still **fails** (`assertions.ts`), and an extension that is
 *   declared but unimplemented would still be **pending**. The escape hatch widens what can
 *   be said; it does not widen what can quietly pass.
 *
 * ## What they read
 *
 * `ObservedCapability` sightings off the observation log (`facts.ts`) — the entries a
 * provider **declared** on a card the console fetched itself. No digest is recomputed here:
 * KCB §7.1's canonicalization is the provider's to run, and a §7 property computed from the
 * console's own arithmetic would be a test of this file rather than of the fabric.
 *
 * The fold added three more observation kinds to that list and no more than three: a
 * **refusal reason** (§4.4c/d refuses rather than assumes, and the refusal has to *name* the
 * condition), a **`ObservedControlFrame`** in the producer → subscriber direction (§7.3g's
 * lifecycle frames ride §4.2d's existing channel — one channel, never a second), and an
 * **`ObservedCrossCheck`**, which is the consumer's own verdict and the only thing that can
 * discharge a clause §7.1 writes as an obligation on the *reader*.
 */
import type { Json } from '@agora/schemas';

import type { AssertionContext, AssertionVerdict, Evaluator } from './assertions.ts';
import { recordsBoundTo } from './evidence.ts';
import type { ObservedCapability, ObservedControlFrame } from './facts.ts';
import type { Observation, Sighting } from './log.ts';
import { sightingsNamed, supportFor, unseenVerdict } from './verdict.ts';

/**
 * The extension vocabulary, by the koine finding each one discharges. Kept beside the
 * evaluators so a name can never be declared without saying which break it exists for.
 */
export const EXTENSION_ASSERTIONS: Record<string, string> = {
  capability_digest_stable:
    'KCB §7.1 — a re-price or an editorial edit leaves the port digests byte-identical ' +
    '(e2e-live-schema-mutation Steps 3/4, V-8 row 4)',
  capability_digest_moved:
    'KCB §7.1 — a shape edit moves the port digests (e2e-live-schema-mutation Step 4, V-8 row 4)',
  silent_mutation_detected:
    'KCB §7.2 — the digests moved at an UNCHANGED version, which a consumer must catch from ' +
    'bytes it already had (e2e-live-schema-mutation Steps 4/5, V-8 row 5)',
  successor_offered_beside:
    'KCB §7.2/§3 — the successor major is published beside its predecessor under the one ' +
    'name, and ranked first (e2e-live-schema-mutation Step 7, V-8 row 6)',
  deprecation_visible:
    'KCB §7.3d — the deprecated entry is still returned, marked, carrying its removal ' +
    'version, and ranked below the successor (e2e-live-schema-mutation Step 9, V-8 row 8)',

  // ---- The 0.5.x fold. Twelve predicates the pre-fold five could not express, because the
  // clauses they read did not exist when those five were written (V-8's cost, re-measured).
  majors_addressable_apart:
    'KCB §2.4 — a provider serving two majors of one name makes each separately dialable, at ' +
    'the transport binding its own entry declares (e2e-live-schema-mutation F1)',
  refusal_names:
    'KCB §4.4c/d — where a value could mean two things and no party is entitled to guess, the ' +
    'bus refuses and the refusal NAMES the condition (e2e-live-schema-mutation F2, F4, F5)',
  resolution_named:
    'KCB §4.4c — the answer states the `(name, version)` the invoke resolved against, so a ' +
    'pin is checkable after the fact (e2e-live-schema-mutation F3)',
  refused_before_effect:
    'KCB §4.4c/§5 — the refusal landed at the gate: no work product, no bill ' +
    '(e2e-live-schema-mutation F4)',
  cross_check_reported:
    "KCB §7.1 (V-2/V-9) — the consumer reported the verdict this section's reader obligation " +
    'requires, rather than believing a digest it never checked (e2e-live-schema-mutation F7, F8)',
  digest_rule_incomparable:
    'KCB §7.1 step 5 — two digests produced under DIFFERENT canonicalization rule ids are ' +
    'incomparable, and a comparison between them is not a mutation (e2e-live-schema-mutation F8)',
  digest_rule_labelled_exactly:
    'KCB §7.1 step 5 — a rule id is emitted where the digest depends on it and NOWHERE else, ' +
    'so a value unchanged at 0.4.x stays comparable (e2e-live-schema-mutation F9)',
  lifecycle_frame_announces:
    'KCB §7.3g — the named lifecycle frame reached the live subscriber carrying the version it ' +
    'is normative about (e2e-live-schema-mutation F10, F11)',
  lifecycle_frame_precedes:
    'KCB §7.3g — each frame PRECEDES the fact it announces; a subscriber is never left to ' +
    'learn one from a failed call (e2e-live-schema-mutation F10, F11, F12)',
  stream_ended_after_notice:
    'KCB §7.3g — no run ends with a stream that stopped without a `removal` frame: the ' +
    'learning-by-a-dead-stream failure, asserted as absent (e2e-live-schema-mutation F12)',
  removal_window_meets_floor:
    "KCB §7.3c — a retiring capability major's declared removal is at least the successor's " +
    'NEXT major (e2e-live-schema-mutation F13)',
  removal_window_short_of_floor:
    "KCB §7.3c — and the same reading run the other way: a removal earlier than the " +
    "successor's next major is non-conformant, which is what the break-test did " +
    '(e2e-live-schema-mutation F13)',
};

/** Every extension predicate this build declares, in declaration order. */
export const EXTENSION_NAMES: readonly string[] = Object.keys(EXTENSION_ASSERTIONS);

/** True when `predicate` is a console extension rather than KCS §5 vocabulary. */
export function isExtension(predicate: string): boolean {
  return predicate in EXTENSION_ASSERTIONS;
}

export const EXTENSION_EVALUATORS: Record<string, Evaluator> = {
  capability_digest_stable(args, context) {
    return compareDigests(args, context, 'stable');
  },

  capability_digest_moved(args, context) {
    return compareDigests(args, context, 'moved');
  },

  /**
   * The failure mode §7.1's canonicalization exists for: a provider edits a port in place
   * and does not bump. A consumer that recomputes the digest from a card it fetched sees a
   * value that differs *at an unchanged `version`*, and §7.2 says it must then treat the
   * capability as unusable.
   *
   * Both halves are required, and in that order. Digests that moved with the version are
   * an honest bump, not a silent mutation; a version that moved with the digests unchanged
   * is Step 3's re-price. Only *moved digests at a still version* is the defect.
   */
  silent_mutation_detected(args, context) {
    const [name, before, after] = args;
    const pair = observedPair(name, before, after, context);
    if ('missing' in pair) return pair.missing;
    const { earlier, later } = pair;
    const moved = !sameDigests(earlier.value, later.value);
    const bumped = earlier.value.version !== later.value.version;
    return {
      ok: moved && !bumped,
      detail: moved
        ? bumped
          ? `${String(name)} moved its digests and bumped ${earlier.value.version} → ${later.value.version} — that is a declared change, not a silent one`
          : `${String(name)} kept version ${earlier.value.version} while its digests moved ${digests(earlier.value)} → ${digests(later.value)} — unusable per KCB §7.2`
        : `${String(name)} declares the same digests ${digests(later.value)} in ${String(before)} and ${String(after)} — no mutation to catch`,
      support: supportFor([earlier, later]),
    };
  },

  /**
   * KCB §7.2's dual-serving window, as a subscriber would have to see it: both majors
   * present in **one** answer, under the **one** name, with the successor ranked first
   * (§7.3d). A provider that shipped `compose-v2` instead would satisfy none of the three —
   * which is §7.1's ban on version-in-the-name being load-bearing rather than stylistic.
   */
  successor_offered_beside(args, context) {
    const [name, predecessor, successor] = args;
    const seen = sightingsNamed(name, context);
    if (seen.length === 0) return unseenVerdict(name, context);
    const together = seen.filter(
      (sighting) =>
        sighting.value.version === predecessor || sighting.value.version === successor,
    );
    const byStep = new Map<string, Sighting<ObservedCapability>[]>();
    for (const sighting of together) {
      byStep.set(sighting.entry.step, [...(byStep.get(sighting.entry.step) ?? []), sighting]);
    }
    for (const [step, group] of byStep) {
      const older = group.find((sighting) => sighting.value.version === predecessor);
      const newer = group.find((sighting) => sighting.value.version === successor);
      if (older === undefined || newer === undefined) continue;
      const ranked = rankOf(newer.value) < rankOf(older.value);
      return {
        ok: ranked,
        detail: ranked
          ? `${step} offered ${String(name)} ${String(successor)} (rank ${rankOf(newer.value)}) beside ${String(predecessor)} (rank ${rankOf(older.value)})`
          : `${step} offered both majors of ${String(name)} but ranked ${String(successor)} at ${rankOf(newer.value)}, not above ${String(predecessor)} at ${rankOf(older.value)}`,
        support: supportFor(group),
      };
    }
    return {
      ok: false,
      detail: `no answer carried ${String(name)} at both ${String(predecessor)} and ${String(successor)} — the dual-serving window was never observed`,
      support: supportFor(seen),
    };
  },

  /**
   * KCB §7.3d: during the window the retiring entry is *still returned*, marked, carrying
   * the version it is removed at, and ranked below its successor. An entry that simply
   * vanished would be Step 10's failure a window early — the subscriber learning by
   * absence.
   */
  deprecation_visible(args, context) {
    const [name, version] = args;
    const seen = sightingsNamed(name, context);
    const retiring = seen.filter((sighting) => sighting.value.version === version);
    if (retiring.length === 0) {
      return {
        ok: false,
        detail:
          seen.length === 0
            ? `no declaration of ${String(name)} was observed`
            : `${String(name)} ${String(version)} was not returned at all — a removed entry is not a marked one`,
        support: supportFor(seen),
      };
    }
    const marked = retiring.filter(
      (sighting) => sighting.value.deprecated && sighting.value.removed_at !== undefined,
    );
    if (marked.length === 0) {
      const one = retiring[0] as Sighting<ObservedCapability>;
      return {
        ok: false,
        detail: one.value.deprecated
          ? `${String(name)} ${String(version)} is marked deprecated but states no removal version (KCB §7.3a)`
          : `${String(name)} ${String(version)} is returned unmarked — a deprecation nobody can read is not published`,
        support: supportFor(retiring),
      };
    }
    const successors = seen.filter(
      (sighting) => sighting.value.version !== version && !sighting.value.deprecated,
    );
    const below = marked.filter((sighting) =>
      successors.some(
        (other) =>
          other.entry.step === sighting.entry.step && rankOf(other.value) < rankOf(sighting.value),
      ),
    );
    return {
      ok: below.length > 0,
      detail:
        below.length > 0
          ? `${String(name)} ${String(version)} is returned, marked, removed at ${String((below[0] as Sighting<ObservedCapability>).value.removed_at)}, and ranked below its successor`
          : `${String(name)} ${String(version)} is marked but is not ranked below a live sibling (KCB §7.3d)`,
      support: supportFor(below.length > 0 ? below : marked),
    };
  },

  // ------------------------------------------------------------------------------------
  // The 0.5.x fold. Everything above was written against KCB 0.4.x; the twelve below read
  // clauses that did not exist then — §2.4's transport `binding`, §4.4's `version` /
  // `quoted_cost` operands and its resolution order, §7.1 step 5's canonicalization rule id
  // and the `payload_schema_id` reader obligation, §7.3c's per-axis floor and §7.3g's
  // in-band lifecycle frames. Each is cited to the F-row of
  // `koine/scenarios/e2e-live-schema-mutation.md`'s § *Conformance case* that demands it.
  // ------------------------------------------------------------------------------------

  /**
   * **F1 / KCB §2.4.** A provider serving two majors of one name MUST make each addressable,
   * and does so by giving at least the colliding entries a distinct `binding`. Serving both at
   * one transport id is non-conformant by name — it is §7.2's dual-serving obligation asserted
   * and not met.
   *
   * The check is deliberately over **one answer**: two majors seen in two different `describe`
   * calls prove nothing about a window in which both are dialable at once, which is the whole
   * of what §7.2 mandates and §2.4 makes representable.
   */
  majors_addressable_apart(args, context) {
    const [name, predecessor, successor] = args;
    const seen = sightingsNamed(name, context);
    if (seen.length === 0) return unseenVerdict(name, context);
    for (const [step, group] of byStep(seen)) {
      const older = group.find((sighting) => sighting.value.version === predecessor);
      const newer = group.find((sighting) => sighting.value.version === successor);
      if (older === undefined || newer === undefined) continue;
      const addresses = [older, newer].map((sighting) => addressOf(sighting.value));
      const [olderAddress, newerAddress] = addresses as [string | undefined, string | undefined];
      if (olderAddress === undefined || newerAddress === undefined) {
        return {
          ok: false,
          detail:
            `${step} serves ${String(name)} at both ${String(predecessor)} and ${String(successor)} ` +
            `but ${olderAddress === undefined ? String(predecessor) : String(successor)} declares no ` +
            `binding — §2.4 says a consumer READS a binding and never derives one from a name`,
          support: supportFor(group),
        };
      }
      const apart = olderAddress !== newerAddress;
      return {
        ok: apart,
        detail: apart
          ? `${step} serves ${String(name)} ${String(predecessor)} at ${olderAddress} and ${String(successor)} at ${newerAddress} — two majors, two addresses`
          : `${step} serves both majors of ${String(name)} at ${olderAddress} — two majors resolving to one transport id is non-conformant (§2.4)`,
        support: supportFor(group),
      };
    }
    return {
      ok: false,
      detail: `no answer carried ${String(name)} at both ${String(predecessor)} and ${String(successor)} — there was no dual-serving window to address into`,
      support: supportFor(seen),
    };
  },

  /**
   * **F2 / F4 / F5 — KCB §4.4c/d.** *"Where a number or a name could mean two things and no
   * party is entitled to guess, this bus refuses rather than assumes."* That instrument is
   * worth nothing unless the refusal **names the condition**: a bare 4xx tells a caller it
   * lost and not what to do differently, which is exactly the difference §4.4d draws between
   * naming the real cause and naming a symptom.
   *
   * So this reads the refusal reason the provider actually sent and requires every phrase the
   * scenario names to appear in it. A step that was *not* refused fails here — this predicate
   * is about the shape of a refusal, never a substitute for §5's `refused`, which the
   * scenario asserts beside it.
   */
  refusal_names(args, context) {
    const [step, ...required] = args;
    const id = String(step);
    const outcome = context.outcomes.get(id);
    if (outcome === undefined) {
      return { ok: false, detail: `no step ${id} ran`, support: context.log.forStep(id) };
    }
    if (outcome.refused === undefined) {
      return {
        ok: false,
        detail: `${id} was not refused, so there is no refusal reason to read`,
        support: context.log.forStep(id),
      };
    }
    const reason = outcome.refused.reason;
    const said = reason.toLowerCase();
    const missing = required.filter((phrase) => !said.includes(String(phrase).toLowerCase()));
    return {
      ok: required.length > 0 && missing.length === 0,
      detail:
        required.length === 0
          ? `refusal_names needs at least one phrase the refusal must carry`
          : missing.length === 0
            ? `${id} was refused ${outcome.refused.status} naming ${required.map(String).join(', ')}: "${reason}"`
            : `${id} was refused ${outcome.refused.status} without naming ${missing.map(String).join(', ')}: "${reason}"`,
      support: context.log.forStep(id),
    };
  },

  /**
   * **F3 / KCB §4.4c.** An `invoke` carrying `version: "^1"` runs against major 1 and never
   * major 2 — read off what the provider **said it served**, in the answer to that very call.
   *
   * The honest qualification, recorded here rather than left for a reader to discover: §4.4's
   * own **MT-3** is open, and it says in as many words that *no response names the resolved
   * major*, so a provider stating it is volunteering something the contract does not yet
   * require. This predicate therefore **fails** where the statement is absent rather than
   * passing on the provider's silence — which is the right direction for an unfolded clause:
   * the encoding can show a provider that states it doing so correctly, and can never show a
   * silent one to be wrong.
   */
  resolution_named(args, context) {
    const [step, name, version] = args;
    const id = String(step);
    const seen = sightingsNamed(name, context).filter((sighting) => sighting.entry.step === id);
    if (seen.length === 0) {
      return {
        ok: false,
        detail: `${id} named no ${String(name)} entry, so what it resolved against is unstated (KCB §4.4 MT-3 is open: no response is REQUIRED to name it)`,
        support: context.log.forStep(id),
      };
    }
    const wanted = majorOf(String(version));
    const wrong = seen.filter((sighting) => majorOf(sighting.value.version) !== wanted);
    const exact = seen.some((sighting) => sighting.value.version === version);
    return {
      ok: wrong.length === 0 && exact,
      detail:
        wrong.length > 0
          ? `${id} resolved ${String(name)} at ${wrong.map((sighting) => sighting.value.version).join(', ')}, outside the requested major ${wanted}`
          : exact
            ? `${id} resolved ${String(name)} at ${String(version)}, inside the major it pinned`
            : `${id} named ${String(name)} at ${seen.map((sighting) => sighting.value.version).join(', ')}, never at ${String(version)}`,
      support: supportFor(seen),
    };
  },

  /**
   * **F4 / KCB §4.4c + §5.** *"A resolved major outside the granted major is refused at the
   * gate — before the work, not after the bill."* A refusal that arrives after the provider
   * did the work and charged for it satisfies `refused` perfectly and inverts the clause, so
   * the two halves of *at the gate* are checked as facts about the log: the step produced no
   * **work product** on any plane, and reported no **cost**.
   */
  refused_before_effect(args, context) {
    const [step] = args;
    const id = String(step);
    const outcome = context.outcomes.get(id);
    if (outcome === undefined) {
      return { ok: false, detail: `no step ${id} ran`, support: context.log.forStep(id) };
    }
    if (outcome.refused === undefined) {
      return {
        ok: false,
        detail: `${id} was not refused — "before the work" is a property of a refusal`,
        support: context.log.forStep(id),
      };
    }
    const produced = context.log.factsForStep(id);
    const work =
      produced.assets.length + produced.claims.length + produced.packs.length;
    const billed = outcome.result?.cost;
    // §5.1(b): bound on the facts the record states, never on which step the log happened
    // to be recording when the frame arrived.
    const billedRecords = recordsBoundTo(context.scenario, context.log, id).filter(
      (sighting) => (sighting.value.spend?.budget_units ?? 0) > 0,
    );
    const clean = work === 0 && billed === undefined && billedRecords.length === 0;
    return {
      ok: clean,
      detail: clean
        ? `${id} was refused ${outcome.refused.status} at the gate: no work product, no cost reported`
        : work > 0
          ? `${id} was refused but produced ${work} plane record(s) first — the gate ran after the work`
          : `${id} was refused but a cost was still reported — refused after the bill is not refused at the gate`,
      support: context.log.forStep(id),
    };
  },

  /**
   * **F7 / F8 — KCB §7.1's reader obligation (V-2, V-9).** The fold this predicate exists for
   * is an obligation on the **consumer**, so the only thing that can discharge it is the
   * consumer *saying what it concluded*. A knowledge port with no `payload_schema_id` must be
   * read as *no cross-check available*; a rule id the consumer does not know must be read the
   * same way and never as a mutation; and in neither case may the consumer report
   * *unchanged*.
   *
   * Scoped to one step because a run reaches several verdicts about the same capability, and
   * a predicate that pooled them would pass on the one it liked. Every verdict the step
   * reported must be the one named — one disagreeing verdict is the failure, since the defect
   * V-2 describes is precisely a consumer that reached two readings and acted on the wrong one.
   */
  cross_check_reported(args, context) {
    const [step, verdict] = args;
    const id = String(step);
    const seen = context.log.crossChecksSeen().filter((sighting) => sighting.entry.step === id);
    if (seen.length === 0) {
      return {
        ok: false,
        detail: `${id} reported no cross-check verdict at all — §7.1's reader obligation is discharged by saying what was concluded, not by silence`,
        support: context.log.forStep(id),
      };
    }
    const otherwise = seen.filter((sighting) => sighting.value.verdict !== verdict);
    return {
      ok: otherwise.length === 0,
      detail:
        otherwise.length === 0
          ? `${id} reported ${String(verdict)} for ${[...new Set(seen.map((sighting) => sighting.value.capability))].join(', ')}: ${seen[0]?.value.reason ?? 'no reason given'}`
          : `${id} reported ${[...new Set(otherwise.map((sighting) => sighting.value.verdict))].join(', ')} where ${String(verdict)} was required`,
      support: supportFor(seen),
    };
  },

  /**
   * **F8 / KCB §7.1 step 5.** *"Comparison is meaningful only between digests computed under
   * the same rule id."* Two declarations whose digests carry different rule ids are
   * **incomparable**, and the difference between them is not evidence of anything — reading it
   * as a mutation would land on §7.2's one non-recoverable verdict for a reason that is not a
   * defect at all.
   *
   * An absent rule id reads `kcb1` rather than *unlabelled*: step 5 makes that default a
   * statement, which is why the mislabelling rule beside it is a MUST.
   */
  digest_rule_incomparable(args, context) {
    const [name, before, after] = args;
    const pair = observedPair(name, before, after, context);
    if ('missing' in pair) return pair.missing;
    const { earlier, later } = pair;
    const earlierRules = rulesOf(earlier.value);
    const laterRules = rulesOf(later.value);
    const differs =
      earlierRules.length === laterRules.length &&
      earlierRules.some((rule, index) => rule !== laterRules[index]);
    return {
      ok: differs,
      detail: differs
        ? `${String(name)} declares digests under ${earlierRules.join(' + ')} in ${String(before)} and ${laterRules.join(' + ')} in ${String(after)} — incomparable, so the difference is not a mutation (§7.1 step 5)`
        : `${String(name)} declares digests under ${laterRules.join(' + ')} on both sides — the same rule id, so §7.2's comparison applies and this is not the incomparable case`,
      support: supportFor([earlier, later]),
    };
  },

  /**
   * **F9 / KCB §7.1 step 5, both branches at once.** The section carries two obligations of
   * **opposite** strength and states each by the property that makes it true: a provider MUST
   * emit the rule id where the digest depends on it, and MUST NOT where it does not.
   *
   * Today that is exactly one distinction: a knowledge port **declaring** a
   * `payload_schema_id` is canonicalized differently by `kcb1` and `kcb2`, so its digest must
   * say `kcb2`; a port declaring none canonicalizes byte-identically under both, so labelling
   * it would break comparability with a value published at 0.4.x. Publishing a `kcb2` digest
   * under a bare prefix is *mislabelled rather than unlabelled* — the bare prefix **says**
   * `kcb1` — so both directions are checked here rather than only the one that is easy to see.
   */
  digest_rule_labelled_exactly(args, context) {
    const [name, step] = args;
    const id = String(step);
    const seen = sightingsNamed(name, context).filter((sighting) => sighting.entry.step === id);
    if (seen.length !== 1) {
      return {
        ok: false,
        detail:
          seen.length === 0
            ? `no declaration of ${String(name)} was observed in ${id}`
            : `${id} observed ${seen.length} declarations of ${String(name)} — a labelling check reads one entry's ports`,
        support: supportFor(seen),
      };
    }
    const entry = seen[0] as Sighting<ObservedCapability>;
    const ports = entry.value.ports.filter((port) => port.schema_id !== undefined);
    if (ports.length === 0) {
      return {
        ok: false,
        detail: `${String(name)} ${entry.value.version} declares no port digest in ${id} — §7.1 reads that as no cross-check available, and there is no prefix to judge`,
        support: supportFor([entry]),
      };
    }
    const wrong = ports.filter((port) => {
      const named = ruleIdOf(port.schema_id as string) !== undefined;
      return named !== (port.payload_schema_id !== undefined);
    });
    return {
      ok: wrong.length === 0,
      detail:
        wrong.length === 0
          ? `${String(name)} ${entry.value.version} labels every port exactly where its digest depends on the rule: ${ports.map((port) => `${port.schema_id}${port.payload_schema_id === undefined ? '' : ' (payload-digested)'}`).join(', ')}`
          : `${String(name)} ${entry.value.version} mislabels ${wrong.map((port) => String(port.schema_id)).join(', ')} — a port declaring a payload_schema_id MUST name its rule id and one declaring none MUST NOT (§7.1 step 5)`,
      support: supportFor([entry]),
    };
  },

  /**
   * **F10 / F11 — KCB §7.3g.** The frame reached the **subscriber**, on §4.2d's existing
   * channel, carrying the version §7.3g makes normative for it: the successor's version on a
   * `successor_published`, the declared removal version on a `deprecated`.
   *
   * The direction is checked rather than assumed. §7.3g places these in the
   * producer → subscriber direction specifically, and a frame travelling the other way is a
   * subscriber's own request on §4.2d's lever — not a notice anybody received.
   */
  lifecycle_frame_announces(args, context) {
    const [control, field, value] = args;
    const seen = lifecycleFrames(control, context);
    if (seen.length === 0) {
      return {
        ok: false,
        detail: `no ${String(control)} frame reached the subscriber — §7.3g requires it on §4.2d's channel, and an absent frame is the failure it exists to make detectable`,
        support: context.log.entries().slice(),
      };
    }
    const carrying = seen.filter((sighting) => {
      const frame = sighting.value;
      const stated = field === 'removal_version' ? frame.removal_version : frame.version;
      return stated === value;
    });
    return {
      ok: carrying.length > 0,
      detail:
        carrying.length > 0
          ? `a ${String(control)} frame reached the subscriber carrying ${String(field)} ${String(value)}`
          : `a ${String(control)} frame reached the subscriber but carried ${String(field)} ${seen.map((sighting) => String(field === 'removal_version' ? sighting.value.removal_version : sighting.value.version)).join(', ')}, not ${String(value)}`,
      support: supportFor(carrying.length > 0 ? carrying : seen),
    };
  },

  /**
   * **F10 / F11 / F12 — KCB §7.3g.** *"Each frame precedes the fact it announces, never
   * follows it."* Ordering is the whole content of the clause: a `removal` frame sent after
   * the stream stopped is the dead-stream failure with a receipt attached.
   *
   * Observation order, not wall clock. §4.2's log is monotonic within a run by construction
   * (`log.ts`), and a replay pins the clock — so a comparison on timestamps would be a
   * comparison of one constant against itself.
   */
  lifecycle_frame_precedes(args, context) {
    const [control, step] = args;
    const id = String(step);
    const seen = lifecycleFrames(control, context);
    const after = context.log.forStep(id);
    if (seen.length === 0 || after.length === 0) {
      return {
        ok: false,
        detail:
          seen.length === 0
            ? `no ${String(control)} frame reached the subscriber, so nothing preceded ${id}`
            : `no step ${id} ran, so there is no fact for the ${String(control)} frame to precede`,
        support: seen.length === 0 ? context.log.entries().slice() : supportFor(seen),
      };
    }
    const noticed = Math.min(...seen.map((sighting) => sighting.entry.seq));
    const happened = Math.min(...after.map((entry) => entry.seq));
    const inTime = noticed < happened;
    return {
      ok: inTime,
      detail: inTime
        ? `the ${String(control)} frame arrived at seq ${noticed}, before ${id} at seq ${happened}`
        : `the ${String(control)} frame arrived at seq ${noticed}, at or after ${id} at seq ${happened} — a notice that follows what it announces is not notice (§7.3g)`,
      support: supportFor(seen),
    };
  },

  /**
   * **F12 / KCB §7.3g.** *"A producer that stops a stream at removal without a preceding
   * `removal` frame is non-conformant."* Step 10's failure mode is **learning by a dead
   * stream**, and this asserts its absence: the last thing the subscription delivered was the
   * notice, and the subscription completed rather than falling over.
   *
   * The prose's own table records `always_completes(scenario)` as *inverted* here — it says
   * the stream stayed up, which is liveness and not notice. This is the other half, and it is
   * the half that could not be said before §7.3g named the frames: an **unnamed** signal is
   * one §4.2d's ignore-what-you-do-not-understand rule lets every conformant subscriber
   * discard, so an undefined signal and an absent one were the same signal and neither was
   * assertable (**V-10**).
   */
  stream_ended_after_notice(args, context) {
    const [step] = args;
    const id = String(step);
    const outcome = context.outcomes.get(id);
    const frames = context.log.forStep(id).filter((entry) => entry.direction === 'frame');
    if (frames.length === 0) {
      return {
        ok: false,
        detail: `${id} delivered no frames — there is no stream whose ending could be checked`,
        support: context.log.forStep(id),
      };
    }
    const last = frames[frames.length - 1] as (typeof frames)[number];
    const ended = (last.facts?.controls ?? []).some(
      (frame) => frame.control === 'removal' && frame.direction === 'to-subscriber',
    );
    const alive = outcome?.status === 'passed';
    return {
      ok: ended && alive,
      detail: !ended
        ? `${id} stopped after a ${describeLastFrame(last)} rather than after a removal frame — this is the dead-stream failure §7.3g forbids by name`
        : alive
          ? `${id} delivered ${frames.length} frames and its last was the removal notice: the stream ended at a declaration, not at a silence`
          : `${id} received the removal notice but the subscription itself did not complete`,
      support: context.log.forStep(id),
    };
  },

  removal_window_meets_floor(args, context) {
    return removalWindow(args, context, 'meets');
  },

  /**
   * **F13 / KCB §7.3c.** The other half, and without it *(c)'s split is untested*: a retiring
   * **capability major** whose declared removal is earlier than the successor's next major is
   * non-conformant. *"`1.x` removed at `2.1.0` is conformant arithmetic and no floor at all"* —
   * and it is exactly what the break-test's provider did, which is why the encoding keeps that
   * declaration and asserts it *as* the defect rather than quietly correcting it.
   */
  removal_window_short_of_floor(args, context) {
    return removalWindow(args, context, 'short');
  },
};

/** Both halves of `capability_digest_stable` / `_moved` — the same read, opposite verdicts. */
function compareDigests(
  args: Json[],
  context: AssertionContext,
  want: 'stable' | 'moved',
): AssertionVerdict {
  const [name, before, after] = args;
  const pair = observedPair(name, before, after, context);
  if ('missing' in pair) return pair.missing;
  const { earlier, later } = pair;
  const same = sameDigests(earlier.value, later.value);
  return {
    ok: want === 'stable' ? same : !same,
    detail: same
      ? `${String(name)} declares the same digests ${digests(later.value)} in ${String(before)} and ${String(after)}`
      : `${String(name)} moved its digests ${digests(earlier.value)} → ${digests(later.value)} between ${String(before)} and ${String(after)}`,
    support: supportFor([earlier, later]),
  };
}

/**
 * The one declaration of `name` each of two steps observed.
 *
 * A step that observed several entries for the same name (the dual-serving window of Step 7)
 * is ambiguous for a before/after comparison, and guessing which one the scenario meant is
 * exactly the kind of silent choice a conformance predicate must not make — so it fails and
 * says so.
 */
function observedPair(
  name: Json | undefined,
  before: Json | undefined,
  after: Json | undefined,
  context: AssertionContext,
):
  | { earlier: Sighting<ObservedCapability>; later: Sighting<ObservedCapability> }
  | { missing: AssertionVerdict } {
  const seen = sightingsNamed(name, context);
  const pick = (step: Json | undefined): Sighting<ObservedCapability>[] =>
    seen.filter((sighting) => sighting.entry.step === step);
  const earlier = pick(before);
  const later = pick(after);
  for (const [step, group] of [
    [before, earlier],
    [after, later],
  ] as const) {
    if (group.length === 1) continue;
    return {
      missing: {
        ok: false,
        detail:
          group.length === 0
            ? `no declaration of ${String(name)} was observed in ${String(step)}`
            : `${String(step)} observed ${group.length} declarations of ${String(name)} — a digest comparison needs exactly one on each side`,
        support: supportFor(seen),
      },
    };
  }
  return {
    earlier: earlier[0] as Sighting<ObservedCapability>,
    later: later[0] as Sighting<ObservedCapability>,
  };
}



/** Digest equality is order-sensitive: §7.1 hashes each port, and ports are a sequence. */
function sameDigests(a: ObservedCapability, b: ObservedCapability): boolean {
  return a.schema_ids.length === b.schema_ids.length &&
    a.schema_ids.every((digest, index) => digest === b.schema_ids[index]);
}

function digests(capability: ObservedCapability): string {
  return capability.schema_ids.length === 0 ? '(none declared)' : capability.schema_ids.join(' + ');
}


/** Sightings grouped by the step that saw them, in observation order. */
function byStep(
  sightings: Sighting<ObservedCapability>[],
): Map<string, Sighting<ObservedCapability>[]> {
  const grouped = new Map<string, Sighting<ObservedCapability>[]>();
  for (const sighting of sightings) {
    grouped.set(sighting.entry.step, [...(grouped.get(sighting.entry.step) ?? []), sighting]);
  }
  return grouped;
}

/**
 * The transport address an entry is invocable at (KCB §2.4).
 *
 * `binding.tool`, or `binding.endpoint` where the provider serves the major elsewhere, or —
 * absent a binding — the capability's **own name** at the manifest's `params.mcp`, "which is
 * 0.4.9 behaviour exactly". That last branch is why two entries with no binding collide: they
 * resolve to the one name, which is precisely what §2.4 makes non-conformant for a provider
 * serving two majors. `transport` is the field the pre-fold break-test's own proposal used and
 * is read as a synonym, so a card written against V-4's text is not seen as declaring nothing.
 */
function addressOf(capability: ObservedCapability): string | undefined {
  const binding = capability.binding;
  if (binding?.tool !== undefined) return binding.tool;
  if (binding?.endpoint !== undefined) return binding.endpoint;
  if (capability.transport !== undefined) return capability.transport;
  return undefined;
}

/**
 * KCB §7.3g's lifecycle frames of one kind, in the producer → subscriber direction.
 *
 * §7.3g is normative about the direction: the same channel carries §4.2d's subscriber →
 * producer lever, and a frame travelling that way is a request rather than a notice.
 */
function lifecycleFrames(
  control: Json | undefined,
  context: AssertionContext,
): Sighting<ObservedControlFrame>[] {
  return context.log
    .controlsSeen()
    .filter(
      (sighting) =>
        sighting.value.control === control && sighting.value.direction === 'to-subscriber',
    );
}

/** What a stream's last frame carried, for a verdict that has to say why it was not a notice. */
function describeLastFrame(entry: Observation): string {
  const controls = (entry.facts?.controls ?? []).map((frame) => frame.control);
  if (controls.length > 0) return `${controls.join(', ')} frame`;
  const facts = entry.facts;
  const payload =
    (facts?.assets.length ?? 0) + (facts?.claims.length ?? 0) > 0 ? 'payload' : 'bare';
  return `${payload} frame`;
}

/**
 * Both halves of `removal_window_meets_floor` / `_short_of_floor` — one read, opposite verdicts.
 *
 * §7.3c's floor for a **retiring capability major** is *at least the successor's next major*,
 * and that is the case where the retiring party authors the axis itself and can therefore
 * arrive at a declared removal whenever it likes. The successor is read out of the same
 * answer — the highest live major the provider served beside the retiring one — rather than
 * taken as an argument, so a scenario cannot satisfy the floor by naming a successor the
 * provider never published.
 */
function removalWindow(
  args: Json[],
  context: AssertionContext,
  want: 'meets' | 'short',
): AssertionVerdict {
  const [name, version, step] = args;
  const id = String(step);
  const seen = sightingsNamed(name, context).filter((sighting) => sighting.entry.step === id);
  const retiring = seen.find((sighting) => sighting.value.version === version);
  if (retiring === undefined) {
    return {
      ok: false,
      detail:
        seen.length === 0
          ? `no declaration of ${String(name)} was observed in ${id}`
          : `${id} did not return ${String(name)} ${String(version)} — a removal window is a property of an entry that is still served (§7.3d)`,
      support: seen.length === 0 ? context.log.forStep(id) : supportFor(seen),
    };
  }
  const declared = retiring.value.removal_version;
  if (!retiring.value.deprecated || declared === undefined) {
    return {
      ok: false,
      detail: `${String(name)} ${String(version)} names no removal version in ${id} — §7.3a: a deprecation that names no removal is not a deprecation`,
      support: supportFor([retiring]),
    };
  }
  const successors = seen.filter(
    (sighting) => !sighting.value.deprecated && majorOf(sighting.value.version) > majorOf(String(version)),
  );
  if (successors.length === 0) {
    return {
      ok: false,
      detail: `${id} returned no live successor beside ${String(name)} ${String(version)}, so §7.3c's floor has no axis to be measured on`,
      support: supportFor(seen),
    };
  }
  const successor = Math.max(...successors.map((sighting) => majorOf(sighting.value.version)));
  const floor = `${successor + 1}.0.0`;
  const meets = compareSemver(declared, floor) >= 0;
  const reading = meets
    ? `${String(name)} ${String(version)} is removed at ${declared}, at or past the successor's next major ${floor} — one full breaking-change cycle of dual service (§7.3c)`
    : `${String(name)} ${String(version)} is removed at ${declared}, earlier than the successor's next major ${floor} — conformant arithmetic and no floor at all (§7.3c)`;
  return {
    ok: want === 'meets' ? meets : !meets,
    detail: reading,
    support: supportFor([retiring, ...successors]),
  };
}

/**
 * The canonicalization rule id a published digest names (KCB §7.1 step 5), or `undefined`
 * where the prefix is bare.
 *
 * Bare is not *unknown*: step 5 says an absent rule id **means `kcb1`**, and calls that a
 * statement rather than a silence. So the two readings are kept apart — `undefined` here is
 * "the provider named none", and {@link ruleOf} is what turns that into the `kcb1` it asserts.
 */
function ruleIdOf(digest: string): string | undefined {
  const slash = digest.indexOf('/');
  if (slash < 0) return undefined;
  const hyphen = digest.indexOf('-', slash);
  return hyphen < 0 ? digest.slice(slash + 1) : digest.slice(slash + 1, hyphen);
}

/** The rule a digest was produced under — the named one, or `kcb1` by step 5's default. */
function ruleOf(digest: string): string {
  return ruleIdOf(digest) ?? 'kcb1';
}

/** The rule id behind each of an entry's published port digests, in declaration order. */
function rulesOf(capability: ObservedCapability): string[] {
  return capability.schema_ids.map(ruleOf);
}

/** The major of a semver, or -1 for a string that states none. */
function majorOf(version: string): number {
  const major = Number.parseInt(version.split('.')[0] ?? '', 10);
  return Number.isNaN(major) ? -1 : major;
}

/** Ordinary semver ordering over the three numeric fields — enough for a removal floor. */
function compareSemver(left: string, right: string): number {
  const parts = (version: string): number[] =>
    version.split('.').map((field) => {
      const value = Number.parseInt(field, 10);
      return Number.isNaN(value) ? 0 : value;
    });
  const [a, b] = [parts(left), parts(right)];
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** An entry with no stated rank sorts last — absent is not "top of the answer". */
function rankOf(capability: ObservedCapability): number {
  return capability.rank ?? Number.MAX_SAFE_INTEGER;
}

/** The log slice behind a verdict, deduplicated and in observation order. */
