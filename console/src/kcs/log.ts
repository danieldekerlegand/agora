/**
 * The observation log (KCS §4.2).
 *
 * Every request, response and stream frame the console sees is recorded here, "stamped
 * with participant, plane, KINP ids touched, transaction time". Assertions (§5) are
 * evaluated *against the log*, not against a return value, which is what makes the console
 * an observer rather than a test harness with opinions: the report can always show the
 * slice of traffic that supports each verdict.
 *
 * Entries hold summaries and ids, never blobs — KMI §7 says bytes are fetched by id, and a
 * log that inlined them would be the payload hub ADR-0001 forbids.
 */
import type { Json, JsonObject, Plane } from '@agora/schemas';

import {
  idsIn,
  isEmpty,
  noFacts,
  type Facts,
  type ObservedAsset,
  type ObservedCapability,
  type ObservedClaim,
  type ObservedControlFrame,
  type ObservedCrossCheck,
  type ObservedDispatch,
  type ObservedLink,
  type ObservedPrefixAudit,
  type ObservedResolution,
} from './facts.ts';
import { idsInExchange, type ExchangeRecord } from './exchange.ts';

/** Which side of a connection an entry recorded. */
export type Direction = 'request' | 'response' | 'frame';

/** A fact and the entry that saw it — a verdict's support slice comes back in this shape. */
export interface Sighting<T> {
  entry: Observation;
  value: T;
}

export interface Observation {
  /** Monotonic within a run — the log's own ordering, independent of wall clock. */
  seq: number;
  /** Transaction time (§4.2), ISO-8601. */
  at: string;
  /** The step that produced the traffic. */
  step: string;
  /** KINP identity of the peer, or `agora:agent:console` for the console's own acts. */
  participant: string;
  plane?: Plane | undefined;
  direction: Direction;
  /** KINP ids this entry touched — entities, worlds, assets, capabilities. */
  entities: string[];
  /** A summary: status, endpoint, resolved tier, cost. Never payload bytes. */
  detail: JsonObject;
  /**
   * The plane-typed records this entry carried (KGP claims, KMI assets, KINP links).
   * Present only when the peer stated them in a plane shape — the §5 assertions read
   * these, which is how a verdict is about the fabric rather than about generated text.
   */
  facts?: Facts | undefined;
  /**
   * The KCS §9 exchange record this entry carried, when the emitter emitted one
   * (`exchange.ts`). This is the only way an entry can be *about* an exchange the console
   * was not a party to — a passive observer may subscribe, never tap somebody else's wire
   * (ADR-0001 decision 7). §9(f) puts a record here and nowhere else: it is an entry in this
   * §4 log, stamped like every other, recognised by its own `kind` discriminator.
   */
  exchange?: ExchangeRecord | undefined;
}

/** What a caller hands {@link ObservationLog.record}; `seq` and `at` are the log's to stamp. */
export type ObservationDraft = Omit<Observation, 'seq' | 'at'>;

/** The console's own KINP identity — it is a participant too (KCS §4). */
export const CONSOLE_IDENTITY = 'agora:agent:console';

export class ObservationLog {
  private readonly recorded: Observation[] = [];
  private seq = 0;

  private readonly now: () => string;

  constructor(now: () => string = () => new Date().toISOString()) {
    this.now = now;
  }

  record(draft: ObservationDraft): Observation {
    // Ids the facts touched join `entities` automatically: §4.2 wants every entry stamped
    // with the KINP ids it touched, and a recorder that had to list them by hand would
    // eventually forget one — silently narrowing what an assertion can find.
    const facts = draft.facts;
    const touched = [
      ...(facts === undefined || isEmpty(facts) ? [] : idsIn(facts)),
      ...(draft.exchange === undefined ? [] : idsInExchange(draft.exchange)),
    ];
    const entities =
      touched.length === 0 ? draft.entities : [...new Set([...draft.entities, ...touched])];
    const entry: Observation = { ...draft, entities, seq: ++this.seq, at: this.now() };
    this.recorded.push(entry);
    return entry;
  }

  entries(): readonly Observation[] {
    return this.recorded;
  }

  /** The slice of traffic a step produced — what a report shows beneath its verdict. */
  forStep(id: string): Observation[] {
    return this.recorded.filter((entry) => entry.step === id);
  }

  /** Every KINP id the run touched, in first-seen order. */
  entitiesTouched(): string[] {
    const seen = new Set<string>();
    for (const entry of this.recorded) for (const id of entry.entities) seen.add(id);
    return [...seen];
  }

  /** Every claim the run observed, each with the entry that saw it. */
  claimsSeen(): Sighting<ObservedClaim>[] {
    return this.sightings((facts) => facts.claims);
  }

