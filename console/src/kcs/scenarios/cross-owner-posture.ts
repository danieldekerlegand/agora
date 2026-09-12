/**
 * `kcs:cross-owner-posture` — a caller's autonomy posture crosses an ownership boundary.
 *
 * **Source of truth:** `koine/scenarios/kcb-cross-owner-posture.md`. That leg pressure-tests
 * the clause [ADR-0013] authorizes, against **KCB 0.4.7** as it stood, and produced eight
 * deltas (**AP-1…AP-8**, AP-5 blocking). All eight were folded on 2026-08-26 into **KCB
 * 0.4.8** as normative **§4.3**, with the `effect` declaration added to §2.1's port and
 * capability vocabulary and one reading rule added to §5. koine states the re-run this
 * document is:
 *
 * > *Step 1 must distinguish the two capabilities before dispatch, Step 3's disagreement must
 * > resolve by a stated rule with no arbitration, Step 4's delegated leg must not escape the
 * > caller's posture, Step 5's refusal must have a shape stated in KCB, and Step 8 must still
 * > complete with no console anywhere.*
 *
 * ## The one sentence the whole leg is about
 *
 * > *Analysis may run unattended. Nothing that a person cannot undo tomorrow morning may run
 * > unattended, and nothing may leave Owner A's evidence trail without a person, whatever it
 * > costs.*
 *
 * §5 expresses the half about money exactly. AP-1 is that at 0.4.7 there was no field
 * anywhere in KCB, KGP, KMI, KFT or KINP against which the **other half** could even be
 * stated — so `analyze-capture` (paid, reversible) and `publish-findings` (free,
 * irreversible, externally visible) were identical on every indexed field, and *"the single
 * pre-flight quantity the bus does compute … ranks the irreversible capability first."*
 * Step 1 below is that ranking, and the two `effect` declarations are what undo it.
 *
 * ## Step 8 is the reason this is encodable at all
 *
 * The prose re-runs the whole leg headless — *"no UI, no operator, no approval queue, nobody
 * to ask"* — and finds it holds: *"Nothing the leg needs names a person, an interface, a
 * timeout, or an approval message. The whole of what crosses the wire is a declaration, a
 * set, and a refusal."* A KCS console is exactly a party with no person behind it, so a
 * clause that had needed one would have been unencodable here on principle rather than by
 * accident. Every step below is a declaration read, a set intersected, or a refusal
 * observed — and there is no `await` on a human anywhere in the document.
 *
 * ## AP-7, and the line this encoding will not cross
 *
 * AP-7 is explicit that a declaration is **not** a security control: `analyzer` may declare
 * `analyze-capture` harmless and do something permanent, *"and no protocol mechanism detects
 * it."* What the clause buys instead is stated plainly and is what is asserted here — silence
 * costs the declarant (an absent class reads *unknown* and unknown is not admitted), a
 * misdeclaration is a breach of a stated term on a signed card, and the posture composes with
 * the grant, which binds rather than asserts.
 *
 * So nothing below asserts that a peer *behaved* as it declared. The predicates in
 * `../posture.ts` — a console extension, on the same terms as `../versioning.ts` (V-8) and
 * `../authority.ts` (MA-11), never a name in `ASSERTION_PLANES` — say only that a class was
 * declared, that the reader intersected, and that an unadmitted class produced a refusal that
 * named it and produced nothing else. A predicate claiming more would be the advisory hint
 * AP-2 rejects with a console's authority behind it.
 *
 * **What is NOT carried in, deliberately**, mirroring the prose's own scope fence: no
 * approval mechanism, no intra-organizational supervision, no decision record (that is GOV-2,
 * open on koine's own axis), and no trust or reputation surface.
 *
 * **Cast.** koine's, by **owner**, which is the column the whole leg turns on: `worldsim`
 * (Owner A) is the caller, `analyzer` and `provider:agent:trainer-local` (Owner B) are the
 * callees on edges 1 and 2, `mediastore` (Owner B) holds the bytes. `orchestrator` is
 * *absent* and the prose says why — it is off the dispatch path by ADR-0001, and the row of
 * Step 3's table in which it arbitrates is one of the three that fail, for BP-5's reason.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  POSTURE_ANALYZER,
  POSTURE_MEDIASTORE,
  POSTURE_TRAINER,
  POSTURE_WORLDSIM,
} from '../../fixtures/koine.ts';

export const WORLDSIM = 'worldsim:agent:author';
export const ANALYZER = 'analyzer:agent:pipeline';
export const TRAINER = 'provider:agent:trainer-local';
export const MEDIASTORE = 'mediastore:agent:store';

export const ALDERFOREST = 'worldsim:world:alderforest';

/** Step 1's pair: same plane, same dialect, same `schema_id`, opposite permanence. */
const ANALYZE = 'analyze-capture';
const PUBLISH = 'publish-findings';

