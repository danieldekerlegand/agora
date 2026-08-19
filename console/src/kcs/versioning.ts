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
 */
import type { Json } from '@agora/schemas';

import type { AssertionContext, AssertionVerdict, Evaluator } from './assertions.ts';
import type { ObservedCapability } from './facts.ts';
import type { Observation, Sighting } from './log.ts';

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
      support: entries([earlier, later]),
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
    const seen = named(name, context);
    if (seen.length === 0) return unseen(name, context);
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
        support: entries(group),
      };
    }
    return {
      ok: false,
      detail: `no answer carried ${String(name)} at both ${String(predecessor)} and ${String(successor)} — the dual-serving window was never observed`,
      support: entries(seen),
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
    const seen = named(name, context);
    const retiring = seen.filter((sighting) => sighting.value.version === version);
    if (retiring.length === 0) {
      return {
        ok: false,
        detail:
          seen.length === 0
            ? `no declaration of ${String(name)} was observed`
            : `${String(name)} ${String(version)} was not returned at all — a removed entry is not a marked one`,
        support: entries(seen),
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
        support: entries(retiring),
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
      support: entries(below.length > 0 ? below : marked),
    };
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
    support: entries([earlier, later]),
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
  const seen = named(name, context);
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
        support: entries(seen),
      },
    };
  }
  return {
    earlier: earlier[0] as Sighting<ObservedCapability>,
    later: later[0] as Sighting<ObservedCapability>,
  };
}

function named(name: Json | undefined, context: AssertionContext): Sighting<ObservedCapability>[] {
  return context.log.capabilitiesSeen().filter((sighting) => sighting.value.name === name);
}

function unseen(name: Json | undefined, context: AssertionContext): AssertionVerdict {
  return {
    ok: false,
    detail: `no declaration of ${String(name)} was observed`,
    support: context.log.entries().slice(),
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

/** An entry with no stated rank sorts last — absent is not "top of the answer". */
function rankOf(capability: ObservedCapability): number {
  return capability.rank ?? Number.MAX_SAFE_INTEGER;
}

/** The log slice behind a verdict, deduplicated and in observation order. */
function entries(sightings: Sighting<ObservedCapability>[]): Observation[] {
  const found = new Map<number, Observation>();
  for (const sighting of sightings) found.set(sighting.entry.seq, sighting.entry);
  return [...found.values()].sort((a, b) => a.seq - b.seq);
}
