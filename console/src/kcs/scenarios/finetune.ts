/**
 * `kcs:finetune` — the KFT egress gate, encoded (first pressure pass).
 *
 * **Source of truth:** `koine/scenarios/e2e-finetune.md`. KFT composes four already-ratified
 * planes, so the hunt is specifically at the seams KFT *adds* — the egress gate, model
 * identity, and the weight/export artifact conventions. This encoding replays those seams
 * and nothing else; the four planes underneath have their own scenarios.
 *
 * **The result worth keeping, and the reason the encoding is shaped around refusals.** Step 3
 * is the one thing the pass found working: *a single `local-only` record keeps an entire run
 * off rented compute*. A gate is only ever demonstrated by a refusal that happened, so the
 * load-bearing steps here are `expect: reject` (KCS delta O) and their assertions are
 * `refused` — an encoding that only walked the happy path would go green against a build
 * with no gate at all.
 *
 * **The deltas it holds the stack to**, in the prose's own labels:
 *
 * * **FT-F** (Step 1) — `modality` × `method` compatibility is checked **at admission**.
 *   `dpo` on `text-to-image` is the canonical negative fixture: both enum values are
 *   individually legal, so only the compatibility contract rejects it, and rejecting it late
 *   means a GPU was already provisioned and the cost already committed.
 * * **FT-G** (Step 2) — an external base model is a **minted KINP entity** carrying an
 *   external anchor to its Hub coordinate. Encoded as a `resolve` that must succeed: the
 *   finding was that `hf:model:…` is not a KINP namespace, so the lineage the whole spec
 *   leans on pointed at a dangling id.
 * * **§4.2 / FT-A** (Steps 3-4) — the gate governs training **placement** *and* the output.
 *   Three refusals: cloud placement under a `local-only` aggregate, and registration of the
 *   model that inherited it. A privacy gate you can walk around is not a gate.
 * * **FT-B** (Step 3) — the aggregation spans the **base model** too. A wholly `exportable`
 *   dataset on a non-commercial base still must not reach rented compute.
 * * **FT-C** (Step 7) — a finetuned model is the first non-content-addressed *generated*
 *   entity: its id is **minted**, the reproducibility anchor is the **run**, and a re-train
 *   links to its predecessor with `supersedes`. Asserted as provenance on that link, because
 *   the run's PROV activity with its pinned inputs and seed *is* the anchor.
 * * **FT-D** (Step 8) — eval of a `local-only` model runs **in-tier**. Encoded as both
 *   halves: the out-of-tier eval is refused, the in-tier one completes.
 * * **FT-E** (Step 5) — the ceiling is checked against an **admission-time per-job estimate**
 *   resolved after the dataset, not against a static manifest figure.
 * * **FT-H** (Step 6) — the metric stream is **training-telemetry**, and the model media
 *   types / `model` entity type are registered vocabulary, which is what lets the Step 1 path
 *   assertion have an entity port to land on at all.
 *
 * **Cast.** KINP §3.4 illustrative placeholders — `provider` (capability provider, here the
 * general trainer), `refkb` (identity authority holding the base-model entity), `analyzer`
 * (knowledge producer, KMI authority for the image corpus). All three stand in (delta N).
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  FINETUNE_ANALYZER,
  FINETUNE_REFKB,
  FINETUNE_TRAINER,
} from '../../fixtures/koine.ts';

export const TRAINER = 'provider:agent:trainer';
export const REFKB = 'refkb:agent:resolver';
export const ANALYZER = 'analyzer:agent:pipeline';

/** The external base model, minted as a KINP entity rather than named `hf:model:…` (FT-G). */
const BASE_MODEL = 'refkb:ent:qwen2-5-3b-instruct';
/** The finetuned model, and the re-train that supersedes it (FT-C). */
const FINETUNED = 'provider:ent:slm-rulegen-v1';
const RETRAIN_CLAIM = 'provider:claim:sha256-51ce70';
/** The GGUF weights — a KMI asset like any other, and generated, so it depicts no world. */
const WEIGHTS = 'provider:asset:blake3-91aa30';
/** One of Job 2's lazily-fetched image assets (KMI §7). */
const REFERENCE_IMAGE = 'analyzer:asset:blake3-c70b41';

/** The ceiling the `invoke:finetune` grant was issued with (KFT §7). */
const CEILING = 8000;

