/**
 * The subscription-flow assertions — KCS §7 open question 1's escape hatch, third chapter.
 *
 * ## The koine finding this chapter is the record for
 *
 * `koine/scenarios/kcb-subscription-firehose.md` break-tests KCB §8.1 and ends with six
 * deltas, the last of which is about KCS rather than about KCB:
 *
 * > **BP-6** — *Transport-level flow control exists beneath A2A streaming but is
 * > **unattributable** (saturated / slow / dead are one signal) and **unassertable**: KCS
 * > §5's predicates range over interactions between participants and a stalled window is not
 * > one, so no scenario can assert that backpressure was applied and honoured.*
 *
 * BP-6 files that as *evidence for a KCS open question*, explicitly **not** as a demand on a
 * ratified spec, and koine's fold note is careful to say **no KCS version moves**. So the
 * names below are console extensions on the same terms `./versioning.ts` (V-8) and
 * `./authority.ts` (MA-11) are, and are held to the same three rules: §5 stays a closed list
 * cited to koine, these are reported *as extensions*, and an unknown or unimplemented
 * predicate still fails.
 *
 * ## What changed that makes them assertable at all
 *
 * BP-6 was true against 0.4.6, and it is the *fold* that supplies the handle. KCB **0.4.7
 * §4.2d** places one in-band control channel *between the two peers, on the binding's own
 * axis* — the only place ADR-0001's route-by-lookup-not-proxy rule admits one, which is
 * BP-5's whole point. A control frame **is** an interaction between participants, so a
 * predicate can range over it where it could never range over a stalled TCP window. koine's
 * own amendment says exactly this, and still moves no KCS version:
 *
 * > *§4.2d does supply the missing handle: a control frame is an interaction between
 * > participants, so KCS §5 predicates can range over it where a stalled transport window
 * > cannot be reached.*
 *
 * The transport-window half of BP-6 stays unassertable and is **not** encoded. That is the
 * boundary of this chapter: it asserts frames that crossed the wire, never inferences about
 * a socket.
 *
 * ## What they read
 *
 * `ObservedVolume` and `ObservedControlFrame` sightings off the observation log
 * (`facts.ts`) — what a producer **declared** on a card the console fetched, and what
 * actually travelled on the binding. Nothing is computed from the console's own arithmetic:
 * a rate this file estimated would be a test of this file rather than of the fabric.
 *
 * The fail-safe direction is §4.2a's and it is load-bearing in every predicate here: an
 * absent `volume` reads **unknown**, never *low*. BP-1 is the record of what a default
 * costs — a firehose and a trickle indistinguishable on every field the registry indexes.
 */
import type { Json } from '@agora/schemas';

import type { AssertionContext, AssertionVerdict, Evaluator } from './assertions.ts';
import type { ObservedCapability, ObservedControlFrame, ObservedVolume } from './facts.ts';
import type { Observation, Sighting } from './log.ts';

/**
 * The extension vocabulary, by the KCB §4.2 clause and the koine delta each one discharges.
 * Kept beside the evaluators so a name can never be declared without saying which break it
 * exists for.
 */
export const FLOW_ASSERTIONS: Record<string, string> = {
  subscription_volume_declared:
    'KCB §4.2a — the port declares its delivery envelope, so a subscriber can see the ' +
    'volume before it binds (kcb-subscription-firehose Step 1, BP-1)',
  volume_distinguishes:
    'KCB §4.2a — two ports identical on every field the registry indexes are told apart by ' +
    'their declared volume (kcb-subscription-firehose Step 1, BP-1)',
  backpressure_answered:
    'KCB §4.2c/§4.2d — a control frame travelled the binding and the far end answered it ' +
    'with one of the three permitted answers, never with silence ' +
    '(kcb-subscription-firehose Steps 3/4, BP-3/BP-5)',
  lossless_adaptation:
    'KCB §4.2b — the adaptation the producer applied sheds nothing, and a retraction is ' +
    'never shed (kcb-subscription-firehose Step 4, BP-3)',
  fanout_bounded:
    'KCB §4.2f — the per-delivery reference count is declared, so the lazy-fetch fan-out ' +
    'onto a third participant is predictable before binding ' +
    '(kcb-subscription-firehose Step 5, BP-4)',
};

/** Every flow extension this build declares, in declaration order. */
export const FLOW_NAMES: readonly string[] = Object.keys(FLOW_ASSERTIONS);

/** True when `predicate` is a subscription-flow extension. */
export function isFlowExtension(predicate: string): boolean {
  return predicate in FLOW_ASSERTIONS;
}