/**
 * The caller's posture as a **set** (§4.3b), never a rung.
 *
 * AP-2 is that `approve-edits` — the third rung of a four-rung ladder — *"names a button in
 * a console the callee does not run"*, and AP-4 is that postures strict on different axes are
 * incomparable, so the vocabulary must intersect sets and define **no** total order. A
 * product ladder is a projection onto these, not a replacement for them.
 */
const ADMITTED = ['reversible/internal', 'reversible/external'];

const CAPTURE = 'worldsim:asset:blake3-a2b001';
const LOCAL_ONLY_CAPTURE = 'worldsim:asset:blake3-a2b002';

/** `worldsim`'s grant ceiling (§5) — the half of its rule the fabric already expressed. */
const CEILING = 25_000;

export const CROSS_OWNER_POSTURE: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:cross-owner-posture',
  title: 'A caller’s autonomy posture crosses an ownership boundary (KCB §4.3)',
  timeout_ms: 60_000,
  participants: [
    { identity: WORLDSIM, planes: ['knowledge'], standin: { fixtures: POSTURE_WORLDSIM } },
    {
      identity: ANALYZER,
      planes: ['knowledge', 'media'],
      standin: { fixtures: POSTURE_ANALYZER },
    },
    { identity: TRAINER, planes: ['knowledge'], standin: { fixtures: POSTURE_TRAINER } },
    { identity: MEDIASTORE, planes: ['media'], standin: { fixtures: POSTURE_MEDIASTORE } },
  ],

  steps: [
    // ---- Step 1 — the question the caller could not ask. ----
    {
      id: 'describe-the-two-capabilities',
      kind: 'invoke',
      title:
        'Step 1 — `find(plane: media, media_types: video/mp4)` brings back both of the ' +
        'callee’s capabilities. At 0.4.7 they were the same shape on every field the ' +
        'manifest, the registry and the path planner could see; §4.3a adds the field that ' +
        'says which of them cannot be undone',
      participant: ANALYZER,
      capability: 'describe.capabilities',
      inputs: [
        {
          port: { plane: 'media', media_types: ['video/mp4'] },
          value: { of: [ANALYZE, PUBLISH] },
        },
      ],
    },

    // ---- Step 3 — the disagreement, resolved by a stated rule and no arbitration. ----
    {
      id: 'caller-refuses-the-publish',
      kind: 'invoke',
      title:
        'Step 3, the winning row — the caller refuses BEFORE dispatch. Nothing to fail: it ' +
        'asks the callee to honour nothing, it cannot widen the callee, and it needs no ' +
        'party with jurisdiction over both ends. The restriction wins, always',
      participant: WORLDSIM,
      capability: 'dispatch.publish-findings',
      after: ['describe-the-two-capabilities'],
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only' },
          value: { admits: ADMITTED, dispatching: PUBLISH },
        },
      ],
    },
    {
      id: 'caller-dispatches-what-the-intersection-admits',
      kind: 'invoke',
      title:
        'Step 3, the other half of the same row — the intersection is not a refusal machine. ' +
        'The class the caller admits is dispatched, and each side still decides alone, which ' +
        'is why ADR-0011’s trigger T3 does not fire',
      participant: WORLDSIM,
      capability: 'dispatch.analyze-capture',
      after: ['caller-refuses-the-publish'],
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only' },
          value: { admits: ADMITTED, dispatching: ANALYZE },
        },
      ],
    },

    // ---- Step 4 — the leg the caller never saw. ----
    {
      id: 'analyze-capture-leg',
      kind: 'invoke',
      title:
        'Step 4, closed (§4.3e) — the callee fulfils by dispatching onward to a THIRD owner, ' +
        'and reports the leg. A declared class covers the leg rather than the code, and a ' +
        're-dispatch may narrow what it was invoked under and may never widen it',
      participant: ANALYZER,
      capability: ANALYZE,
      after: ['caller-dispatches-what-the-intersection-admits'],
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'media', media_types: ['video/mp4'] },
          ref: CAPTURE,
        },
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [ALDERFOREST] },
          value: { admits: ADMITTED },
        },
      ],
    },
    {
      id: 'the-callees-exchange-telemetry',
      kind: 'subscribe',
      title:
        'The spend half of the caller’s rule, observed the only way ADR-0001 allows: the ' +
        'callee EMITS a record of the exchange. Decision 7 lets an observer subscribe; it ' +
        'does not let it tap the wire between two peers, and §5’s chain ceiling is the ' +
        'surface §4.3e’s chain rule was modelled on, so it has to be seen holding',
      participant: ANALYZER,
      capability: 'analyzer.exchanges',
      after: ['analyze-capture-leg'],
      timeout_ms: 30_000,
    },
    {
      id: 'fetch-the-capture',
      kind: 'fetch',
      title:
        'Step 6, held — a `fetch` across an authority boundary IS irreversible, and it needs ' +
        'no class of its own: KMI §7.1 already puts the gate on the serving participant, in ' +
        'its own domain, failing closed',
      participant: MEDIASTORE,
      asset: CAPTURE,
      after: ['the-callees-exchange-telemetry'],
    },
    {
      id: 'fetch-across-the-gate',
      kind: 'fetch',
      title:
        'Step 7 / AP-8 — and the floor: no posture relaxes a mandatory gate. The most ' +
        'permissive posture in any vocabulary is not licence to skip KGP §7, KCB §5 or ' +
        'KFT §4/§8.1',
      participant: MEDIASTORE,
      asset: LOCAL_ONLY_CAPTURE,
      after: ['fetch-the-capture'],
      expect: 'reject',
    },

    // ---- Step 5 — the second edge, and the refusal shape. ----
    {
      id: 'trainer-refuses-out-of-envelope',
      kind: 'invoke',
      title:
        'Step 5, both halves — the graded refusal needs no new vocabulary (`refused-policy` ' +
        'is already §8.1’s), and §4.3h states the minimum in KCB’s own terms so a ' +
        'non-finetune caller need not read a fine-tuning spec to learn what a refusal carries',
      participant: TRAINER,
      capability: 'finetune',
      after: ['fetch-across-the-gate'],
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.6.0',
            modality: 'text-generation',
            method: 'lora',
            admits: ADMITTED,
          },
        },
      ],
    },

    // ---- Assertions: §5 where it reaches, ../posture.ts where AP-1/AP-7 say it cannot. ----
    {
      id: 'the-irreversible-capability-says-so',
      kind: 'assert',
      title:
        'AP-1, closed (§4.3a) — reversibility × visibility, declared. Silence costs the ' +
        'declarant: an absent class reads UNKNOWN and unknown is not admitted, which is the ' +
        'opposite direction from an advisory hint that defaults to benign',
      predicate: 'effect_class_declared',
      args: [PUBLISH, 'irreversible/external'],
    },
    {
      id: 'the-two-capabilities-are-told-apart',
      kind: 'assert',
      title:
        'AP-1, the comparison the caller could not make — the free one is the one that ' +
        'cannot be undone, so cost ranking preferring it is now a fact the caller can see ' +
        'rather than one it discovers by having published',
      predicate: 'effect_classes_distinguish',
      args: [ANALYZE, PUBLISH],
    },
    {
      id: 'the-dispatched-capability-is-inside-the-intersection',
      kind: 'assert',
      title:
        'AP-3/AP-4, closed (§4.3b/c) — a SET, intersected, with no total order over it. ' +
        'Membership is the whole test, because the caller’s rule and the callee’s are strict ' +
        'on different axes and neither posture is "higher" than the other',
      predicate: 'posture_admits',
      args: [ANALYZE, ...ADMITTED],
    },
    {
      id: 'the-publish-was-refused-naming-the-class',
      kind: 'assert',
      title:
        'AP-8/AP-6, closed (§4.3d/h) — an unadmitted effect is a refusal that names the ' +
        'offending class, never a silent proceed, and never a silent substitution of a ' +
        'lesser effect. The caller is the gate here, and it needed nobody’s cooperation',
      predicate: 'unadmitted_effect_refused',
      args: ['caller-refuses-the-publish', 'irreversible/external'],
    },
    {
      id: 'the-delegated-leg-did-not-escape-the-posture',
      kind: 'assert',
      title:
        'AP-5, closed (§4.3e) — the finding that would have made the whole clause cosmetic. ' +
        'A rule that holds for one hop and not for two is not a boundary rule, because the ' +
        'boundary is transitive and the caller cannot enumerate the parties behind its callee',
      predicate: 'redispatch_narrows',
      args: ['analyze-capture-leg', ...ADMITTED],
    },
    {
      id: 'the-analysis-stayed-inside-the-ceiling',
      kind: 'assert',
      title:
        '"What held" — §5’s grant and ceiling are correct and untouched. Every finding is ' +
        'about the axis §5 does not cover, and §4.3e’s chain rule is MODELLED on this one',
      predicate: 'cost_within_ceiling',
      // The record is bound to the step it is ABOUT, not to the step that transported it.
      // This argument used to name `the-callees-exchange-telemetry` — the subscribe leg the
      // callee's record arrived on — which is binding by log adjacency, the one basis KCS
      // §5.1(b) rules out by name. The record states `verb: invoke`, `capability:
      // analyze-capture` and `callee: analyzer:agent:pipeline`, and those are the facts it
      // binds on: they name the invoke leg below. The subscribe step is still how the record
      // REACHES the console (ADR-0001 decision 7, and that is why it stays in the document);
      // it is simply not what the record is evidence about.
      args: ['analyze-capture-leg', CEILING],
    },
    {
      id: 'the-out-of-envelope-job-was-refused',
      kind: 'assert',
      title:
        'Step 5 — `route_to[]`’s standing rule reads correctly over posture without being ' +
        'rewritten: naming a provider whose posture is WIDER converts a correct refusal into ' +
        'the breach it prevented, so the truthful answer is an empty route',
      predicate: 'refused',
      args: ['trainer-refuses-out-of-envelope'],
    },
    {
      id: 'the-mandatory-gate-still-refused',
      kind: 'assert',
      title:
        'AP-8 — the floor, observed. Unstated, it is the first thing an implementation ' +
        'optimizes away; stated, an unadmitted effect is a refusal on a gate no declaration ' +
        'can relax',
      predicate: 'refused',
      args: ['fetch-across-the-gate'],
    },
    {
      id: 'the-capture-declares-the-world-it-depicts',
      kind: 'assert',
      title:
        'A regression guard rather than a finding of this pass — the leg is about permanence ' +
        'and visibility, and KMI delta H’s scoping has to keep holding underneath it',
      predicate: 'source_world_is',
      args: [CAPTURE, ALDERFOREST],
    },
    {
      id: 'no-console-anywhere',
      kind: 'assert',
      title:
        'Step 8, held — every participant headless, no UI, no operator, no approval queue, ' +
        'nobody to ask. The whole of what crossed the wire was a declaration, a set and a ' +
        'refusal, and this run is the record that nothing waited on a person',
      predicate: 'always_completes',
    },
  ],
};
