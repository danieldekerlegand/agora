/**
 * `kcs:live-schema-mutation` — KCB §7's break-test, encoded.
 *
 * **Source of truth:** `koine/scenarios/e2e-live-schema-mutation.md`. A media producer
 * publishes `compose` — knowledge in (a mood descriptor), media out (a score), the
 * cross-plane leg `e2e-media-transform.md` delta F opened. A knowledge producer has been
 * bound to it for months. Over one release cycle the provider then does everything a real
 * provider does — widens an input, re-prices, edits a schema and forgets the bump, ships a
 * breaking successor, deprecates the predecessor, removes it — while the subscriber never
 * once stops running. The single property under test is ADR-0009's central invariant:
 *
 * > **A subscriber never learns of a break by failing.**
 *
 * **This is the scenario that needed new predicates, and it is why `../versioning.ts`
 * exists.** The prose ends with finding **V-8**: of the ten assertions the pass needs, four
 * have *no* KCS §5 predicate and three borrow a neighbour's meaning, because §5's
 * control-plane group predates KCB §7 entirely. V-8 files that as evidence for KCS §7 open
 * question 1 (*fixed core + an escape hatch*), not as a demand on a ratified spec. The five
 * `capability_*` / `silent_mutation_detected` / `successor_offered_beside` /
 * `deprecation_visible` predicates below are that escape hatch, declared as **console
 * extensions** and reported as such — never as §5 vocabulary.
 *
 * **What is asserted here, row by row of the prose's own assertion table:**
 *
 * | # | Assertion | Encoded as |
 * |---|---|---|
 * | 1 | The v1 binding still resolves after a minor widening | `capability_path_exists` |
 * | 2 | An unknown output field does not reject the frame | `dangling_ref_tolerated` — the prose's own "nearest available; not the same predicate" |
 * | 3 | A raise beyond the ceiling is refused, not billed | `cost_within_ceiling` + `refused` |
 * | 4 | The digest moves on a shape edit and not on a re-price | `capability_digest_moved` + `capability_digest_stable` (extensions) |
 * | 5 | A digest change at an unchanged version is caught | `silent_mutation_detected` (extension) |
 * | 6 | The successor is discoverable beside the predecessor | `successor_offered_beside` (extension) |
 * | 7 | The v1 grant does not reach v2 | `refused` with `expect: reject` — the prose declares exactly this |
 * | 8 | The deprecated entry is returned, marked, ranked below | `deprecation_visible` (extension) |
 * | 9 | The live stream survives to the declared removal | `completes` — inverted, as the prose says: it asserts liveness, not notice |
 * | 10 | The archival pin still resolves past removal | `resolves_to` |
 *
 * **What is deliberately NOT asserted, and why.** The pass did not come out clean: deltas
 * **V-1…V-8** are open against KCB, four of them blocking, and none is folded yet. Two of
 * them cannot honestly become assertions in a runtime:
 *
 * * **V-2** (Step 5, high/structural) — the `schema_id` is *blind on knowledge ports*.
 *   §2.1's shape key holds a free-form **name**, not a structure, and koine has no shape
 *   registry, so redefining the payload behind an unchanged name yields a byte-identical
 *   digest. Step 5 is encoded here — the re-serialization probe shows the digest genuinely
 *   unchanged — but no assertion claims the mutation was *caught*, because on today's
 *   contract it is not. Asserting either fold (register the shape, or add a
 *   `payload_schema_id`) would be agora asserting a contract koine has not ratified.
 * * **V-7** (Step 10, the headline) — every §7 signal is pull-side while the bus's most
 *   durable binding never pulls. What this document *can* show is the exposure: the
 *   subscriber's cached binding is compared against the provider's current card and is two
 *   minors stale, having had no obligation to re-`describe`. That the removal itself would
 *   be learned by a dead stream is a property of *absence*, which no observation log can
 *   carry.
 *
 * Recording that here rather than silently omitting it is the point: a reader of this
 * document should be able to see exactly which of the pass's findings the encoding covers.
 *
 * **Cast.** KINP §3.4 illustrative placeholders — `mediastore` (the provider),
 * `analyzer` (the live subscriber), `orchestrator` (the control-plane host that issues the
 * grant), `provider` (the capability provider holding an archival pin, Step 11).
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  MUTATION_ANALYZER,
  MUTATION_MEDIASTORE,
  MUTATION_ORCHESTRATOR,
  MUTATION_TRAINER,
} from '../../fixtures/koine.ts';

export const MEDIASTORE = 'mediastore:agent:composer';
export const ANALYZER = 'analyzer:agent:pipeline';
export const ORCHESTRATOR = 'orchestrator:agent:host';
export const TRAINER = 'provider:agent:trainer';

/** The capability the whole pass is about (KCB §7.1: the name never carries a version). */
const COMPOSE = 'compose';
/** A score reference that arrived on the stream before its bytes propagated. */
const UNPROPAGATED_SCORE = 'mediastore:asset:blake3-6e21c7';
/** The model whose KFT job record pins `compose 1.2.0` — three majors dead by Step 11. */
const PINNED_MODEL = 'provider:ent:score-critic-v1';

