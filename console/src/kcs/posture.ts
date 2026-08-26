/**
 * The autonomy-posture assertions — KCS §7 open question 1's escape hatch, fourth chapter.
 *
 * ## The koine finding this chapter is the record for
 *
 * `koine/scenarios/kcb-cross-owner-posture.md` break-tests the clause ADR-0013 authorizes,
 * and its first delta is the reason a predicate is needed at all:
 *
 * > **AP-1** — *Nothing in any spec declares what an invocation does that the caller cannot
 * > undo, or whether it is visible outside the callee's domain. Two capabilities identical
 * > on every indexed field differ by permanence, and cost ranking prefers the irreversible
 * > one.*
 *
 * That is a KCB gap and koine folded it, at **0.4.8 §4.3**. What it leaves downstream is a
 * KCS gap of exactly the shape V-8 and MA-11 already recorded: §5's control-plane group is
 * `capability_path_exists` · `cost_within_ceiling` · `tier_resolved` ·
 * `dangling_ref_tolerated` · `refused`, every one of which is about **spend or reachability**
 * — the axis AP-1 says the fabric already expresses. *"There is no field anywhere in KCB,
 * KGP, KMI, KFT or KINP against which the other half can even be stated"* was true of the
 * manifest before §4.3 and stays true of §5's vocabulary after it.
 *
 * **AP-7** is what makes the property assertable rather than merely declarable, and it is
 * the sentence this chapter is built on:
 *
 * > *The declaration rides the participant's own signed card (§5 `signing`), so it is
 * > attributable rather than asserted, and it is a **conformance criterion** — a KCS
 * > assertion (KCS §5) can state that an invocation whose class was not admitted was
 * > refused.*
 *
 * ## The three rules these are held to, unchanged from the other chapters
 *
 * 1. §5's vocabulary stays a **closed list**, cited to koine. Adding to it here would be
 *    agora re-specifying a ratified contract, which ADR-0001 puts in koine.
 * 2. These names are reported **as extensions**, so a reader can see that a scenario
 *    asserted something KCS 0.3.0 cannot say.
 * 3. An unknown predicate still fails and a declared-but-unimplemented one is still pending.
 *
 * ## And one boundary this chapter will not cross
 *
 * AP-7 is explicit that a declaration is **not** a security control: `analyzer` may declare
 * `analyze-capture` harmless and do something permanent, and no protocol mechanism detects
 * it. So nothing here asserts that a peer *behaved* as it declared — only that it declared,
 * that the reader computed the intersection, and that an unadmitted class produced a
 * refusal. A predicate that claimed more would be the advisory hint AP-2 rejects, with a
 * console's authority behind it.
 */
import type { Json } from '@agora/schemas';

import type { AssertionContext, AssertionVerdict, Evaluator } from './assertions.ts';
import type { ObservedCapability, ObservedDispatch } from './facts.ts';
import type { Observation, Sighting } from './log.ts';

/**
 * The extension vocabulary, by the KCB §4.3 clause and the koine delta each one discharges.
 */
export const POSTURE_ASSERTIONS: Record<string, string> = {
  effect_class_declared:
    'KCB §4.3a — the capability declares its effect class (reversibility × visibility), and ' +
    'an absent one reads UNKNOWN rather than harmless (kcb-cross-owner-posture Step 1, AP-1)',
  effect_classes_distinguish:
    'KCB §4.3a — two capabilities identical on every field the registry indexes are told ' +
    'apart by their declared effect (kcb-cross-owner-posture Step 1, AP-1)',
  posture_admits:
    'KCB §4.3c — the effective posture is the intersection, and this capability’s declared ' +
    'class is inside it, so the caller dispatched on a set rather than on trust ' +
    '(kcb-cross-owner-posture Step 3, AP-3/AP-4)',
  unadmitted_effect_refused:
    'KCB §4.3d/§4.3h — an unadmitted class is a REFUSAL that names the class, never a ' +
    'silent proceed and never a silent substitution of a lesser effect ' +
    '(kcb-cross-owner-posture Steps 3/5, AP-8/AP-6)',
  redispatch_narrows:
    'KCB §4.3e — every leg the callee dispatched to fulfil the invocation presents a posture ' +
    'no wider than the one it was invoked under (kcb-cross-owner-posture Step 4, AP-5)',
};

