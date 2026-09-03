/**
 * The support a verdict is built from — the three helpers every capability-shaped assertion
 * evaluator needs, in one place.
 *
 * A §5 predicate and a console extension answer the same two questions before they can say
 * anything: *which sightings of this capability did the log see*, and *what does the report
 * show as the evidence*. `flow.ts`, `posture.ts` and `versioning.ts` had each grown a private,
 * byte-identical copy of all three — one directory apart — which is the shape a wrong answer
 * takes when only two of the three are later fixed. There is nothing chapter-specific in any
 * of them, so there is one copy.
 *
 * A verdict's `support` is a slice of the log and never a blob: KCS §4.2's entries carry
 * summaries and ids, and {@link supportFor} preserves that by keying on `seq`.
 */
import type { Json } from '@agora/schemas';

import type { AssertionContext, AssertionVerdict } from './assertions.ts';
import type { ObservedCapability } from './facts.ts';
import type { Observation, Sighting } from './log.ts';

/** Every sighting of the capability a predicate's argument names. */
export function sightingsNamed(
  name: Json | undefined,
  context: AssertionContext,
): Sighting<ObservedCapability>[] {
  return context.log.capabilitiesSeen().filter((sighting) => sighting.value.name === name);
}

/**
 * The verdict for a capability the run never declared. It fails rather than passing vacuously —
 * a predicate that returns `ok` on an empty log is a lie (`assertions.test.ts` checks exactly
 * that for every declared extension) — and it carries the whole log as support, because "what
 * WAS observed" is the only useful evidence for "not this".
 */
export function unseenVerdict(name: Json | undefined, context: AssertionContext): AssertionVerdict {
  return {
    ok: false,
    detail: `no declaration of ${String(name)} was observed`,
    support: context.log.entries().slice(),
  };
}

/** The log slice behind a verdict, deduplicated and in observation order. */
export function supportFor(sightings: Sighting<unknown>[]): Observation[] {
  const found = new Map<number, Observation>();
  for (const sighting of sightings) found.set(sighting.entry.seq, sighting.entry);
  return [...found.values()].sort((a, b) => a.seq - b.seq);
}
