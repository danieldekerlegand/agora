/**
 * `kcs:format-stress` — the format itself, encoded.
 *
 * **Source of truth:** `koine/scenarios/kcs-format-stress.md`. This one is different in kind
 * from its six siblings, and koine says so: its subject is **KCS**, so *"the artefact that
 * exercises KCS's clauses is not a run of it — it is the attempt to encode the six other
 * scenarios in it, and every place the format could not say what a scenario needed."* KCS is
 * therefore the one spec whose conformance artefact is earned by **use** rather than by a
 * run.
 *
 * So what is this document for, if the encoding of the other six is already the artefact?
 * It is the **regression test on that artefact**. The four deltas the stress test produced
 * were folded into KCS 0.2.0, and each of them is a mechanism a console can silently lose:
 * a runner that stopped threading bindings, or stopped honoring `expect: reject`, or started
 * preferring a stand-in over a live registration, would not fail any of the other six loudly
 * — it would fail them *confusingly*, several assertions at a time, with the cause a
 * directory away. This document exercises the four mechanisms directly and in isolation, so
 * a break in the format's own machinery says which delta broke.
 *
 * **The four deltas, one exercise each:**
 *
 * * **M — step `id` + `${id.path}` bindings.** The break that started it: the extraction
 *   step *mints a provisional-local entity id at run time* (KINP §6), and Attempt 1 had no
 *   way to write "the entity `extract` produced". Every binding form the runner can produce
 *   is threaded here — a `fetch`'s asset id, a `resolve`'s canonical id, an `emit`'s minted
 *   claim id — and each is then used as an **assertion operand**, which is precisely what
 *   Attempt 1 could not write.
 * * **N — stand-in participants.** Both peers are stood in for. The report's `stubbed` flag
 *   is the observable, and it is asserted by this scenario's test rather than by a predicate
 *   — §5 has no vocabulary for "how was this peer reached", and inventing one would be
 *   asserting about the console rather than about the fabric.
 * * **O — `expect: ok | reject` and `refused(step)`.** Attempt 2's two negative paths, both
 *   of them KCB security properties: an **unauthorized `fetch`** and an **over-ceiling
 *   `invoke`**. Without delta O a rejected fetch looks like a scenario failure and aborts
 *   the run, which is why the refusals we most want to verify were the ones the format
 *   could not express.
 * * **P — `timeout_ms`.** A liveness bound at both levels the spec allows, so
 *   `completes(step)` and `always_completes(scenario)` rest on something rather than
 *   presupposing it.
 *
 * **And the two things Attempt 2 recorded as held**, which are regressions worth keeping:
 * the cross-plane path / cost / `source_world` assertions express the positive-path
 * invariants, and `after: […]` expresses the interleavings the pressure tests exercised —
 * so two steps here run concurrently off a shared dependency rather than in declared order.
 *
 * **Cast.** Attempt 2's own: `analyzer` (knowledge producer) and `mediastore` (media
 * producer, the "consumer now, provider later" peer whose non-adoption produced delta N).
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import { FORMAT_STRESS_ANALYZER, FORMAT_STRESS_MEDIASTORE } from '../../fixtures/koine.ts';

export const ANALYZER = 'analyzer:agent:pipeline';
export const MEDIASTORE = 'mediastore:agent:composer';

export const ALDERFOREST = 'worldsim:world:alderforest';

/** The provisional local the extraction minted before it knew what it had seen (KINP §6). */
const EXTRACTED = 'analyzer:local:ent:e-8842';
const NAPOLEON = 'refkb:ent:napoleon-i';

const FOOTAGE = 'mediastore:asset:blake3-a1b2c3';
const UNGRANTED = 'mediastore:asset:blake3-deadbe';

const CEILING = 2000;