/** Every posture extension this build declares, in declaration order. */
export const POSTURE_NAMES: readonly string[] = Object.keys(POSTURE_ASSERTIONS);

/** True when `predicate` is an autonomy-posture extension. */
export function isPostureExtension(predicate: string): boolean {
  return predicate in POSTURE_ASSERTIONS;
}

export const POSTURE_EVALUATORS: Record<string, Evaluator> = {
  /**
   * §4.3a: the entry declares an `effect`. Silence fails, and that direction is the clause.
   *
   * *"Silence costs the declarant, not the caller. An absent class reads unknown, and
   * unknown is not admitted by a caller that gates on class — the same fail-safe direction
   * §4.2a took for `volume`. A callee that declines to classify loses the traffic."* An
   * advisory hint defaults to benign and puts the cost on the reader; this is the predicate
   * that keeps the two apart.
   */
  effect_class_declared(args, context) {
    const [name, expected] = args;
    const seen = named(name, context);
    if (seen.length === 0) return unseen(name, context);
    const silent = seen.filter((sighting) => sighting.value.effect === undefined);
    if (silent.length > 0) {
      return {
        ok: false,
        detail:
          `${silent.length} of ${seen.length} declaration(s) of ${String(name)} state no ` +
          `effect class — KCB §4.3a reads an absent one as UNKNOWN, and unknown is not admitted`,
        support: entries(silent),
      };
    }
    if (expected === undefined) {
      return {
        ok: true,
        detail: `${String(name)} declares effect ${classOf(seen)}`,
        support: entries(seen),
      };
    }
    const wrong = seen.filter((sighting) => sighting.value.effect !== expected);
    return {
      ok: wrong.length === 0,
      detail:
        wrong.length === 0
          ? `${String(name)} declares effect ${String(expected)}`
          : `${String(name)} declares effect ${classOf(wrong)}, not ${String(expected)}`,
      support: entries(wrong.length === 0 ? seen : wrong),
    };
  },

  /**
   * AP-1, as the comparison the caller could not make: two capabilities the registry indexes
   * identically are distinguishable on their declared effect.
   *
   * The prose's break is sharper than "no field exists" — `publish-findings` is *free* and
   * irreversible while `analyze-capture` is *paid* and reversible, so *"the single
   * pre-flight quantity the bus does compute does not merely fail to help: it ranks the
   * irreversible capability first."* Both halves must declare: one unknown side leaves the
   * pair undecided, not distinguished.
   */
  effect_classes_distinguish(args, context) {
    const [first, second] = args;
    const left = named(first, context);
    const right = named(second, context);
    if (left.length === 0) return unseen(first, context);
    if (right.length === 0) return unseen(second, context);
    const a = (left[0] as Sighting<ObservedCapability>).value.effect;
    const b = (right[0] as Sighting<ObservedCapability>).value.effect;
    if (a === undefined || b === undefined) {
      return {
        ok: false,
        detail:
          `${String(a === undefined ? first : second)} declares no effect class — a pair one ` +
          `of which is UNKNOWN is undecided, not distinguished (KCB §4.3a)`,
        support: entries([...left, ...right]),
      };
    }
    return {
      ok: a !== b,
      detail:
        a === b
          ? `${String(first)} and ${String(second)} both declare ${a} — nothing in the ` +
            `declaration says which of them cannot be undone`
          : `${String(first)} declares ${a} and ${String(second)} declares ${b}, so the caller ` +
            `chooses before dispatching rather than by running`,
      support: entries([...left, ...right]),
    };
  },

  /**
   * §4.3c: the capability's declared class is in the set the caller admitted.
   *
   * Two things this deliberately does **not** do, both of them AP-4:
   *
   * * It takes a **set**, never a rung. koine adopts no rung names, because the caller's
   *   rule and the callee's are strict on different axes — permanence versus spend — and
   *   neither posture is "higher" than the other. A predicate that ranked them would have to
   *   lose one of the two rules the prose set against each other.
   * * It defines **no total order**. Membership is the whole test; there is no "at least as
   *   restrictive as", because that comparison does not exist.
   */
  posture_admits(args, context) {
    const [name, ...admitted] = args;
    const classes = admitted.filter((entry): entry is string => typeof entry === 'string');
    const seen = named(name, context);
    if (seen.length === 0) return unseen(name, context);
    if (classes.length === 0) {
      return {
        ok: false,
        detail: `posture_admits needs the set of admitted effect classes (KCB §4.3b)`,
        support: entries(seen),
      };
    }
    const declared = (seen[0] as Sighting<ObservedCapability>).value.effect;
    if (declared === undefined) {
      return {
        ok: false,
        detail:
          `${String(name)} declares no effect class, so it is UNKNOWN and outside every ` +
          `posture — including one that admits ${classes.join(', ')} (KCB §4.3a/§4.3c)`,
        support: entries(seen),
      };
    }
    return {
      ok: classes.includes(declared),
      detail: classes.includes(declared)
        ? `${String(name)} declares ${declared}, which is in the admitted set ` +
          `{${classes.join(', ')}}`
        : `${String(name)} declares ${declared}, which the admitted set {${classes.join(', ')}} ` +
          `does not contain — the restriction wins, so this is a refusal by the caller`,
      support: entries(seen),
    };
  },

  /**
   * §4.3d and §4.3h in one predicate, because the prose puts them in one sentence: an
   * unadmitted effect is *"a **refusal** — never a silent proceed, and never a silent
   * substitution of a lesser effect"*, and the refusal *names the class* without disclosing
   * the corpus, the world or the capability's internals.
   *
   * Three checks, and the third is the one §5's `refused` cannot make. `refused` says the
   * step came back rejected; it cannot say the refusal was **attributable to the posture**
   * rather than to a ceiling, a grant or a missing route — and it cannot say nothing was
   * produced. A callee that quietly ran a lesser capability and returned *something* would
   * satisfy neither, and is the substitution KFT §3.3 already fixed a rule against.
   */
  unadmitted_effect_refused(args, context) {
    const [id, offending] = args;
    const outcome = context.outcomes.get(String(id));
    if (outcome === undefined) {
      return {
        ok: false,
        detail: `no step ${String(id)} ran`,
        support: context.log.entries().slice(),
      };
    }
    const support = context.log.forStep(String(id));
    if (outcome.expected !== 'reject' || outcome.refused === undefined) {
      return {
        ok: false,
        detail:
          `${String(id)} was not refused — KCB §4.3d admits no silent proceed for an ` +
          `unadmitted effect class`,
        support,
      };
    }
    const reason = outcome.refused.reason;
    if (typeof offending === 'string' && !reason.includes(offending)) {
      return {
        ok: false,
        detail:
          `${String(id)} was refused "${reason}", which does not name the offending class ` +
          `${offending} — KCB §4.3h requires the gate and the class`,
        support,
      };
    }
    // A substitution is observable as output: §4.3d forbids quietly serving a lesser effect,
    // so a refused step that nevertheless produced facts on any plane has done exactly that.
    const facts = context.log.factsForStep(String(id));
    const produced =
      facts.claims.length + facts.assets.length + facts.packs.length + facts.dispatches.length;
    return {
      ok: produced === 0,
      detail:
        produced === 0
          ? `${String(id)} refused with ${outcome.refused.status}: ${reason} — and produced ` +
            `nothing, so no lesser effect was substituted`
          : `${String(id)} was refused and still produced ${produced} record(s) — KCB §4.3d ` +
            `forbids a silent substitution as firmly as it forbids a silent proceed`,
      support,
    };
  },

  /**
   * §4.3e, and it is the finding that would have made the whole clause cosmetic (AP-5).
   *
   * *"A rule that holds for one hop and not for two is not a boundary rule at all, because
   * the boundary is transitive and the caller cannot enumerate the parties behind its
   * callee."* So the check is over the **legs the callee reported**, not over its own card:
   * every downstream dispatch must present an admitted set that is a subset of the one the
   * invocation was made under, mirroring §5's chain rule for spend.
   *
   * A step that reported no legs fails. The prose's whole point is that
   * `analyze-capture` looked like a leaf — *"truthfully declared as reading bytes and
   * returning claims"* — and was not, so "nothing was reported" is the observation that
   * cannot be allowed to read as "nothing happened".
   */
  redispatch_narrows(args, context) {
    const [id, ...admitted] = args;
    const outer = admitted.filter((entry): entry is string => typeof entry === 'string');
    const legs = context.log.dispatchesSeen().filter((sighting) => sighting.entry.step === id);
    if (outer.length === 0) {
      return {
        ok: false,
        detail: `redispatch_narrows needs the effect classes the invocation was made under`,
        support: context.log.forStep(String(id)),
      };
    }
    if (legs.length === 0) {
      return {
        ok: false,
        detail:
          `${String(id)} reported no delegated legs — KCB §4.3e makes a declared class cover ` +
          `the LEG, so an invocation that says nothing about what it dispatched is unverified, ` +
          `not leaf-shaped`,
        support: context.log.forStep(String(id)),
      };
    }
    const widened = legs.filter((sighting) =>
      sighting.value.admits.some((klass) => !outer.includes(klass)),
    );
    const unadmitted = legs.filter(
      (sighting) => sighting.value.effect !== undefined && !outer.includes(sighting.value.effect),
    );
    const broken = [...widened, ...unadmitted];
    return {
      ok: broken.length === 0,
      detail:
        broken.length === 0
          ? `${legs.length} leg(s) of ${String(id)} — ${legs.map(describeLeg).join('; ')} — each ` +
            `narrow or equal to {${outer.join(', ')}}`
          : `${broken.map(describeLeg).join('; ')} escapes the posture {${outer.join(', ')}} the ` +
            `invocation was made under (KCB §4.3e)`,
      support: entries(broken.length === 0 ? legs : broken),
    };
  },
};

function named(name: Json | undefined, context: AssertionContext): Sighting<ObservedCapability>[] {
  return context.log.capabilitiesSeen().filter((sighting) => sighting.value.name === name);
}

function classOf(sightings: Sighting<ObservedCapability>[]): string {
  return [...new Set(sightings.map((sighting) => sighting.value.effect ?? 'unknown'))].join(', ');
}

function describeLeg(sighting: Sighting<ObservedDispatch>): string {
  const leg = sighting.value;
  const effect = leg.effect === undefined ? '' : ` (${leg.effect})`;
  return `${leg.dispatched_by} → ${leg.capability}${effect} admitting {${leg.admits.join(', ')}}`;
}

function unseen(name: Json | undefined, context: AssertionContext): AssertionVerdict {
  return {
    ok: false,
    detail: `no declaration of ${String(name)} was observed`,
    support: context.log.entries().slice(),
  };
}

/** The log slice behind a verdict, deduplicated and in observation order. */
function entries(sightings: Sighting<unknown>[]): Observation[] {
  const found = new Map<number, Observation>();
  for (const sighting of sightings) found.set(sighting.entry.seq, sighting.entry);
  return [...found.values()].sort((a, b) => a.seq - b.seq);
}