export const FLOW_EVALUATORS: Record<string, Evaluator> = {
  /**
   * §4.2a: the entry declares a `volume` envelope with a rate and a per-delivery size.
   *
   * Absence fails rather than passing as "no volume to speak of", which is the whole of
   * BP-1 in one predicate: *"A subscriber learns what it bound to by running."* The
   * envelope is optional in the manifest — §4.2a made every field optional so a 0.4.x card
   * stays conformant — so it is the **scenario** that says a given port must carry one.
   */
  subscription_volume_declared(args, context) {
    const [name] = args;
    const seen = named(name, context);
    if (seen.length === 0) return unseen(name, context);
    const silent = seen.filter((sighting) => !states(sighting.value.volume));
    return {
      ok: silent.length === 0,
      detail:
        silent.length === 0
          ? `${String(name)} declares ${describe(volumeOf(seen[0] as Sighting<ObservedCapability>))}`
          : `${silent.length} of ${seen.length} declaration(s) of ${String(name)} state no ` +
            `volume envelope — KCB §4.2a reads an absent one as UNKNOWN, never as low`,
      support: entries(silent.length === 0 ? seen : silent),
    };
  },

  /**
   * BP-1, as the comparison the subscriber could not make: two capabilities the registry
   * indexes identically are distinguishable on their declared volume.
   *
   * Both halves are required. If either states no envelope the answer is *unknown*, and a
   * pass on an unknown would be this predicate reproducing the defect it exists to catch.
   * Distinguishable means a **stated** field differs — two ports that both declare the same
   * envelope are the same firehose, which is a true answer and not this assertion's.
   */
  volume_distinguishes(args, context) {
    const [first, second] = args;
    const left = named(first, context);
    const right = named(second, context);
    if (left.length === 0) return unseen(first, context);
    if (right.length === 0) return unseen(second, context);
    const a = volumeOf(left[0] as Sighting<ObservedCapability>);
    const b = volumeOf(right[0] as Sighting<ObservedCapability>);
    if (!states(a) || !states(b)) {
      return {
        ok: false,
        detail:
          `${String(!states(a) ? first : second)} states no volume envelope — two ports one ` +
          `of which is UNKNOWN are not distinguished, they are undecided (KCB §4.2a)`,
        support: entries([...left, ...right]),
      };
    }
    const differs = (['rate', 'bytes', 'references', 'cost'] as const).filter(
      (field) => a?.[field] !== undefined && b?.[field] !== undefined && a[field] !== b[field],
    );
    return {
      ok: differs.length > 0,
      detail:
        differs.length > 0
          ? `${String(first)} ${describe(a)} vs ${String(second)} ${describe(b)} — they differ ` +
            `on ${differs.join(', ')}, so the choice is made before binding`
          : `${String(first)} and ${String(second)} declare the same envelope ${describe(a)} — ` +
            `nothing in the declaration tells a firehose from a trickle`,
      support: entries([...left, ...right]),
    };
  },

  /**
   * §4.2d in one predicate: a frame went **to the producer** on the binding's own axis, and
   * the producer answered — with one of §4.2c's three answers when the frame was a `resume`.
   *
   * The direction matters and is checked. BP-5's finding is that the host cannot be the one
   * to act, so a scenario that showed only a producer→subscriber frame would have shown the
   * half that was never in doubt. And silence is a failure rather than a pending verdict:
   * §4.2c's rule is *"MUST answer resumed / `gap-unavailable` / `resume-unsupported`, never
   * with silence"*, which is the clause that makes a gap **detectable** at all (BP-3).
   */
  backpressure_answered(args, context) {
    const [id, expected] = args;
    const onStep = context.log.controlsSeen().filter((sighting) => sighting.entry.step === id);
    if (onStep.length === 0) {
      return {
        ok: false,
        detail: `${String(id)} carried no KCB §4.2d control frame — nothing was signalled`,
        support: context.log.forStep(String(id)),
      };
    }
    const asked = onStep.filter((sighting) => sighting.value.direction === 'to-producer');
    if (asked.length === 0) {
      return {
        ok: false,
        detail:
          `${String(id)} carried ${onStep.length} control frame(s), none of them toward the ` +
          `producer — a brake the subscriber cannot pull is BP-5 again`,
        support: entries(onStep),
      };
    }
    const answers = onStep.filter((sighting) => sighting.value.answer !== undefined);
    if (answers.length === 0) {
      return {
        ok: false,
        detail:
          `${String(id)} asked ${describeFrames(asked)} and the producer answered nothing — ` +
          `KCB §4.2c forbids silence`,
        support: entries(onStep),
      };
    }
    if (expected === undefined) {
      const graded = answers.filter((sighting) => ANSWERS.includes(sighting.value.answer ?? ''));
      return {
        ok: graded.length === answers.length,
        detail:
          graded.length === answers.length
            ? `${String(id)} asked ${describeFrames(asked)} and was answered ${describeFrames(answers)}`
            : `${String(id)} was answered ${describeFrames(answers)} — KCB §4.2c permits only ` +
              `${ANSWERS.join(' / ')}`,
        support: entries(onStep),
      };
    }
    const matched = answers.filter((sighting) => sighting.value.answer === expected);
    return {
      ok: matched.length > 0,
      detail:
        matched.length > 0
          ? `${String(id)} asked ${describeFrames(asked)} and was answered ${String(expected)}`
          : `${String(id)} was answered ${describeFrames(answers)}, not ${String(expected)}`,
      support: entries(matched.length > 0 ? matched : onStep),
    };
  },

  /**
   * §4.2b: *lossless-vs-lossy is the governing question, and a retraction is never shed.*
   *
   * The prose's Step 8 is why this is one predicate rather than a rate check: coalescing,
   * batching and re-ordering move **no claim id** and change **no merge outcome**, so any
   * lossless adaptation is free and the contract's job is only to say which is which. A
   * frame that reports an adaptation and does not say whether it was lossless is the
   * silence §4.2b closes, so an absent flag fails.
   */
  lossless_adaptation(args, context) {
    const [id] = args;
    const onStep = context.log.controlsSeen().filter((sighting) => sighting.entry.step === id);
    const reported = onStep.filter((sighting) => sighting.value.lossless !== undefined);
    if (reported.length === 0) {
      return {
        ok: false,
        detail:
          `${String(id)} reported no adaptation as lossless or lossy — KCB §4.2b makes that ` +
          `the governing question, so an unstated one is not an unremarkable one`,
        support: onStep.length === 0 ? context.log.forStep(String(id)) : entries(onStep),
      };
    }
    const lossy = reported.filter((sighting) => sighting.value.lossless !== true);
    // A retraction shed is the one failure the whole leg turns on: content-addressed merge
    // leaves a gap no trace, so a graph that dropped one is internally consistent and wrong.
    const shed = context.log
      .factsForStep(String(id))
      .claims.filter((claim) => claim.relation === 'retracts');
    return {
      ok: lossy.length === 0,
      detail:
        lossy.length === 0
          ? `${String(id)} adapted losslessly (${reported.length} frame(s)), and the ` +
            `${shed.length} retraction(s) on the stream survived it`
          : `${String(id)} reported ${lossy.length} lossy adaptation(s) — KCB §4.2b never ` +
            `permits shedding a retraction, and a merge past one leaves no hole to find`,
      support: entries(lossy.length === 0 ? reported : lossy),
    };
  },

  /**
   * §4.2f: `volume.references` makes the lazy-`fetch` fan-out predictable before binding.
   *
   * BP-4's shape is that the rate `mediastore` absorbs is set by `worldsim`'s coalescing
   * window times `analyzer`'s delta-L tolerance obligation — and **neither of those parties
   * is `mediastore`**. The declaration is what lets the subscriber bound its own traffic,
   * so the predicate reads the reference count and, when the scenario names one, the
   * ceiling the subscriber undertook to keep it under.
   */
  fanout_bounded(args, context) {
    const [name, ceiling] = args;
    const seen = named(name, context);
    if (seen.length === 0) return unseen(name, context);
    const volume = volumeOf(seen[0] as Sighting<ObservedCapability>);
    if (volume?.references === undefined) {
      return {
        ok: false,
        detail:
          `${String(name)} declares no volume.references — the fetch fan-out onto a third ` +
          `participant is discoverable only by running (KCB §4.2f)`,
        support: entries(seen),
      };
    }
    if (typeof ceiling !== 'number') {
      return {
        ok: true,
        detail: `${String(name)} declares ${volume.references} reference(s) per delivery`,
        support: entries(seen),
      };
    }
    const perSecond = volume.references * (volume.rate ?? 1);
    return {
      ok: perSecond <= ceiling,
      detail:
        `${String(name)} declares ${volume.references} reference(s) per delivery at ` +
        `${volume.rate ?? 1}/s = ${perSecond} fetch/s against a bound of ${ceiling}`,
      support: entries(seen),
    };
  },
};

