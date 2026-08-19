/**
 * `kcs:finetune-multimodal` — the second KFT pressure pass, encoded.
 *
 * **Source of truth:** `koine/scenarios/e2e-finetune-multimodal.md`. Where the first pass
 * (`./finetune.ts`) is two *text* jobs, this one is fully multimodal — an
 * `image-text-to-text` VLM on paired screenshot/caption samples, and a `text-to-video` LoRA
 * on world gameplay clips — and it is the pass that first has **two** `finetune` providers
 * in the same fabric. Both facts exist to reach seams the text-only pass could not.
 *
 * **The bet that pays off, and why it is asserted rather than assumed.** The multimodal
 * result the pass is worth keeping is that `image-text-to-text` and `text-to-video`
 * finetunes compose on the ratified planes with **no new plane**: training data is just KMI
 * assets, and a finetuned model is just a KCB capability. Both halves are encoded — the LoRA
 * is fetched as an ordinary asset (Step 5), and the finetuned VLM's advertised
 * media→knowledge capability is path-searchable (Step 6).
 *
 * **The deltas it holds the stack to**, in the prose's own labels:
 *
 * * **FT-I** (Step 2) — the structural, blocking one. Every multimodal modality trains on
 *   *pairs*, and `dataset.knowledge[]` / `dataset.media[]` are two independent bags: the
 *   per-sample join has to ride the **training records**, with the arrays named as the
 *   referenced corpora. Encoded as both halves — a job whose pairing is in the records is
 *   admitted, a job that expresses it as two bags is refused.
 * * **FT-J** (Step 3) — an egress pin can be **unsatisfiable**. The gate correctly refuses
 *   cloud, then pins to a tier that cannot run the job. The fold is that this is an
 *   *admission failure with a report* — never a hang, never a silent cloud placement (a
 *   privacy breach), never a silent downscope of the data. This encoding therefore refuses
 *   the oversized job and re-submits a corpus the operator downscoped **explicitly**, which
 *   is the whole distinction.
 * * **FT-K** (Step 1) — with a general provider and a specialist both accepting a modality,
 *   selection is undefined: KCB §3 only prefers zero-cost routes and both have real GPU
 *   cost. An unbroken tie is **surfaced to the caller**, not resolved silently.
 * * **FT-L** (Step 4) — a diffusion run's only meaningful signal is **sample previews**, and
 *   telemetry carried scalars plus a checkpoint. Previews are KMI assets like any other, so
 *   they are generated and declare `source_world: null`.
 *
 * **Cast.** KINP §3.4 illustrative placeholders — two `provider` trainers (a general one and
 * a specialist), and `analyzer` as the KMI authority for the training assets. All stand in
 * (delta N) and publish their manifests through their fixtures.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  MULTIMODAL_ANALYZER,
  MULTIMODAL_GENERAL,
  MULTIMODAL_SPECIALIST,
} from '../../fixtures/koine.ts';

export const GENERAL = 'provider:agent:general-trainer';
export const SPECIALIST = 'provider:agent:specialist-trainer';
export const ANALYZER = 'analyzer:agent:pipeline';

/** One paired sample's image, and the records file the pairing itself rides in (FT-I). */
const SCREENSHOT = 'analyzer:asset:blake3-s1d904';
const RECORDS = 'analyzer:asset:blake3-e9d701';
/** The text-to-video LoRA's weights, and the model they belong to. */
const LORA_WEIGHTS = 'provider:asset:blake3-7c31be';
const LORA_MODEL = 'provider:ent:lora-world-trailer-v1';
/** A generative run's only meaningful telemetry: a preview grid (FT-L). */
const PREVIEW = 'provider:asset:blake3-a10f55';

const CEILING = 12_000;

