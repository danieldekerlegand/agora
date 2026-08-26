/**
 * `kcs:subscription-firehose` — a high-volume world, and a subscriber that can slow it down.
 *
 * **Source of truth:** `koine/scenarios/kcb-subscription-firehose.md`. That leg was walked
 * against **KCB 0.4.6** and broke in five places (**BP-1…BP-5**, two of them blocking) plus
 * one finding about KCS itself (**BP-6**). All five KCB deltas were folded on 2026-08-26 into
 * **KCB 0.4.7** as normative **§4.2**, and koine states what a re-run has to show:
 *
 * > *Step 1 distinguishes the two worlds before binding, Step 2's meter moves, Step 3's table
 * > has a lever that is not disconnect, Step 4 resumes without a snapshot and cannot silently
 * > miss a retraction, Step 5's limit survives the hop, and Step 6 names a party that is
 * > actually on the path.*
 *
 * This document is that re-run. The six clauses it exercises map one-to-one onto the six
 * things the prose could not do:
 *
 * | Prose | Broke because | §4.2 clause | Asserted by |
 * |---|---|---|---|
 * | Step 1 | no volume field on any port | §4.2a | `subscription_volume_declared`, `volume_distinguishes` |
 * | Step 2 | `cost` sits on a capability; a world is not one | §4.2e | `cost_within_ceiling` at delivery |
 * | Step 3 | the only lever was disconnect | §4.2d | `backpressure_answered` |
 * | Step 4 | no resumption operand; a gap left no trace | §4.2b/c | `backpressure_answered`, `lossless_adaptation` |
 * | Step 5 | the fan-out hit a party to neither binding | §4.2f | `fanout_bounded`, `refused` |
 * | Step 6 | the assignee was off the path (ADR-0001) | §4.2d | the direction of the frame itself |
 *
 * ## Where the host is, and why it is not a participant
 *
 * BP-5 is the blocking finding and it is a *negative*: §8.1 parked flow control on the host's
 * cost advisor, and §3 / ADR-0001 keep the host off the stream path — *"it returns addresses
 * and no traffic flows through it"*. §4.2d answers it by putting the channel **between the
 * two peers, on the binding's own axis**, and §4.2d says it composes across §3.1 federation
 * unchanged *precisely because it never needed a party with jurisdiction over both ends*.
 *
 * So `orchestrator` is deliberately absent from the cast. Standing it up to observe it do
 * nothing would encode the parking assignment rather than the fold, and a participant that
 * is party to no binding is exactly the thing the finding says cannot be in position. What
 * carries BP-5 instead is the **direction** of the control frame: `backpressure_answered`
 * fails unless a frame travelled *to the producer*, which is a brake only the subscriber can
 * pull. A run in which the host acted would not produce that observation.
 *
 * ## BP-6, and the line this encoding will not cross
 *
 * BP-6 is the finding that KCS §5 cannot assert backpressure at all: its predicates *"range
 * over interactions between participants and a stalled transport window is not one"*. koine
 * filed it as evidence for a KCS open question and moved no KCS version, and its fold note
 * says what changed: *"§4.2d does supply the missing handle: a control frame is an
 * interaction between participants, so KCS §5 predicates can range over it where a stalled
 * transport window cannot be reached."*
 *
 * `../flow.ts` is that handle, declared as a **console extension** on the same terms as
 * `../versioning.ts` (V-8) and `../authority.ts` (MA-11) — never as a name in
 * `ASSERTION_PLANES`. The **transport-window** half of BP-6 stays unassertable and is not
 * encoded: Step 7 is walked (the fixtures record what the producer did) and nothing here
 * asserts that a socket stalled, because that is precisely the inference BP-6 says a
 * conformance run may not make.
 *
 * **Cast.** koine's, minus the host: `worldsim` runs the high-volume world, `analyzer` is the
 * subscriber under test, `refkb` publishes the *low*-volume control case, `mediastore` holds
 * the CAS the deltas' references resolve against. All KINP §3.4 illustrative placeholders.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  FIREHOSE_ANALYZER,
  FIREHOSE_MEDIASTORE,
  FIREHOSE_REFKB,
  FIREHOSE_WORLDSIM,
} from '../../fixtures/koine.ts';

export const WORLDSIM = 'worldsim:agent:author';
export const ANALYZER = 'analyzer:agent:pipeline';
export const REFKB = 'refkb:agent:resolver';
export const MEDIASTORE = 'mediastore:agent:store';

export const ALDERFOREST = 'worldsim:world:alderforest';

/** The two ports Step 1 set side by side — same plane, same dialect, same `schema_id`. */
const FIREHOSE = 'alderforest.stream';
const TRICKLE = 'consensus-reality.stream';

/** The reference whose bytes had not propagated — delta L, which §4.2f leans on. */
const NOT_YET_PROPAGATED = 'worldsim:asset:blake3-f1a001';
/** The reference the CAS holder refused on its own bound — §4.2f's refusal. */
const OVER_THE_HOLDERS_BOUND = 'worldsim:asset:blake3-f1a002';