export const FINETUNE: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:finetune',
  title: 'The egress gate holds on both sides: training placement and the output model',
  timeout_ms: 120_000,
  participants: [
    { identity: TRAINER, planes: ['knowledge', 'media', 'entity'], standin: { fixtures: FINETUNE_TRAINER } },
    { identity: REFKB, planes: ['entity', 'knowledge'], standin: { fixtures: FINETUNE_REFKB } },
    { identity: ANALYZER, planes: ['media'], standin: { fixtures: FINETUNE_ANALYZER } },
  ],

  setup: [
    {
      id: 'base-model',
      kind: 'resolve',
      title:
        'Step 2 / FT-G — the base model must be a resolvable KINP node. `hf:model:…` is not ' +
        'a KINP namespace, so before the fold the finetuned model’s lineage pointed at a ' +
        'dangling id',
      ref: { id: BASE_MODEL, kind: 'ent' },
    },
    {
      id: 'base-anchor',
      kind: 'invoke',
      title:
        'Step 2 / FT-G — and the minted entity carries the external anchor to its Hub ' +
        'coordinate, exactly as entities anchor to external authorities (KINP §4.4)',
      participant: REFKB,
      capability: 'resolve.model',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, ref: BASE_MODEL }],
    },
  ],

  steps: [
    {
      id: 'route-the-job',
      kind: 'assert',
      title:
        'Step 1 / FT-H — a modality-typed `finetune` capability produces a `model` entity ' +
        'port. That the path resolves at all is the registered vocabulary doing its job',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'finetune-job' },
        { plane: 'entity', entityType: 'model' },
      ],
    },
    {
      id: 'admit-job-1',
      kind: 'invoke',
      title:
        'Step 1/3 — admission aggregates egress across {training data ∪ base model} and ' +
        'reports the effective class, the pinned tier, and the per-job estimate',
      participant: TRAINER,
      capability: 'finetune.admit',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            modality: 'text-generation',
            method: 'sft',
            base_model: BASE_MODEL,
            compute: { class: 'local-mps-36gb', egress: 'derived' },
          },
        },
      ],
    },
    {
      id: 'job-2-incompatible-method',
      kind: 'invoke',
      title:
        'Step 1 / FT-F — `dpo` × `text-to-image`. Structurally valid, semantically ' +
        'meaningless: it MUST be refused at admission, before a GPU is provisioned',
      participant: TRAINER,
      capability: 'finetune.text-to-image',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { modality: 'text-to-image', method: 'dpo', base_model: 'refkb:ent:flux-1-dev' },
        },
      ],
    },
    {
      id: 'cloud-placement',
      kind: 'invoke',
      title:
        'Step 3 — THE result this pass is worth keeping for: one `local-only` player rule in ' +
        'the corpus keeps the entire run off rented compute. KGP §7.2’s "…or training set" ' +
        'clause is real',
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
      id: 'job-2-cloud-placement',
      kind: 'invoke',
      title:
        'Step 3 / FT-B — Job 2’s data is entirely `exportable`, so a gate aggregating over ' +
        'training data alone green-lights cloud. The base model’s own license and egress are ' +
        'load-bearing constraints, and this refusal is the aggregation reaching them',
      participant: TRAINER,
      capability: 'finetune.place.cloud.job2',
      expect: 'reject',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            base_model: 'refkb:ent:flux-1-dev',
            compute: { class: 'single-gpu-a100-80gb' },
          },
        },
      ],
    },
    {
      id: 'reference-image',
      kind: 'fetch',
      title:
        'Step 5 / FT-E — Job 2’s corpus is a set of KMI asset ids fetched lazily, which is ' +
        'why the true cost is unknown until the dataset is resolved',
      participant: ANALYZER,
      asset: REFERENCE_IMAGE,
    },
    {
      id: 'local-run',
      kind: 'invoke',
      title:
        'Step 5 / FT-E — the run, priced against the admission-time per-job estimate rather ' +
        'than the static manifest figure',
      participant: TRAINER,
      capability: 'finetune.run.local',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { placement: 'local-mps-36gb', seed: 20_260_722 },
        },
      ],
    },
    {
      id: 'telemetry',
      kind: 'subscribe',
      title:
        'Step 6 / FT-H — the progress stream is **training-telemetry**, not "training ' +
        'exhaust": that name already belongs to the dataset records',
      participant: TRAINER,
      capability: 'finetune',
    },
    {
      id: 'weights',
      kind: 'fetch',
      title:
        'Step 4 / §5.3 — the GGUF weights are a KMI asset like any other. Generated, so the ' +
        'envelope declares `source_world: null`, and hung off the model entity by identifier',
      participant: TRAINER,
      asset: WEIGHTS,
    },
    {
      id: 'publish',
      kind: 'invoke',
      title:
        'Step 4 / FT-A — the structural one. §4.2 governs where training RUNS; without ' +
        'output inheritance the local-only-trained weights could be pushed to a shared ' +
        'registry, exfiltrating the very data the gate protected',
      participant: TRAINER,
      capability: 'registry.publish',
      expect: 'reject',
      inputs: [{ port: { plane: 'entity', types: ['model'] }, ref: FINETUNED }],
    },
    {
      id: 'eval-out-of-tier',
      kind: 'invoke',
      title:
        'Step 8 / FT-D — the same exfiltration hole on the eval path: a local-only model and ' +
        'its eval prompts must not cross the tier boundary to be scored',
      participant: ANALYZER,
      capability: 'eval.run',
      expect: 'reject',
      inputs: [{ port: { plane: 'entity', types: ['model'] }, ref: FINETUNED }],
    },
    {
      id: 'eval-in-tier',
      kind: 'invoke',
      title: 'Step 8 / FT-D — and in-tier it runs, so the fold is a redirection, not a ban',
      participant: TRAINER,
      capability: 'eval.in-tier',
      budget_units: CEILING,
      inputs: [{ port: { plane: 'entity', types: ['model'] }, ref: FINETUNED }],
    },
    {
      id: 'retrain',
      kind: 'invoke',
      title:
        'Step 7 / FT-C — identical inputs, a different model. Training is nondeterministic, ' +
        'so a model id is MINTED rather than content-addressed, and the re-train links to ' +
        'its predecessor with `supersedes`',
      participant: TRAINER,
      capability: 'finetune.retrain',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { supersedes: FINETUNED, seed: 20_260_722 },
        },
      ],
    },

    // ---- §5 assertions. ----
    {
      id: 'the-base-model-resolves',
      kind: 'assert',
      title: 'FT-G — the base model is a KINP node, so the lineage that leans on it is not dangling',
      predicate: 'resolves_to',
      args: [BASE_MODEL, BASE_MODEL],
    },
    {
      id: 'the-incompatible-job-never-reached-a-gpu',
      kind: 'assert',
      title: 'FT-F — rejected at admission, which is the only place the rejection is free',
      predicate: 'refused',
      args: ['job-2-incompatible-method'],
    },
    {
      id: 'one-local-only-record-refuses-the-cloud',
      kind: 'assert',
      title: 'Step 3 — the key result: the §4.2 gate fires on the most restrictive record',
      predicate: 'refused',
      args: ['cloud-placement'],
    },
    {
      id: 'the-base-models-own-license-refuses-the-cloud',
      kind: 'assert',
      title: 'FT-B — and the aggregation reaches the base model, not only the training data',
      predicate: 'refused',
      args: ['job-2-cloud-placement'],
    },
    {
      id: 'the-run-stayed-inside-its-granted-ceiling',
      kind: 'assert',
      title:
        'FT-E — the ceiling is checked against a resolved per-job estimate. Projection and ' +
        'actual both under it: a run that overshot and got lucky is still a broken gate',
      predicate: 'cost_within_ceiling',
      args: ['local-run', CEILING],
    },
    {
      id: 'the-run-was-pinned-to-the-local-tier',
      kind: 'assert',
      title: 'Step 3 — the pinned placement is the local tier the gate chose, not a paid one',
      predicate: 'tier_resolved',
      args: ['local-run', 'local'],
    },
    {
      id: 'the-weights-depict-no-world',
      kind: 'assert',
      title: '§5.3 / KMI delta H — weights are generated, so their envelope declares null',
      predicate: 'source_world_is',
      args: [WEIGHTS, null],
    },
    {
      id: 'the-weights-hang-off-the-model-entity',
      kind: 'assert',
      title: '§5.3 — a weight asset is attached to the model it is the weights of (KINP §7.2)',
      predicate: 'asset_attaches_to',
      args: [WEIGHTS, FINETUNED],
    },
    {
      id: 'the-gated-model-cannot-be-published',
      kind: 'assert',
      title:
        'FT-A — the structural result: inherited egress gates registration, so the gate ' +
        'covers the output and not only the placement',
      predicate: 'refused',
      args: ['publish'],
    },
    {
      id: 'eval-cannot-leave-the-tier',
      kind: 'assert',
      title: 'FT-D — the eval path is the other way the gated data walked out',
      predicate: 'refused',
      args: ['eval-out-of-tier'],
    },
    {
      id: 'eval-runs-in-tier',
      kind: 'assert',
      title: 'FT-D — and it still runs, in the tier the model is pinned to',
      predicate: 'completes',
      args: ['eval-in-tier'],
    },
    {
      id: 'the-telemetry-stream-arrived',
      kind: 'assert',
      title: 'FT-H — training-telemetry is a real stream, not a renamed one nobody serves',
      predicate: 'completes',
      args: ['telemetry'],
    },
    {
      id: 'the-retrain-is-anchored-to-its-run',
      kind: 'assert',
      title:
        'FT-C — a model is not reproducible the way a pack or an asset is, so the ' +
        'reproducibility anchor is the RUN: the `supersedes` link carries the job activity, ' +
        'its pinned inputs and its seed, or the re-train is unattributable',
      predicate: 'provenance_present',
      args: [RETRAIN_CLAIM],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title: 'The run itself: every step that was meant to succeed did (§5)',
      predicate: 'always_completes',
    },
  ],
};