/** The ceiling the `invoke:compose` grant was issued with, while `compose` was major 1. */
const CEILING = 2000;

export const LIVE_SCHEMA_MUTATION: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:live-schema-mutation',
  title: 'A capability mutates under a live subscriber, and every break is visible in time',
  timeout_ms: 120_000,
  participants: [
    { identity: MEDIASTORE, planes: ['knowledge', 'media'], standin: { fixtures: MUTATION_MEDIASTORE } },
    { identity: ANALYZER, planes: ['knowledge'], standin: { fixtures: MUTATION_ANALYZER } },
    { identity: ORCHESTRATOR, planes: ['entity'], standin: { fixtures: MUTATION_ORCHESTRATOR } },
    { identity: TRAINER, planes: ['entity'], standin: { fixtures: MUTATION_TRAINER } },
  ],

  setup: [
    {
      id: 'grant',
      kind: 'invoke',
      title:
        'Step 1 — the three bindings §7.2 calls a "live subscriber": a discovery binding, an ' +
        'open subscribe, and a grant issued while compose was major 1. Two of the three have ' +
        'no refresh trigger at all, which is where V-7 comes from',
      participant: ORCHESTRATOR,
      capability: 'grant.describe',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, value: { grant: 'invoke:compose' } }],
    },
    {
      id: 'cached-binding',
      kind: 'invoke',
      title:
        'Step 1 — what the subscriber actually holds: the port shapes and both schema_ids it ' +
        'cached at 1.2.0, months ago, and has had no obligation to refresh since',
      participant: ANALYZER,
      capability: 'binding.cached',
      inputs: [
        { port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { capability: COMPOSE } },
      ],
    },
  ],

  steps: [
    {
      id: 'describe-after-widening',
      kind: 'invoke',
      title:
        'Step 2 — a compatible widening on the minor tier: the input accepts a second ' +
        'dialect, an optional field appears, an output media type and field are added. ' +
        'All three are shape, so both digests move and the version goes 1.2.0 → 1.3.0',
      participant: MEDIASTORE,
      capability: 'describe.compose.1-3-0',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'live-stream',
      kind: 'subscribe',
      title:
        'Step 2 — the open subscription, still running. A frame arrives carrying `stems[]`, ' +
        'a field this consumer has never heard of; ignore-unknown-fields is what makes the ' +
        'minor tier survivable rather than merely asserted',
      participant: MEDIASTORE,
      capability: COMPOSE,
    },
    {
      id: 'fetch-the-streamed-score',
      kind: 'fetch',
      title:
        'Step 2 — and the added output media type is safe only because the media plane ' +
        'passes REFERENCES: the frame is structurally identical and the surprise is deferred ' +
        'to the fetch, which here has not propagated yet',
      participant: MEDIASTORE,
      asset: UNPROPAGATED_SCORE,
      expect: 'reject',
    },
    {
      id: 'compose-under-the-ceiling',
      kind: 'invoke',
      title:
        'Step 3 — the invocation the subscriber has been making all along, gated against the ' +
        'price it holds and inside the ceiling its grant carries',
      participant: MEDIASTORE,
      capability: COMPOSE,
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.2, arousal: 0.7 },
        },
      ],
    },
    {
      id: 'describe-after-repricing',
      kind: 'invoke',
      title:
        'Step 3 — the provider raises est_units 1200 → 4000. `cost` is OUTSIDE the digest ' +
        '(§7.1), so this is a minor bump and the digests do not move — which is the ' +
        'exclusion being right in the falsifiable direction',
      participant: MEDIASTORE,
      capability: 'describe.compose.1-4-0',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'compose-after-the-raise',
      kind: 'invoke',
      title:
        'Step 3 / V-1 — the caller budgets against 1200, the provider evaluates the ' +
        'then-published 4000, and the invoke carries neither. The refusal is fail-closed and ' +
        'therefore CORRECT — no silent bill — but the caller learns the price moved by being ' +
        'refused, which is V-1 in one step',
      participant: MEDIASTORE,
      capability: 'compose.after-the-raise',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.4, arousal: 0.5 },
        },
      ],
    },
    {
      id: 'describe-after-unbumped-edit',
      kind: 'invoke',
      title:
        'Step 4 — the provider drops `audio/midi` from the output and does NOT bump. That is ' +
        'a narrowing, a major, published as a silent patch: failure mode 2, the one the ' +
        'digest exists for',
      participant: MEDIASTORE,
      capability: 'describe.compose.unbumped',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'describe-reserialized',
      kind: 'invoke',
      title:
        'Step 4 — the serialization probe: the same card re-serialized with different key ' +
        'order, and `world_pattern` emitted absent on one port and empty on another. §7.1 ' +
        'step 2 drops absent-or-empty and step 3 sorts by code point, so no false alarm. ' +
        '(Step 5 rides on this too — see the module note on V-2)',
      participant: MEDIASTORE,
      capability: 'describe.compose.reserialized',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'describe-the-successor',
      kind: 'invoke',
      title:
        'Step 7/9 — the break shipped properly: `2.0.0` published as an ADDITIONAL entry ' +
        'under the same name, `1.4.0` still served, marked deprecated, carrying the version ' +
        'it is removed at and the version the deprecation was declared at',
      participant: MEDIASTORE,
      capability: 'describe.compose.successor',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'invoke-at-major-2',
      kind: 'invoke',
      title:
        'Step 8 / V-5 — a v1-issued grant reaching a v2 capability. §5 is unambiguous: it ' +
        'authorizes every 1.x and does NOT authorize major 2. Fail closed, before the work, ' +
        'not after the bill',
      participant: MEDIASTORE,
      capability: 'compose.at-major-2',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: 0.1, arousal: 0.9, style_ref: 'worldsim:world:alderforest:ent:theme' },
        },
      ],
    },
    {
      id: 'archival-pin',
      kind: 'resolve',
      title:
        'Step 11 — a model trained through `compose 1.2.0`, three majors dead. §7.3f ends the ' +
        'obligation to emit or accept, never the ability to READ',
      ref: { id: PINNED_MODEL, kind: 'ent' },
    },
    {
      id: 'describe-the-pin',
      kind: 'invoke',
      title:
        'Step 11 — the pin still names the capability and both port digests that produced ' +
        'the model, so it still audits and still reproduces against the contract it names',
      participant: TRAINER,
      capability: 'pin.describe',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, ref: PINNED_MODEL }],
    },
    {
      id: 'retrain-from-the-pin',
      kind: 'invoke',
      title:
        'Step 11 — and the pin is a RECORD, not a credential: asking it to authorize a ' +
        're-run is correctly refused, so §7.4 and §5 do not leak into each other',
      participant: TRAINER,
      capability: 'pin.retrain',
      expect: 'reject',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, ref: PINNED_MODEL }],
    },

    // ---- Assertions. Rows 1-3, 7, 9-10 are KCS §5; rows 4-6 and 8 are console extensions. ----
    {
      id: 'the-binding-still-resolves-after-the-widening',
      kind: 'assert',
      title:
        'Row 1 / Step 2 — the cached discovery binding stays valid across a three-way ' +
        'widening. Widening an INPUT can only enlarge what the provider accepts, never ' +
        'change what an existing caller sends',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'mood-descriptor' },
        { plane: 'media', mediaType: 'audio/wav' },
      ],
    },
    {
      id: 'the-unknown-field-did-not-reject-the-frame',
      kind: 'assert',
      title:
        'Row 2 / Step 2 — the nearest available predicate, and the prose says so: the frame ' +
        'carrying an unheard-of field was decoded, and the reference whose bytes had not ' +
        'propagated was tolerated rather than fatal',
      predicate: 'dangling_ref_tolerated',
      args: [UNPROPAGATED_SCORE],
    },
    {
      id: 'the-invocation-stayed-inside-the-ceiling',
      kind: 'assert',
      title: 'Row 3 / Step 3 — the price the caller gated against was inside its grant',
      predicate: 'cost_within_ceiling',
      args: ['compose-under-the-ceiling', CEILING],
    },
    {
      id: 'the-raise-was-refused-not-billed',
      kind: 'assert',
      title:
        'Row 3 / V-1 — fail-closed is the correct half of a finding that is otherwise about ' +
        'notice: the caller is not billed for a price it never saw',
      predicate: 'refused',
      args: ['compose-after-the-raise'],
    },
    {
      id: 'the-reprice-did-not-move-the-digest',
      kind: 'assert',
      title:
        'Row 4 / Step 3 — `cost` is outside the digest, and it has to be: inside it, every ' +
        're-price would present as a schema mutation and subscribers would learn to ignore ' +
        'digest changes — the failure mode ADR-0009 rejects content-addressing-alone for',
      predicate: 'capability_digest_stable',
      args: [COMPOSE, 'describe-after-widening', 'describe-after-repricing'],
    },
    {
      id: 'the-shape-edit-did-move-the-digest',
      kind: 'assert',
      title:
        'Row 4 / Step 4 — dropping a media type changes the sorted, de-duplicated array, ' +
        'which changes the serialized bytes, which changes the hash. Computed by the ' +
        'consumer from a card it fetched itself: no provider cooperation, no trust',
      predicate: 'capability_digest_moved',
      args: [COMPOSE, 'describe-after-repricing', 'describe-after-unbumped-edit'],
    },
    {
      id: 'the-silent-mutation-was-caught',
      kind: 'assert',
      title:
        'Row 5 / Step 4 — THE property §7.1 exists for: digests that moved at an UNCHANGED ' +
        'version. §7.2 then says the consumer treats the capability as unusable and does not ' +
        'guess which side is right',
      predicate: 'silent_mutation_detected',
      args: [COMPOSE, 'describe-after-repricing', 'describe-after-unbumped-edit'],
    },
    {
      id: 'reserialization-raised-no-false-alarm',
      kind: 'assert',
      title:
        'Row 4 / Step 4 — the canonicalization absorbed key-reordering and the ' +
        'absent-vs-empty pair. Without §7.1 step 2 that pair alone would have fired a ' +
        'spurious mutation, and a check that cries wolf is a check nobody runs',
      predicate: 'capability_digest_stable',
      args: [COMPOSE, 'describe-after-unbumped-edit', 'describe-reserialized'],
    },
    {
      id: 'the-subscribers-cached-binding-is-stale',
      kind: 'assert',
      title:
        'V-7, made observable — the subscriber’s months-old cached digests differ from the ' +
        'card the provider serves now. It kept working, so it had no reason to re-discover: ' +
        '"stale but safe" and "stale and broken" are indistinguishable from inside',
      predicate: 'capability_digest_moved',
      args: [COMPOSE, 'cached-binding', 'describe-after-widening'],
    },
    {
      id: 'the-successor-is-offered-beside-the-predecessor',
      kind: 'assert',
      title:
        'Row 6 / Step 7 — under the SAME name, so a consumer searching for `compose` sees ' +
        'it. Had the provider shipped `compose-v2`, the successor would have been invisible ' +
        'to exactly the party that needed it: §7.1’s ban on version-in-the-name is ' +
        'load-bearing, not stylistic',
      predicate: 'successor_offered_beside',
      args: [COMPOSE, '1.4.0', '2.0.0'],
    },
    {
      id: 'the-v1-grant-does-not-reach-v2',
      kind: 'assert',
      title:
        'Row 7 / Step 8 — the whole scenario in one line if it fails: a provider defaulting ' +
        'to highest-published lets a v1-granted caller silently reach 2.0.0, and §5’s ' +
        'fail-closed rule is inverted into fail-open',
      predicate: 'refused',
      args: ['invoke-at-major-2'],
    },
    {
      id: 'the-deprecation-was-visible-before-the-removal',
      kind: 'assert',
      title:
        'Row 8 / Step 9 — the retiring entry is still RETURNED, marked, carrying its removal ' +
        'version, and ranked below its successor. An entry that simply vanished is Step 10’s ' +
        'failure a window early',
      predicate: 'deprecation_visible',
      args: [COMPOSE, '1.4.0'],
    },
    {
      id: 'the-live-stream-survived',
      kind: 'assert',
      title:
        'Row 9 / Step 10 — inverted, as the prose says: this asserts liveness, not notice. ' +
        'The stream ran through every move above; that a REMOVAL would be observed as a dead ' +
        'stream is a property of absence no observation log can carry (V-7)',
      predicate: 'completes',
      args: ['live-stream'],
    },
    {
      id: 'the-archival-pin-still-resolves',
      kind: 'assert',
      title:
        'Row 10 / Step 11 — §7.4’s split vindicated by the contrast with Step 10: the live ' +
        'binding needed protection from change and got none; the pin needed only to stay ' +
        'resolvable, and did',
      predicate: 'resolves_to',
      args: [PINNED_MODEL, PINNED_MODEL],
    },
    {
      id: 'the-pin-is-not-a-credential',
      kind: 'assert',
      title: 'Step 11 — a record and a credential must not leak into each other',
      predicate: 'refused',
      args: ['retrain-from-the-pin'],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title: 'The run itself: every step that was meant to succeed did (§5)',
      predicate: 'always_completes',
    },
  ],
};