  /** Every asset envelope the run observed, each with the entry that saw it. */
  assetsSeen(): Sighting<ObservedAsset>[] {
    return this.sightings((facts) => facts.assets);
  }

  /** Every equivalence / lineage link the run observed (KINP §4.2, KMI §3). */
  linksSeen(): Sighting<ObservedLink>[] {
    return this.sightings((facts) => facts.links);
  }

  /**
   * Every KCS §9 exchange record the run observed, each with the entry that carried it.
   *
   * There is deliberately **no** `…ForStep` companion. A record is bound to a step on the
   * facts it states (§5.1b) and never on log adjacency, which is precisely what filtering
   * this list by `entry.step` would be — see `evidence.ts`'s `recordsBoundTo`.
   */
  exchangesSeen(): Sighting<ExchangeRecord>[] {
    return this.recorded.flatMap((entry) =>
      entry.exchange === undefined ? [] : [{ entry, value: entry.exchange }],
    );
  }

  /**
   * Every capability declaration the run observed (KCB §2/§7).
   *
   * The control plane's answer to `claimsSeen`/`assetsSeen`, and the reason it is a
   * *sequence* rather than a lookup: KCB §7's properties are about the same `(name, major)`
   * seen twice, so a predicate needs both sightings and the step each came from.
   */
  capabilitiesSeen(): Sighting<ObservedCapability>[] {
    return this.sightings((facts) => facts.capabilities);
  }

  /**
   * Every KCB §4.2d subscription control frame the run observed.
   *
   * A sequence for the same reason as `capabilitiesSeen`: §4.2c's property is about a
   * request and the answer it got back, so a predicate needs both frames and the step each
   * arrived on.
   */
  controlsSeen(): Sighting<ObservedControlFrame>[] {
    return this.sightings((facts) => facts.controls);
  }

  /** Every KCB §4.3e delegated leg a callee reported. */
  dispatchesSeen(): Sighting<ObservedDispatch>[] {
    return this.sightings((facts) => facts.dispatches);
  }

  /**
   * Every cross-check verdict a consumer reported (KCB §7.1's reader obligation).
   *
   * A sequence, and with the entry that saw it, for the same reason as `capabilitiesSeen`:
   * the property under test is *which step the consumer said this in*, since §7.1's fold
   * turns on a consumer reaching the right verdict about a port it has just read.
   */
  crossChecksSeen(): Sighting<ObservedCrossCheck>[] {
    return this.sightings((facts) => facts.cross_checks);
  }

  /**
   * Every §4 identity decision a resolver reported (KINP §4.1 closures, §4.5 reconciliations).
   *
   * With the entry that saw it, for the reason `capabilitiesSeen` is: §4.1's rule is about the
   * view **one step** computed, and §4.5's fourth branch about the verdict **one step** reached,
   * so a predicate that could not say which step a decision came from could not tell two
   * authorities' answers to the same question apart.
   */
  resolutionsSeen(): Sighting<ObservedResolution>[] {
    return this.sightings((facts) => facts.resolutions);
  }

  /** Every prefix-disjointness audit a merger reported (KINP §3.4). */
  prefixAuditsSeen(): Sighting<ObservedPrefixAudit>[] {
    return this.sightings((facts) => facts.prefix_audits);
  }

  /** The facts one step produced, merged — what a per-step assertion evaluates over. */
  factsForStep(id: string): Facts {
    const merged = noFacts();
    for (const entry of this.forStep(id)) {
      if (entry.facts === undefined) continue;
      merged.claims.push(...entry.facts.claims);
      merged.assets.push(...entry.facts.assets);
      merged.links.push(...entry.facts.links);
      merged.packs.push(...entry.facts.packs);
      merged.capabilities.push(...entry.facts.capabilities);
      merged.controls.push(...entry.facts.controls);
      merged.dispatches.push(...entry.facts.dispatches);
      merged.cross_checks.push(...entry.facts.cross_checks);
      merged.resolutions.push(...entry.facts.resolutions);
      merged.prefix_audits.push(...entry.facts.prefix_audits);
    }
    return merged;
  }

  private sightings<T>(pick: (facts: Facts) => T[]): Sighting<T>[] {
    const found: Sighting<T>[] = [];
    for (const entry of this.recorded) {
      if (entry.facts === undefined) continue;
      for (const value of pick(entry.facts)) found.push({ entry, value });
    }
    return found;
  }
}

/** A summary field, guarded: `undefined` is dropped rather than serialised as null. */
export function detail(fields: Record<string, Json | undefined>): JsonObject {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as JsonObject;
}
