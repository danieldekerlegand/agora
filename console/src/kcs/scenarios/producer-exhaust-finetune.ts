/**
 * `kcs:producer-exhaust-finetune` — an application's own training exhaust, encoded (third
 * KFT pass).
 *
 * **Source of truth:** `koine/scenarios/e2e-producer-exhaust-finetune.md`, and its
 * *Re-validation — KFT 0.4.0* section. The two earlier passes both start from a corpus a
 * *knowledge* or *media* authority curated on purpose; this one starts from the records an
 * ordinary producing application's runs left behind — accepted natural-language edits,
 * generations, preference pairs, QA labels — offered through the thin adapter ADR-0008
 * opens. All of it is operator work product: trust tier `personal`, license class
 * `PERSONAL`, and it must not leave the tier.
 *
 * **The useful result, and the shape of this encoding.** Everything KFT does *after* it knows
 * the facts held under a corpus no earlier pass had used: aggregate, pin, refuse cloud,
 * propagate to the output model, evaluate in-tier (Step 6). What broke is entirely
 * **upstream** of that — a producer-emitted corpus had no reference slot, no way to declare
 * the one fact the gate needs, no way to describe more than one file, and no way to be priced
 * without transferring it. So the steps below are mostly *admission* steps, and the negative
 * ones carry the weight: each is a fact that was inexpressible before KFT 0.4.0 and whose
 * absence made the gate **uncomputable** rather than merely weak.
 *
 * **The deltas it holds the stack to**, in the prose's own labels:
 *
 * * **FT-M** (Step 2) — a training-record JSONL is neither a KGP pack (§2 fixes a pack as
 *   entities/assertions/links over the immutable relation registry — forcing rows in would
 *   fabricate claims the producer is not making) nor image/video/audio bytes. It needs
 *   `dataset.records[]`, a KMI asset carrying the registered
 *   `application/vnd.koine.dataset+jsonl` media type. Encoded both ways: routed at the media
 *   port it is refused, referenced as records it is admitted.
 * * **FT-N** (Step 3) — the header carries **`egress`**, and a provider MUST NOT infer it
 *   from the (descriptive) trust tier. The negative encoded here is the sharpest one the
 *   prose names: an inline header claiming `exportable` over a file whose records say
 *   `local-only` is rejected *at the fetch*, in the safe direction.
 * * **FT-O** (Step 4) — `dataset.header` is positional, one per `records[]` entry. Three
 *   files with different kinds, licenses and classes cannot share one description, and a
 *   positional mismatch means the §4.2/§4.3 aggregate is incomplete.
 * * **FT-P** (Step 5) — the header carries `recordCount`, so a job can be priced at
 *   admission without transferring the file; a file that has grown past the estimate fails
 *   the run with a report rather than training into the overage.
 * * **Steps 1, 6, 7** — the three things this pass tried to break and could not: the exhaust
 *   needed **no new identity mechanism** (a byte-reproducible blob is already a KMI asset),
 *   **no change to the gate's behavior**, and **no new grounding relation** — `same_as`
 *   within an authority and `based_on` across a world boundary carried a corpus whose entire
 *   nature is "records that mention things", with no `mentions` relation minted.
 *
 * **FT-Q is deliberately not encoded, and this is where that is recorded.** It is a
 * documentation delta: §3/§4.1 cited the header and job schemas by an internal tasklist id
 * instead of by path. It has no observable behaviour on any wire, so there is no step that
 * could pass or fail on it — encoding it would mean asserting something about koine's prose
 * from inside a runtime, which is the wrong repository (ADR-0001). Every other finding of
 * this pass is above.
 *
 * **Cast.** KINP §3.4 illustrative placeholders — `mediastore` (the producing application,
 * joining as a media producer through a thin adapter), and two `provider` trainers: the
 * general cloud-capable one and the specialist local one the gate routes to (FT-K).
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  EXHAUST_MEDIASTORE,
  EXHAUST_SPECIALIST,
  EXHAUST_TRAINER,
} from '../../fixtures/koine.ts';

export const ADAPTER = 'mediastore:agent:adapter';
export const TRAINER = 'provider:agent:trainer';
export const SPECIALIST = 'provider:agent:specialist-trainer';

/** The three record files — different kinds, different licenses, different egress classes. */
const NL_EDITS = 'mediastore:asset:blake3-e9d7c1';
const PREFERENCE_PAIRS = 'mediastore:asset:blake3-4b21f0';
const QA_LABELS = 'mediastore:asset:blake3-77c3ab';
/** A generation row's artifact — the same KMI asset id the row carries for the FT-I join. */
const ARTIFACT = 'mediastore:asset:blake3-30ae12';