/** `analyzer`'s `subscribe:world/alderforest` ceiling (§5), which BP-2 found inert. */
const CEILING = 50_000;

/**
 * 120 references per delivery × 4 deliveries/second. BP-4's arithmetic, which nobody could
 * do before binding because neither operand was declared anywhere.
 */
const FANOUT = 480;

export const SUBSCRIPTION_FIREHOSE: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:subscription-firehose',
  title: 'A high-volume world under a subscriber that can see it coming (KCB §4.2)',
  timeout_ms: 60_000,
  participants: [
    { identity: WORLDSIM, planes: ['knowledge'], standin: { fixtures: FIREHOSE_WORLDSIM } },
    { identity: ANALYZER, planes: ['knowledge'], standin: { fixtures: FIREHOSE_ANALYZER } },
    { identity: REFKB, planes: ['knowledge'], standin: { fixtures: FIREHOSE_REFKB } },
    { identity: MEDIASTORE, planes: ['media'], standin: { fixtures: FIREHOSE_MEDIASTORE } },
  ],

  steps: [
    // ---- Step 1 — discovery, before anything is bound. ----
    {
      id: 'describe-the-firehose',
      kind: 'invoke',
      title:
        'Step 1 — `find(plane: knowledge, dialect: grounding-only)` returns the high-volume ' +
        'world’s port. At 0.4.6 everything it carried was shape; §4.2a adds the one property ' +
        'that determines whether the binding is survivable',
      participant: WORLDSIM,
      capability: 'describe.alderforest',
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', shape: 'world-state-delta' },
          value: { of: FIREHOSE },
        },
      ],
    },
    {
      id: 'describe-the-trickle',
      kind: 'invoke',
      title:
        'Step 1 — and the control case, which is the half that makes BP-1 a finding rather ' +
        'than a complaint: the two ports carry the SAME `schema_id`, the payload declaration ' +
        'being identical, and differ by six orders of magnitude in delivery volume',
      participant: REFKB,
      capability: 'describe.consensus-reality',
      after: ['describe-the-firehose'],
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', shape: 'world-state-delta' },
          value: { of: TRICKLE },
        },
      ],
    },

    // ---- Steps 2, 3 and 6 — the binding, the meter, and the brake. ----
    {
      id: 'firehose-stream',
      kind: 'subscribe',
      title:
        'Steps 2, 3 and 6 at once — the stream runs, §4.2e evaluates the ceiling AT DELIVERY ' +
        'rather than at an invoke that never comes, and the subscriber pulls a brake that ' +
        'exists: a §4.2d control frame to the producer, on the binding’s own axis',
      participant: WORLDSIM,
      world: ALDERFOREST,
      after: ['describe-the-trickle'],
      timeout_ms: 30_000,
    },

    // ---- Step 5 — the fan-out onto a party to neither binding. ----
    {
      id: 'lazy-fetch-not-yet-propagated',
      kind: 'fetch',
      title:
        'Step 5 — the delta’s asset references are fetched lazily (delta L), and one of them ' +
        'has not propagated. Tolerating it is the obligation §4.2f’s refusal lands on',
      participant: MEDIASTORE,
      asset: NOT_YET_PROPAGATED,
      after: ['firehose-stream'],
      expect: 'reject',
    },
    {
      id: 'lazy-fetch-over-the-holders-bound',
      kind: 'fetch',
      title:
        'Step 5 — BP-4’s answer: the CAS holder has a bound of its own and enforces it as a ' +
        'REFUSAL, which lands on the pending-fetch tolerance that already existed rather ' +
        'than needing a new mechanism at the hop',
      participant: MEDIASTORE,
      asset: OVER_THE_HOLDERS_BOUND,
      after: ['firehose-stream'],
      expect: 'reject',
    },

    // ---- Step 4 — the gap, and the operand that makes it detectable. ----
    {
      id: 'resume-after-the-gap',
      kind: 'subscribe',
      title:
        'Step 4 — the subscriber dropped at delta 1,412 and names the last `basis` it saw. ' +
        '§4.2c makes the producer answer resumed / gap-unavailable / resume-unsupported, ' +
        'NEVER with silence — which is the whole of what makes a gap detectable',
      participant: WORLDSIM,
      capability: 'alderforest.resume',
      after: ['lazy-fetch-not-yet-propagated', 'lazy-fetch-over-the-holders-bound'],
      timeout_ms: 30_000,
    },
    {
      id: 'merged-graph',
      kind: 'invoke',
      title:
        'Step 4’s sharp edge, closed — the retraction that fell in the gap is replayed, so ' +
        'the merged graph is not the internally-consistent-and-factually-wrong one the prose ' +
        'describes: content-addressed merge leaves a gap no trace, so the gap must not exist',
      participant: ANALYZER,
      capability: 'merge.report',
      after: ['resume-after-the-gap'],
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [ALDERFOREST] },
          value: { through: 'worldsim:pack:sha256-d1573f' },
        },
      ],
    },

    // ---- Assertions: §5 where it reaches, ../flow.ts where BP-6 says it cannot. ----
    {
      id: 'the-firehose-declares-its-volume',
      kind: 'assert',
      title:
        'BP-1, closed (§4.2a) — the envelope is on the port, outside the `schema_id` digest ' +
        'as `cost` is, and an absent one reads UNKNOWN rather than low',
      predicate: 'subscription_volume_declared',
      args: [FIREHOSE],
    },
    {
      id: 'a-firehose-is-distinguishable-from-a-trickle',
      kind: 'assert',
      title:
        'BP-1, the comparison the subscriber could not make — the two ports are identical on ' +
        'every field the registry indexes and are told apart before either is bound',
      predicate: 'volume_distinguishes',
      args: [FIREHOSE, TRICKLE],
    },
    {
      id: 'the-stream-was-metered-at-delivery',
      kind: 'assert',
      title:
        'BP-2, closed (§4.2e) — the port’s `volume.cost` is the missing operand and delivery ' +
        'is the missing evaluation point, so the ceiling is a live number rather than a ' +
        'decorative one that reads 50,000 after 3.4 TB',
      predicate: 'cost_within_ceiling',
      args: ['firehose-stream', CEILING],
    },
    {
      id: 'the-subscriber-has-a-lever-that-is-not-disconnect',
      kind: 'assert',
      title:
        'BP-3 and BP-5, closed (§4.2d) — a control frame travelled TO THE PRODUCER and was ' +
        'answered. A ceiling is a cliff and backpressure is a brake; this is the brake, and ' +
        'its direction is why no party with jurisdiction over both ends is needed',
      predicate: 'backpressure_answered',
      args: ['firehose-stream', 'rate-limited'],
    },
    {
      id: 'the-slowdown-shed-nothing',
      kind: 'assert',
      title:
        'BP-3, the governing question (§4.2b) — coalescing, batching and re-ordering move no ' +
        'claim id and change no merge outcome, so the contract’s job is to say which ' +
        'adaptations are lossless rather than how fast a stream may run',
      predicate: 'lossless_adaptation',
      args: ['firehose-stream'],
    },
    {
      id: 'the-resume-was-answered-rather-than-met-with-silence',
      kind: 'assert',
      title:
        'BP-3, closed (§4.2c) — an optional content-addressed `resume` operand, not a new ' +
        'verb, and three permitted answers. Silence is what made the 0.4.6 gap undetectable',
      predicate: 'backpressure_answered',
      args: ['resume-after-the-gap'],
    },
    {
      id: 'the-retraction-in-the-gap-was-never-shed',
      kind: 'assert',
      title:
        'BP-3’s sharp edge (§4.2b) — a retraction is never shed, because a merged graph ' +
        'records what arrived and there is nothing in it shaped like what did not',
      predicate: 'lossless_adaptation',
      args: ['resume-after-the-gap'],
    },
    {
      id: 'the-fetch-fanout-was-predictable-before-binding',
      kind: 'assert',
      title:
        'BP-4, closed (§4.2f) — `volume.references` × the declared rate is the fan-out, ' +
        'computable from the card. The rate `mediastore` absorbs is now something the ' +
        'subscriber undertook rather than something two other parties set for it',
      predicate: 'fanout_bounded',
      args: [FIREHOSE, FANOUT],
    },
    {
      id: 'the-unpropagated-reference-was-tolerated',
      kind: 'assert',
      title:
        'Step 8 held, and §4.2f rests on it — delta L’s tolerance already existed, which is ' +
        'why a CAS holder’s limit needed no new mechanism at the hop',
      predicate: 'dangling_ref_tolerated',
      args: [NOT_YET_PROPAGATED],
    },
    {
      id: 'the-cas-holder-refused-on-its-own-bound',
      kind: 'assert',
      title:
        'BP-4 — and the bound BITES at the third participant, which is the party the ' +
        'firehose was amplified onto without its consent',
      predicate: 'refused',
      args: ['lazy-fetch-over-the-holders-bound'],
    },
    {
      id: 'the-merged-claims-stay-in-the-streamed-world',
      kind: 'assert',
      title:
        'Step 8 held — the payload layer is rate-safe by construction, so a coalesced, ' +
        'resumed, re-ordered stream lands its claims in exactly the world it always did',
      predicate: 'claim_in_world',
      args: ['analyzer:claim:sha256-cc03', ALDERFOREST],
    },
    {
      id: 'the-replayed-retraction-says-who-asserted-it',
      kind: 'assert',
      title:
        'KGP §6 — retraction is a lifecycle relation, never a deletion, so the replayed ' +
        'delta carries a claim with provenance rather than a hole',
      predicate: 'provenance_present',
      args: ['retracts'],
    },
    {
      id: 'the-resumed-stream-completed',
      kind: 'assert',
      title:
        'Step 4 — the recovery is not a full snapshot of a high-volume world demanded of an ' +
        'already-saturated subscriber. It is a range, and it finished',
      predicate: 'completes',
      args: ['resume-after-the-gap'],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title:
        'Steps 1–7 walk where they broke, and Step 8’s four holds are undisturbed — no new ' +
        'verb, no new plane, no new port kind, and §7.2 untouched',
      predicate: 'always_completes',
    },
  ],
};