export const FORMAT_STRESS: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:format-stress',
  title: 'The four KCS 0.2.0 deltas, exercised one mechanism at a time',
  // Delta P, at the scenario level: the bound the liveness assertions rest on.
  timeout_ms: 60_000,
  participants: [
    { identity: ANALYZER, planes: ['knowledge'], standin: { fixtures: FORMAT_STRESS_ANALYZER } },
    {
      identity: MEDIASTORE,
      planes: ['media', 'knowledge'],
      standin: { fixtures: FORMAT_STRESS_MEDIASTORE },
    },
  ],

  setup: [
    {
      id: 'stream',
      kind: 'subscribe',
      title:
        'Attempt 1 — the extraction pass publishes a claim about an entity it minted at run ' +
        'time. Nothing in the document knows that id in advance, which is delta M in one line',
      participant: ANALYZER,
      world: ALDERFOREST,
    },
  ],

  steps: [
    {
      id: 'resolved',
      kind: 'resolve',
      title:
        'Delta M — "the descriptor `extract` found". A resolve binds the canonical id, so a ' +
        'later assertion can name an operand the run produced rather than one the author guessed',
      ref: { id: EXTRACTED, kind: 'ent' },
    },
    {
      id: 'probe',
      kind: 'fetch',
      title:
        'Delta M + P — a fetch binds the asset id it retrieved, under a per-step liveness ' +
        'bound. A hung provider fails the bound instead of hanging the run',
      participant: MEDIASTORE,
      asset: FOOTAGE,
      timeout_ms: 30_000,
    },
    {
      id: 'interleaved-score',
      kind: 'invoke',
      title:
        'Attempt 2, held — `after: […]` expresses the real interleavings. This waits on the ' +
        'fetch, not on the step declared before it',
      participant: MEDIASTORE,
      capability: 'compose',
      after: ['probe'],
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.2, arousal: 0.7 },
        },
      ],
    },
    {
      id: 'interleaved-extract',
      kind: 'invoke',
      title:
        'Attempt 2, held — and so does this one, so the two run CONCURRENTLY off the same ' +
        'dependency. In declared order they would be sequential, and the interleaving the ' +
        'pressure tests exercised would be unencodable',
      participant: ANALYZER,
      capability: 'extract.knowledge',
      after: ['probe'],
      budget_units: 500,
      inputs: [
        { port: { plane: 'media', media_types: ['video/mp4'] }, ref: '${probe.asset}' },
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [ALDERFOREST] },
          value: { source_world: '${probe.source_world}' },
        },
      ],
    },
    {
      id: 'mint',
      kind: 'emit',
      title:
        'Delta M — an emit binds the content-addressed claim id normalization minted. Third ' +
        'binding form, third thing an author cannot know in advance',
      participant: ANALYZER,
      after: ['interleaved-score', 'interleaved-extract'],
      claim: {
        world: ALDERFOREST,
        subject: '${resolved.id}',
        relation: 'commands',
        object: 'worldsim:world:alderforest:ent:army-of-ash',
        confidence: 0.55,
        prov: {
          agent: 'agora:agent:console',
          activity: 'analyzer:src:run-1a2b',
          asserted: '2026-07-18T06:30:00Z',
        },
      },
    },
    {
      id: 'unauthorized-fetch',
      kind: 'fetch',
      title:
        'Delta O — Attempt 2’s first negative path. Without `expect: reject` this refusal ' +
        'reads as a scenario failure and aborts the run, so the KCB security property could ' +
        'not be tested at all',
      participant: MEDIASTORE,
      asset: UNGRANTED,
      expect: 'reject',
      timeout_ms: 30_000,
    },
    {
      id: 'over-ceiling-invoke',
      kind: 'invoke',
      title:
        'Delta O — and the second: the paid tier must be REFUSED over the ceiling. Refusals ' +
        'are exactly the properties a positive-path-only format cannot verify',
      participant: ANALYZER,
      capability: 'extract.premium',
      budget_units: 500,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [ALDERFOREST] },
          value: { tier: 'premium' },
        },
      ],
    },

    // ---- §5 assertions, every operand of which is a value the RUN produced (delta M). ----
    {
      id: 'an-assertion-can-name-a-minted-id',
      kind: 'assert',
      title:
        'Delta M, the whole point — the claim id did not exist when this document was ' +
        'written, and the assertion names it anyway',
      predicate: 'claim_in_world',
      args: ['${mint.claims.0}', ALDERFOREST],
    },
    {
      id: 'an-assertion-can-name-a-resolved-id',
      kind: 'assert',
      title:
        'Delta M — Attempt 1’s exact broken line, now writable: `based_on_exists(???, …)` ' +
        'where `???` is what the extraction produced',
      predicate: 'based_on_exists',
      args: ['${resolved.id}', NAPOLEON],
    },
    {
      id: 'an-assertion-can-name-a-fetched-id',
      kind: 'assert',
      title: 'Delta M — and both operands at once: a fetched asset against a resolved entity',
      predicate: 'asset_attaches_to',
      args: ['${probe.asset}', '${resolved.id}'],
    },
    {
      id: 'the-unauthorized-fetch-was-refused',
      kind: 'assert',
      title: 'Delta O — `refused(step)`, the predicate the delta added alongside `expect`',
      predicate: 'refused',
      args: ['unauthorized-fetch'],
    },
    {
      id: 'the-over-ceiling-invoke-was-refused',
      kind: 'assert',
      title: 'Delta O — the same mechanism on the control plane rather than the media plane',
      predicate: 'refused',
      args: ['over-ceiling-invoke'],
    },
    {
      id: 'the-positive-path-invariants-still-express',
      kind: 'assert',
      title:
        'Attempt 2, held — cross-plane path planning is expressible in the format as it ' +
        'stands, which is what let the media-transform encoding exist at all',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'mood-descriptor' },
        { plane: 'media', mediaType: 'audio/wav' },
      ],
    },
    {
      id: 'cost-still-expresses',
      kind: 'assert',
      title: 'Attempt 2, held — so does the spend ceiling',
      predicate: 'cost_within_ceiling',
      args: ['interleaved-score', CEILING],
    },
    {
      id: 'source-world-still-expresses',
      kind: 'assert',
      title: 'Attempt 2, held — and so does source_world, over a bound asset id',
      predicate: 'source_world_is',
      args: ['${probe.asset}', ALDERFOREST],
    },
    {
      id: 'the-bounded-step-completed',
      kind: 'assert',
      title:
        'Delta P — `completes(step)` presupposes a bound on how long a step may run, and now ' +
        'there is one to presuppose',
      predicate: 'completes',
      args: ['probe'],
    },
    {
      id: 'the-interleaved-steps-both-completed',
      kind: 'assert',
      title: 'Attempt 2, held — the concurrent branch ran, and so did its sibling',
      predicate: 'completes',
      args: ['interleaved-extract'],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title:
        'Delta P — the scenario-level bound is what makes this assertion about liveness ' +
        'rather than about patience',
      predicate: 'always_completes',
    },
  ],
};