export const FINETUNE_MULTIMODAL: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:finetune-multimodal',
  title: 'Fully-multimodal finetunes compose on the ratified planes, across two providers',
  timeout_ms: 120_000,
  participants: [
    {
      identity: GENERAL,
      planes: ['knowledge', 'media', 'entity'],
      standin: { fixtures: MULTIMODAL_GENERAL },
    },
    {
      identity: SPECIALIST,
      planes: ['knowledge', 'media', 'entity'],
      standin: { fixtures: MULTIMODAL_SPECIALIST },
    },
    { identity: ANALYZER, planes: ['media'], standin: { fixtures: MULTIMODAL_ANALYZER } },
  ],

  steps: [
    {
      id: 'ambiguous-provider-selection',
      kind: 'invoke',
      title:
        'Step 1 / FT-K — a text-generation sibling matches BOTH providers at equal ' +
        'specialization and equal cost. KCB §3 only prefers zero-cost routes, so nothing ' +
        'breaks the tie: it must reach the caller rather than be decided by registration order',
      participant: GENERAL,
      capability: 'finetune.select.tie',
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { modality: 'text-generation', method: 'sft' },
        },
      ],
    },
    {
      id: 'screenshot',
      kind: 'fetch',
      title: 'Step 2 — one side of a paired sample: a KMI screenshot asset',
      participant: ANALYZER,
      asset: SCREENSHOT,
    },
    {
      id: 'records',
      kind: 'fetch',
      title:
        'Step 2 / FT-I — and the other side, in the only place it can live: a records file ' +
        'whose rows reference both the asset id AND its text. `dataset.media[]` is the ' +
        'referenced corpus; the join is here',
      participant: ANALYZER,
      asset: RECORDS,
    },
    {
      id: 'admit-job-3',
      kind: 'invoke',
      title:
        'Step 2 / FT-I — admitted, because the pairing rides the records and the manifest ' +
        'names the arrays as referenced corpora',
      participant: GENERAL,
      capability: 'finetune.admit.job3',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            modality: 'image-text-to-text',
            method: 'sft',
            dataset: { records: ['${records.asset}'], media: [SCREENSHOT] },
          },
        },
      ],
    },
    {
      id: 'admit-job-3-as-two-bags',
      kind: 'invoke',
      title:
        'Step 2 / FT-I, the half that proves it — the same corpus expressed as two ' +
        'independent arrays. Structurally valid, and it loses which image goes with which ' +
        'text, which is the basic sample shape of every multimodal finetune',
      participant: GENERAL,
      capability: 'finetune.admit.unpaired',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            modality: 'image-text-to-text',
            dataset: { knowledge: ['analyzer:ent:caption-bag'], media: [SCREENSHOT] },
          },
        },
      ],
    },
    {
      id: 'admit-job-4-oversized',
      kind: 'invoke',
      title:
        'Step 3 / FT-J — the gate fires correctly (local-only clips ⇒ no rented compute) and ' +
        'pins to a tier that cannot run text-to-video diffusion. The pin is UNSATISFIABLE, ' +
        'and the only conformant outcome is an admission failure carrying a report',
      participant: SPECIALIST,
      capability: 'finetune.admit.job4.oversized',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            modality: 'text-to-video',
            method: 'lora',
            compute: { class: 'local-mps-36gb' },
          },
        },
      ],
    },
    {
      id: 'run-job-4',
      kind: 'invoke',
      title:
        'Step 3 / FT-J — the operator then downscopes the corpus EXPLICITLY and re-submits. ' +
        'That the second job exists at all is the point: the provider never chose the ' +
        'downscope on the operator’s behalf',
      participant: SPECIALIST,
      capability: 'finetune.run.job4',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { modality: 'text-to-video', method: 'lora', clips: 'downscoped-by-operator' },
        },
      ],
    },
    {
      id: 'run-job-3',
      kind: 'invoke',
      title: 'Step 2 — the VLM run itself, priced against the granted ceiling',
      participant: GENERAL,
      capability: 'finetune.run.job3',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { modality: 'image-text-to-text', seed: 20_260_722 },
        },
      ],
    },
    {
      id: 'telemetry',
      kind: 'subscribe',
      title:
        'Step 4 / FT-L — a diffusion run’s signal is not a scalar loss curve. Sample ' +
        'previews ride the telemetry event as ordinary KMI asset ids, fetched lazily',
      participant: GENERAL,
      capability: 'finetune',
    },
    {
      id: 'lora-weights',
      kind: 'fetch',
      title:
        'Step 5 — the LoRA is a `safetensors` KMI asset like any other. Weight-as-asset plus ' +
        'lineage composes for a MEDIA model exactly as for a text one',
      participant: SPECIALIST,
      asset: LORA_WEIGHTS,
    },
    {
      id: 'publish-the-lora',
      kind: 'invoke',
      title:
        'Step 5 — the key multimodal result: trained on local-only player clips, the LoRA ' +
        'inherits local-only, so it cannot be pushed to a shared registry. The FT-A fold ' +
        'does its job on a media-trained model',
      participant: SPECIALIST,
      capability: 'registry.publish',
      expect: 'reject',
      inputs: [{ port: { plane: 'entity', types: ['model'] }, ref: LORA_MODEL }],
    },

    // ---- §5 assertions. ----
    {
      id: 'the-tie-reached-the-caller',
      kind: 'assert',
      title:
        'FT-K — selection is undefined the moment more than one provider exists, which the ' +
        'multi-provider topology guarantees. Silence here is a provider chosen at random',
      predicate: 'refused',
      args: ['ambiguous-provider-selection'],
    },
    {
      id: 'the-unpaired-corpus-was-refused',
      kind: 'assert',
      title: 'FT-I — two independent bags cannot express a per-sample join, and admission says so',
      predicate: 'refused',
      args: ['admit-job-3-as-two-bags'],
    },
    {
      id: 'the-paired-job-was-admitted',
      kind: 'assert',
      title: 'FT-I — and the records-carried join IS expressible, so the profile is usable',
      predicate: 'completes',
      args: ['admit-job-3'],
    },
    {
      id: 'the-unsatisfiable-pin-failed-loudly',
      kind: 'assert',
      title:
        'FT-J — hang, silent cloud placement and silent downscope are all wrong. Only a ' +
        'reported admission failure leaves the operator able to decide',
      predicate: 'refused',
      args: ['admit-job-4-oversized'],
    },
    {
      id: 'the-vlm-run-stayed-inside-its-ceiling',
      kind: 'assert',
      title: 'KFT §7 — the ceiling holds on a multimodal job as on a text one',
      predicate: 'cost_within_ceiling',
      args: ['run-job-3', CEILING],
    },
    {
      id: 'the-downscoped-run-stayed-local',
      kind: 'assert',
      title: 'FT-J — and the re-submitted job runs on the tier the gate pinned it to',
      predicate: 'tier_resolved',
      args: ['run-job-4', 'local'],
    },
    {
      id: 'the-preview-is-a-generated-asset',
      kind: 'assert',
      title:
        'FT-L — a preview grid is a KMI asset like any other: generated, so its envelope ' +
        'declares `source_world: null` rather than leaving the field silent',
      predicate: 'source_world_is',
      args: [PREVIEW, null],
    },
    {
      id: 'the-preview-hangs-off-the-model',
      kind: 'assert',
      title: 'FT-L — and it is attributable to the run’s model by identifier (KINP §7.2)',
      predicate: 'asset_attaches_to',
      args: [PREVIEW, 'provider:ent:vlm-uistate-v1'],
    },
    {
      id: 'the-lora-weights-depict-no-world',
      kind: 'assert',
      title: 'Step 5 — weights are generated (KMI delta H), on a media model as on a text one',
      predicate: 'source_world_is',
      args: [LORA_WEIGHTS, null],
    },
    {
      id: 'the-lora-weights-hang-off-the-lora',
      kind: 'assert',
      title: 'Step 5 — weight-as-KMI-asset plus lineage composes cleanly for a media model',
      predicate: 'asset_attaches_to',
      args: [LORA_WEIGHTS, LORA_MODEL],
    },
    {
      id: 'the-media-trained-model-cannot-be-published',
      kind: 'assert',
      title: 'Step 5 — the §5.4 inheritance marks a media-trained model local-only, and it holds',
      predicate: 'refused',
      args: ['publish-the-lora'],
    },
    {
      id: 'the-finetuned-vlm-is-composable',
      kind: 'assert',
      title:
        'Step 6 — the result that justifies "full multimodal now": a finetuned media model ' +
        'is a first-class capability provider, so it slots straight into the any-to-any ' +
        'graph. Multimodal fine-tuning FEEDS capability composition',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'media', mediaType: 'image/png' },
        { plane: 'knowledge', shape: 'caption-text' },
      ],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title: 'The run itself: every step that was meant to succeed did (§5)',
      predicate: 'always_completes',
    },
  ],
};
