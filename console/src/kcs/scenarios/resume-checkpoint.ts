/**
 * `kcs:resume-checkpoint` — an interrupted run resumes from its checkpoint.
 *
 * **Source of truth:** `koine/scenarios/kft-resume-checkpoint.md`. That leg was walked
 * against **KFT 0.5.0** and did not come out clean: Step 1 held, Steps 2–6 broke as
 * **FT-R…FT-V**, and Step 7 recorded what could not be broken. All five were folded on
 * 2026-08-26 into **KFT 0.6.0** as §3.4's `resume {checkpoint, of_job, at_step}` plus reading
 * rules in §4.2/§4.3/§5.2/§5.4/§6/§7 — and koine says in as many words what closes the gate:
 *
 * > *This leg is now a gate. Because it was written against 0.5.0, a re-run against the
 * > folded text is what closes it: Steps 2–6 must walk clean where they broke, and Steps 1
 * > and 7 must stay held.*
 *
 * So this document is that re-run, encoded. It walks the same seven steps in the same order
 * against a provider that implements 0.6.0, which is the version `schemas/src/versions.ts`
 * pins today.
 *
 * ## What is asserted, and what is deliberately not
 *
 * The rule the encodings are held to is that a scenario asserts what koine has **folded**,
 * never a property koine merely wants — that would be agora re-specifying koine, which
 * ADR-0001 forbids. Three of this leg's properties are folded and still have no predicate
 * that can state them, so they are encoded as steps whose observations a reader can inspect
 * and are **left unasserted**, each with the clause that makes it unassertable:
 *
 * * **FT-T's `continues` edge.** §5.2 requires a continuation leg to mint a new activity
 *   linked by the new core relation `continues` (koine's `registry/relations.tsv`). KCS §5's
 *   identity plane is four predicates over KINP §4.2/§4.3's *equivalence and lifecycle*
 *   relations — `no_sameas_across_worlds`, `based_on_exists`, `resolves_to`,
 *   `firewall_holds` — and `based_on_exists` is specified over `based_on` alone. No §5 name
 *   ranges over `continues`. What **is** asserted about the edge is the half §5 can reach:
 *   `provenance_present` says the claim carrying it is attributable, which is §5.2's own
 *   question (*"what trained this model?"*) answered as far as the vocabulary goes.
 * * **FT-U's curve-join rule.** §6 orders legs by the `continues` chain and takes the later
 *   leg as authoritative on an overlapping range. That is a property of two streams read
 *   together; §5's liveness pair (`completes`, `always_completes`) is per-step and per-run,
 *   and nothing in §5 relates two subscriptions. The stream is encoded and replayed — the
 *   frames carry distinct `job` ids and the optional non-authoritative `attempt` ordinal, so
 *   a reader can see the collision is gone — and the join itself is unasserted.
 * * **FT-V's ceiling arithmetic.** §7 checks a continuation against the ceiling *net of
 *   cumulative `spent_units` across the `continues` chain*. `cost_within_ceiling` asserts the
 *   half that is on the wire — this leg's own spend against the remaining ceiling — and the
 *   chain-wide sum is carried in the observation (`activity.describe`) rather than asserted,
 *   because §5 has one ceiling operand and no notion of a chain.
 *
 * Minting a fourth console-extension chapter for three one-off relations was considered and
 * rejected: `versioning.ts`, `authority.ts`, `flow.ts` and `posture.ts` each discharge a
 * koine finding that says §5 *cannot* express a family of properties, and KFT's own findings
 * make no such claim. An extension nobody's prose asked for is agora widening KCS by habit.
 *
 * **Cast.** koine's: the in-tier specialist `provider:agent:specialist-trainer` takes the job
 * (effective egress resolves `local-only`, §4.2), `orchestrator` holds the PROV records and
 * the grant, `refkb` holds the base-model entity and the lineage, `mediastore` holds the
 * checkpoint bytes. All KINP §3.4 illustrative placeholders.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  RESUME_MEDIASTORE,
  RESUME_ORCHESTRATOR,
  RESUME_REFKB,
  RESUME_TRAINER,
} from '../../fixtures/koine.ts';

export const TRAINER = 'provider:agent:specialist-trainer';
export const ORCHESTRATOR = 'orchestrator:agent:host';
export const REFKB = 'refkb:agent:resolver';
export const MEDIASTORE = 'mediastore:agent:store';

/** The base the whole chain hangs off — the only leg carrying an `ext:hf:…` anchor (FT-G). */
const BASE = 'refkb:model:base-slm-3b-instruct';
/** The first finetune's output, and the second's `base_model` (Step 1). */
const INTERMEDIATE = 'orchestrator:model:slm-3b-worldsim';
/** The sequential LoRA Step 1 warm-starts. */
const SEQUENTIAL = 'orchestrator:model:slm-3b-worldsim2';

/** The step-4,000 checkpoint the crashed leg left behind (§6, "optional KMI asset"). */
const CHECKPOINT = 'orchestrator:asset:blake3-ck40';
const ROOT_LEG = 'orchestrator:activity:ft-run/7c3d';