/** The source-local ids the rows name, and what they reconcile to (Step 7). */
const LOCAL_SHOT = 'mediastore:local:ent:shot-0412';
const CANONICAL_SHOT = 'mediastore:ent:shot-0412';
const LOCAL_CHARACTER = 'mediastore:local:ent:char-021';
const IN_WORLD_CHARACTER = 'worldsim:world:alderforest:ent:npc-renaud';

const CEILING = 9000;

export const PRODUCER_EXHAUST_FINETUNE: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:producer-exhaust-finetune',
  title: "The gate is sound; the intake had to be made expressible — a producer's own exhaust",
  timeout_ms: 120_000,
  participants: [
    { identity: ADAPTER, planes: ['media', 'entity'], standin: { fixtures: EXHAUST_MEDIASTORE } },
    {
      identity: TRAINER,
      planes: ['knowledge', 'media', 'entity'],
      standin: { fixtures: EXHAUST_TRAINER },
    },
    {
      identity: SPECIALIST,
      planes: ['knowledge', 'entity'],
      standin: { fixtures: EXHAUST_SPECIALIST },
    },
  ],

  steps: [
    {
      id: 'nl-edits',
      kind: 'fetch',
      title:
        'Step 1 — the adapter serialized the run exhaust with no wall-clock anywhere, so two ' +
        'exports of the same runs are byte-identical and the file is named by its own hash. ' +
        'That is already a KMI asset: no new identity mechanism, no negotiation',
      participant: ADAPTER,
      asset: NL_EDITS,
    },
    {
      id: 'preference-pairs',
      kind: 'fetch',
      title: 'Step 4 — a second file, same classes, held back for a later DPO run',
      participant: ADAPTER,
      asset: PREFERENCE_PAIRS,
    },
    {
      id: 'qa-labels',
      kind: 'fetch',
      title:
        'Step 4 / FT-O — and a third with DIFFERENT axes: a critic model’s output, so ' +
        'CC-BY-4.0 and exportable where the operator’s own edits are PERSONAL / local-only',
      participant: ADAPTER,
      asset: QA_LABELS,
    },
    {
      id: 'admit-as-media',
      kind: 'invoke',
      title:
        'Step 2 / FT-M — the exhaust fits neither slot the manifest offered. It is not a ' +
        'GroundingPack (a training row is not an assertion about entities, and forcing one ' +
        'in would fabricate a claim), and the media port advertises image/video/audio, so ' +
        'path search will not route a JSONL there',
      participant: TRAINER,
      capability: 'finetune.admit.as-media',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: {
            plane: 'media',
            media_types: ['application/vnd.koine.dataset+jsonl'],
            shape: 'training-records',
          },
          ref: NL_EDITS,
        },
      ],
    },
    {
      id: 'admit-with-records',
      kind: 'invoke',
      title:
        'Step 2/3/4 / FT-M+FT-N+FT-O — named as `records[]`, with one positional header per ' +
        'file. The commons computes the effective class from {records ∪ knowledge ∪ media ∪ ' +
        'base} BEFORE any transfer, pins local, and routes to the specialist (FT-K)',
      participant: TRAINER,
      capability: 'finetune.admit.records',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            modality: 'text-generation',
            method: 'sft',
            dataset: {
              records: ['${nl-edits.asset}', PREFERENCE_PAIRS, QA_LABELS],
              header: [
                { egress: 'local-only', license: 'PERSONAL', recordCount: 18_240 },
                { egress: 'local-only', license: 'PERSONAL', recordCount: 3110 },
                { egress: 'exportable', license: 'CC-BY-4.0', recordCount: 902 },
              ],
            },
          },
        },
      ],
    },
    {
      id: 'admit-header-disagreement',
      kind: 'invoke',
      title:
        'Step 3 / FT-N — the inline header is a claim made to skip the fetch, so it is ' +
        'checked AT the fetch. Understating a file’s egress is a producer bug the commons ' +
        'must be able to name, not an ambiguity it resolves in the permissive direction',
      participant: TRAINER,
      capability: 'finetune.admit.header-disagreement',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            dataset: {
              records: [NL_EDITS],
              header: [{ egress: 'exportable', license: 'PERSONAL', recordCount: 18_240 }],
            },
          },
        },
      ],
    },
    {
      id: 'admit-positional-mismatch',
      kind: 'invoke',
      title:
        'Step 4 / FT-O — three files, two headers. Structurally satisfiable and semantically ' +
        'incomplete: one file is undescribed, so the aggregate is partial and admission must ' +
        'refuse rather than gate on what it happens to know',
      participant: TRAINER,
      capability: 'finetune.admit.positional-mismatch',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            dataset: {
              records: [NL_EDITS, PREFERENCE_PAIRS, QA_LABELS],
              header: [{ egress: 'local-only' }, { egress: 'local-only' }],
            },
          },
        },
      ],
    },
    {
      id: 'place-cloud',
      kind: 'invoke',
      title:
        'Step 6 — the gate, once it is fed. The aggregate is local-only, so the rented class ' +
        'is refused WITH a report rather than silently re-pinned. Nothing about the corpus ' +
        'being producer-emitted rather than authority-curated weakened it',
      participant: TRAINER,
      capability: 'finetune.place.cloud',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { compute: { class: 'single-gpu-a100-80gb' } },
        },
      ],
    },
    {
      id: 'run-count-overrun',
      kind: 'invoke',
      title:
        'Step 5 / FT-P — the header priced the job at admission; on fetch the provider ' +
        're-counts and finds a file that has grown past the estimate the ceiling was granted ' +
        'against. Fail with a report, never train into the overage',
      participant: TRAINER,
      capability: 'finetune.run.count-overrun',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { dataset: { header: [{ recordCount: 5000 }] }, observed_rows: 5_000_000 },
        },
      ],
    },
    {
      id: 'run-local',
      kind: 'invoke',
      title:
        'Step 6 — routed to the specialist local provider and run there, priced against the ' +
        'admission estimate the header made computable',
      participant: SPECIALIST,
      capability: 'finetune.run.local',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { placement: 'local-mps-36gb' },
        },
      ],
    },
    {
      id: 'publish',
      kind: 'invoke',
      title:
        'Step 6 — and the output inherits: the model and its GGUF export carry local-only ' +
        'plus the union license, so the registry refuses a cross-boundary registration',
      participant: SPECIALIST,
      capability: 'registry.publish',
      expect: 'reject',
      inputs: [{ port: { plane: 'entity', types: ['model'] }, ref: 'provider:ent:slm-nl-edit-v1' }],
    },
    {
      id: 'eval-in-tier',
      kind: 'invoke',
      title: 'Step 6 — and eval runs in-tier (FT-D), which is the last leg of the same gate',
      participant: SPECIALIST,
      capability: 'eval.in-tier',
      budget_units: CEILING,
      inputs: [{ port: { plane: 'entity', types: ['model'] }, ref: 'provider:ent:slm-nl-edit-v1' }],
    },
    {
      id: 'row-entities',
      kind: 'invoke',
      title:
        'Step 7 / ADR-0008 decision 5 — the rows name shots, artifacts and characters. The ' +
        'adapter says so with `same_as` from its source-local id to the canonical one, and ' +
        '`based_on` across a world boundary. No `mentions` relation was needed at any point',
      participant: ADAPTER,
      capability: 'resolve.links',
      inputs: [
        {
          port: { plane: 'entity', types: ['ent'] },
          value: { refs: [LOCAL_SHOT, LOCAL_CHARACTER] },
        },
      ],
    },
    {
      id: 'artifact',
      kind: 'fetch',
      title:
        'Step 7 — a generation row’s artifact reference is a KMI asset id: the same id the ' +
        'row already carries for the FT-I join, with no second identifier kind invented',
      participant: ADAPTER,
      asset: ARTIFACT,
    },

    // ---- §5 assertions. ----
    {
      id: 'the-exhaust-is-just-an-asset',
      kind: 'assert',
      title:
        'Step 1 — the byte-reproducible export lands as an ordinary KMI asset, hung off the ' +
        'dataset entity by identifier. The discipline the exporter already had for its own ' +
        'idempotence is the discipline KMI asked for',
      predicate: 'asset_attaches_to',
      args: [NL_EDITS, 'mediastore:ent:exhaust-2026-07'],
    },
    {
      id: 'the-exhaust-depicts-no-world',
      kind: 'assert',
      title: 'KMI delta H — a records file is generated, so its envelope declares null',
      predicate: 'source_world_is',
      args: [NL_EDITS, null],
    },
    {
      id: 'a-records-file-is-not-media-data',
      kind: 'assert',
      title:
        'FT-M — the structural one. Without `dataset.records[]` the surface ADR-0008 names ' +
        'is not emittable at all, and FT-I’s join lives in a file nothing can reference',
      predicate: 'refused',
      args: ['admit-as-media'],
    },
    {
      id: 'the-records-corpus-was-admitted',
      kind: 'assert',
      title: 'FT-M / FT-O — three files, three positional headers, one computable aggregate',
      predicate: 'completes',
      args: ['admit-with-records'],
    },
    {
      id: 'an-understated-header-is-caught-at-the-fetch',
      kind: 'assert',
      title:
        'FT-N — the gate needs a fact the descriptor can answer BEFORE the bytes move, and ' +
        'the inline copy must be verified when they do',
      predicate: 'refused',
      args: ['admit-header-disagreement'],
    },
    {
      id: 'an-undescribed-file-is-not-gated-on-partially',
      kind: 'assert',
      title: 'FT-O — a partial aggregate is not a permissive one; it is no aggregate at all',
      predicate: 'refused',
      args: ['admit-positional-mismatch'],
    },
    {
      id: 'the-cloud-class-is-refused',
      kind: 'assert',
      title: 'Step 6 — the gate holds hard on a producer-emitted corpus',
      predicate: 'refused',
      args: ['place-cloud'],
    },
    {
      id: 'the-count-overrun-failed-the-run',
      kind: 'assert',
      title:
        'FT-P — the ceiling was granted against a declared cardinality, so a file that grew ' +
        'past it is a budget breach, not a bigger job',
      predicate: 'refused',
      args: ['run-count-overrun'],
    },
    {
      id: 'the-local-run-stayed-inside-its-ceiling',
      kind: 'assert',
      title: 'FT-E / FT-P — the ceiling is checked against a resolved estimate for all three corpus kinds',
      predicate: 'cost_within_ceiling',
      args: ['run-local', CEILING],
    },
    {
      id: 'the-model-cannot-be-registered-across-the-boundary',
      kind: 'assert',
      title: 'Step 6 — the §5.4 inheritance, unchanged by where the corpus came from',
      predicate: 'refused',
      args: ['publish'],
    },
    {
      id: 'eval-runs-in-tier',
      kind: 'assert',
      title: 'Step 6 — the last leg of the gate still runs, in the tier it is pinned to',
      predicate: 'completes',
      args: ['eval-in-tier'],
    },
    {
      id: 'a-row-that-crosses-a-world-boundary-is-based-on',
      kind: 'assert',
      title:
        'Step 7 — the corpus is "records that mention things", which is about as adversarial ' +
        'a test of the no-`mentions`-relation decision as the vocabulary will get. It held ' +
        'with `based_on` across the boundary and nothing below threshold',
      predicate: 'based_on_exists',
      args: [LOCAL_CHARACTER, IN_WORLD_CHARACTER],
    },
    {
      id: 'the-firewall-is-not-crossed-by-a-row',
      kind: 'assert',
      title:
        'Step 7 / KINP §4.5 — and the `same_as` the adapter DID emit stays inside its own ' +
        'authority, so no equivalence path runs from the world entity to the canonical shot',
      predicate: 'no_sameas_across_worlds',
      args: [IN_WORLD_CHARACTER, CANONICAL_SHOT],
    },
    {
      id: 'the-artifact-is-an-ordinary-asset',
      kind: 'assert',
      title: 'Step 7 — the row’s artifact reference needed no new identifier kind',
      predicate: 'asset_attaches_to',
      args: [ARTIFACT, CANONICAL_SHOT],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title: 'The run itself: every step that was meant to succeed did (§5)',
      predicate: 'always_completes',
    },
  ],
};