/** §4.2c's closed set of answers. Anything else is the silence the clause forbids. */
const ANSWERS = ['resumed', 'gap-unavailable', 'resume-unsupported'];

function named(name: Json | undefined, context: AssertionContext): Sighting<ObservedCapability>[] {
  return context.log.capabilitiesSeen().filter((sighting) => sighting.value.name === name);
}

function volumeOf(sighting: Sighting<ObservedCapability>): ObservedVolume | undefined {
  return sighting.value.volume;
}

/** An envelope with no stated field is a declaration of nothing, which §4.2a reads unknown. */
function states(volume: ObservedVolume | undefined): boolean {
  return volume !== undefined && Object.values(volume).some((field) => field !== undefined);
}

function describe(volume: ObservedVolume | undefined): string {
  if (!states(volume) || volume === undefined) return 'no volume envelope';
  const parts = [
    volume.rate === undefined ? undefined : `${volume.rate}/s`,
    volume.bytes === undefined ? undefined : `${volume.bytes} bytes each`,
    volume.references === undefined ? undefined : `${volume.references} refs each`,
    volume.cost === undefined ? undefined : `${volume.cost} units each`,
  ].filter((part): part is string => part !== undefined);
  return `volume(${parts.join(', ')})`;
}

function describeFrames(sightings: Sighting<ObservedControlFrame>[]): string {
  return sightings
    .map((sighting) => sighting.value.answer ?? sighting.value.control)
    .join(', ');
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