/**
 * The grant's ceiling is 1,800,000 `gpu-seconds` and the crashed leg spent 1,012,000, so
 * §7's remainder check runs against **788,000** — the number FT-V says the 0.5.0 estimate
 * could not produce, because it re-priced the full 9,000 steps at 1,760,000 and had no field
 * for work already done.
 */
const REMAINING = 788_000;

export const RESUME_CHECKPOINT: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:resume-checkpoint',
  title: 'An interrupted finetune resumes from its checkpoint (KFT §3.4, the folded re-run)',
  timeout_ms: 60_000,
  participants: [
    { identity: TRAINER, planes: ['knowledge', 'media'], standin: { fixtures: RESUME_TRAINER } },
    { identity: ORCHESTRATOR, planes: ['knowledge'], standin: { fixtures: RESUME_ORCHESTRATOR } },
    { identity: REFKB, planes: ['entity', 'knowledge'], standin: { fixtures: RESUME_REFKB } },
    { identity: MEDIASTORE, planes: ['media'], standin: { fixtures: RESUME_MEDIASTORE } },
  ],

  steps: [
    // ---- Step 1 — warm start from a completed finetuned model (§11.3, first half). ----
    {
      id: 'warm-start-lineage',
      kind: 'invoke',
      title:
        'Step 1, held and still held — a finetuned model IS a KINP model entity (§5.1), so ' +
        'the second job names it as `base_model` with no dispensation and the lineage ' +
        'composes through the intermediate to the external base',
      participant: REFKB,
      capability: 'resolve.lineage',
      inputs: [
        {
          port: { plane: 'entity', types: ['ent'] },
          value: { of: SEQUENTIAL, walk: 'based_on' },
        },
      ],
    },

    // ---- Steps 2 & 3 — §3.4's two slot rules, which bind even a provider that resumes. ----
    {
      id: 'resume-out-of-slot',
      kind: 'invoke',
      title:
        'Step 3, walked clean — `hyperparams.resume_from` was the ONE slot 0.5.0 accepted, ' +
        'and FT-S is that no normative clause reads it. §3.4 refuses it `invalid` rather ' +
        'than executing a run whose resume ref no gate, no estimate and no PROV record sees',
      participant: TRAINER,
      capability: 'finetune.resume-out-of-slot',
      expect: 'reject',
      budget_units: REMAINING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.6.0',
            base_model: BASE,
            modality: 'text-generation',
            method: 'qlora',
            hyperparams: { epochs: 3, resume_from: CHECKPOINT },
          },
        },
      ],
    },
    {
      id: 'checkpoint-as-corpus',
      kind: 'invoke',
      title:
        'Step 2’s `dataset.records[]` row, walked clean — the same asset in the corpus slot ' +
        'AND the resume slot. §4.2 would fold it into the effective egress aggregate and §7 ' +
        'would price it as training samples; §3.4 refuses it, because a checkpoint is not ' +
        'data the run learns from',
      participant: TRAINER,
      capability: 'finetune.checkpoint-as-corpus',
      expect: 'reject',
      budget_units: REMAINING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.6.0',
            base_model: BASE,
            modality: 'text-generation',
            method: 'qlora',
            dataset: { records: [CHECKPOINT] },
            resume: { checkpoint: CHECKPOINT, of_job: ROOT_LEG, at_step: 4000 },
          },
        },
      ],
    },

    // ---- Steps 2/4/6 — the leg the fold made expressible, in the slot the fold minted. ----
    {
      id: 'continuation-leg',
      kind: 'invoke',
      title:
        'Steps 2, 4 and 6, walked clean at once — the ref has a home (§3.4), the leg mints a ' +
        'NEW activity rather than rewriting a closed PROV record (§5.2), and §7 prices the ' +
        'REMAINDER against the ceiling net of what the root leg already spent',
      participant: TRAINER,
      capability: 'finetune.continuation',
      after: ['resume-out-of-slot', 'checkpoint-as-corpus'],
      budget_units: REMAINING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.6.0',
            job: 'orchestrator:activity:ft-run/7c3d-r1',
            base_model: BASE,
            modality: 'text-generation',
            method: 'qlora',
            dataset: { records: ['mediastore:asset:blake3-e9d7'] },
            resume: { checkpoint: CHECKPOINT, of_job: ROOT_LEG, at_step: 4000 },
            compute: { class: 'local-mps', egress: 'derived' },
            seed: 42,
          },
        },
      ],
    },
    {
      id: 'the-chain-as-the-host-recorded-it',
      kind: 'invoke',
      title:
        'Step 4 (b), walked clean — one logical training, two activities, and now something ' +
        'links them. FT-T’s unanswerable question is answered by walking the `continues` ' +
        'chain to its root, and the root MUST stay resolvable',
      participant: ORCHESTRATOR,
      capability: 'activity.describe',
      after: ['continuation-leg'],
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'prov-activity', dialect: 'grounding-only' },
          value: { of: 'orchestrator:activity:ft-run/7c3d-r1' },
        },
      ],
    },
    {
      id: 'the-stream-no-longer-collides',
      kind: 'subscribe',
      title:
        'Step 5, walked clean — distinct legs carry distinct `job` ids, so §6’s job+step ' +
        'idempotency is sound and unweakened; `step` counts from the root leg so the legs ' +
        'overlap deliberately, and the optional non-authoritative `attempt` ordinal rides ' +
        'the event',
      participant: TRAINER,
      capability: 'finetune.stream',
      after: ['the-chain-as-the-host-recorded-it'],
    },

    // ---- Step 7 — what held, which the fold was required not to disturb. ----
    {
      id: 'fetch-the-checkpoint',
      kind: 'fetch',
      title:
        'Step 7, still held — a checkpoint is unambiguously a KMI asset (§5.3): large bytes, ' +
        'a byte-hash id, `application/vnd.koine.model+safetensors`, `media:derived_from` the ' +
        'base weights. FT-R was a missing REFERENCE, never a missing model',
      participant: MEDIASTORE,
      asset: CHECKPOINT,
      timeout_ms: 30_000,
    },

    // ---- §5 assertions. ----
    {
      id: 'the-sequential-lora-is-based-on-the-first-finetune',
      kind: 'assert',
      title:
        'Step 1 — lineage composes: `base_model` is a KINP model entity and a finetuned ' +
        'model is one, so the second job needs no new surface',
      predicate: 'based_on_exists',
      args: [SEQUENTIAL, INTERMEDIATE],
    },
    {
      id: 'the-chain-walks-through-to-the-external-base',
      kind: 'assert',
      title:
        'Step 1 — and the chain is walkable to the root, which is what makes §5.4’s ' +
        'inheritance transitive without re-deriving the original corpus',
      predicate: 'based_on_exists',
      args: [INTERMEDIATE, BASE],
    },
    {
      id: 'the-out-of-slot-ref-was-refused',
      kind: 'assert',
      title:
        'FT-S, closed — the permissive slot is refused rather than silently executed. A ' +
        'gate that has never refused anything is a number in a manifest',
      predicate: 'refused',
      args: ['resume-out-of-slot'],
    },
    {
      id: 'the-checkpoint-as-corpus-was-refused',
      kind: 'assert',
      title:
        'FT-S, the other half — admitting a checkpoint as corpus is what let §4.2 price ' +
        'weights as training samples, so §3.4 forbids one asset filling both slots',
      predicate: 'refused',
      args: ['checkpoint-as-corpus'],
    },
    {
      id: 'the-continuation-resolved-in-tier',
      kind: 'assert',
      title:
        'FT-S’s admission half — §4.2 now takes the effective egress over ' +
        '{data ∪ base ∪ resume.checkpoint}, so the continued run stays pinned in-tier ' +
        'rather than shipping a `local-only` corpus’s weights to a rented GPU',
      predicate: 'tier_resolved',
      args: ['continuation-leg', 'local-only'],
    },
    {
      id: 'the-continuation-was-priced-on-the-remainder',
      kind: 'assert',
      title:
        'FT-V, closed — the estimate nets out the 4,000 completed steps, so the leg is ' +
        'neither refused `over-budget` for work it will not do nor authorized twice',
      predicate: 'cost_within_ceiling',
      args: ['continuation-leg', REMAINING],
    },
    {
      id: 'the-continuation-edge-is-attributable',
      kind: 'assert',
      title:
        'FT-T, as far as §5 reaches — the edge that links the two legs says who asserted ' +
        'it. The `continues` relation itself has no §5 predicate (see this module’s header)',
      predicate: 'provenance_present',
      args: ['continues'],
    },
    {
      id: 'the-checkpoint-depicts-no-world',
      kind: 'assert',
      title:
        'Step 7 — a checkpoint is generated, so KMI delta H requires it to say `null` rather ' +
        'than to say nothing. Silence is what would let a resumed run’s artifacts default ' +
        'into a world',
      predicate: 'source_world_is',
      args: [CHECKPOINT, null],
    },
    {
      id: 'the-checkpoint-hangs-off-the-run-that-made-it',
      kind: 'assert',
      title:
        'Step 7 — and it attaches to the ROOT leg, which is how FT-T’s "what trained this ' +
        'model?" survives the split into two activities',
      predicate: 'asset_attaches_to',
      args: [CHECKPOINT, ROOT_LEG],
    },
    {
      id: 'the-kcb-surface-needed-no-new-verb',
      kind: 'assert',
      title:
        'Step 7 — leg 2 is an ordinary `invoke` under the same grant against the same ' +
        'capability version. No new verb, no new port, no grant change',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'finetune-job' },
        { plane: 'media', mediaType: 'application/vnd.koine.model+safetensors' },
      ],
    },
    {
      id: 'the-stream-ran-to-a-terminal-event',
      kind: 'assert',
      title:
        'Step 5 — the re-executed range is delivered under a distinct `job`, and the leg ' +
        'reaches its terminal event. The JOIN of the two curves is unasserted (header)',
      predicate: 'completes',
      args: ['the-stream-no-longer-collides'],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title:
        'The whole re-run: Steps 2–6 walk clean where they broke and Steps 1 and 7 stay ' +
        'held, which is the gate koine says closes this leg',
      predicate: 'always_completes',
    },
  ],
};
