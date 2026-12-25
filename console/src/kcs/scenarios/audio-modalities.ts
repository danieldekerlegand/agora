/**
 * `kcs:audio-modalities` — the two audio modality rows, walked end to end (KFT pressure leg).
 *
 * **Source of truth:** `koine/scenarios/kft-audio-modalities.md`, read at koine `bcc9c48`
 * (2026-09-12). That leg walked **KFT 0.7.1** over §3.1's two published audio rows —
 * `text-to-audio` (Job A, a caption→audio LoRA) and `audio-to-audio` (Job B, a `full`
 * voice-conversion finetune over 6,000 paired utterances) — and it did **not** come out
 * clean: the mechanisms held and the *sentences about them* did not. Six findings,
 * **AU-1…AU-6**, all of them open.
 *
 * ## Why this file exists at all, which is the part worth reading first
 *
 * koine's own **DR-14** is the record that this encoding was missing, and it states the
 * hazard in advance rather than in hindsight:
 *
 * > *When it is built it must assert the **folded** text, not this leg's pre-fold reading —
 * > DR-7/DR-8's hazard, stated in advance for once: an encoding that predates its fold
 * > returns `green` while asserting nothing.*
 *
 * So the discipline here is the inverse of DR-7/DR-8's. Those two encodings asserted a
 * pre-fold subset and had to be extended once the deltas folded. This one arrives while
 * **all six** of its deltas are open, and the only honest thing it can do is encode every
 * step — including the ones that broke — and assert **only what held**, naming for each
 * unasserted finding the clause that makes it unassertable. Asserting AU-1…AU-6 would be
 * agora deciding a question KFT has not, which ADR-0001 puts in koine and not in a runtime.
 *
 * ## What is asserted, step by step
 *
 * | koine step | Encoded as | Asserted by |
 * |---|---|---|
 * | Step 1 — Job A is expressible, the media plane carries it | `fetch-a-sound-effect`, `fetch-the-caption-records`, `job-a` | `the-audio-corpus-reaches-a-training-port`, `the-caption-job-ran-inside-its-ceiling` |
 * | Step 2 — §4.2/§4.3 over both rows | `job-a`, `job-a-with-a-local-only-caption-row`, `job-b`, `job-b-on-a-tier-with-no-accelerator` | `job-a-resolved-exportable`, `the-cloud-placement-was-refused-not-downgraded`, `job-b-resolved-in-tier`, `the-unsatisfiable-pin-failed-loudly` |
 * | Step 3 — which source goes with which target? (**AU-1**) | `job-b` (admitted, pairing read positionally), `job-b-with-the-pairing-in-hyperparams` | `the-out-of-slot-pairing-was-refused` only — see *unasserted* below |
 * | Step 4 — §3.1's additivity claim, scored (**AU-2**) | no wire interaction: it is a reading of Steps 1–3, not an exchange | nothing |
 * | Step 5 — routing, and the refusal that cannot route (**AU-3**) | `job-b-sent-to-the-general-trainer`, `a-modality-outside-the-enum` | `the-wrong-envelope-was-refused-as-re-routable`, `the-unknown-token-was-refused-outright` |
 * | Step 6 — the budget prices a paired corpus twice (**AU-4**) | `job-b-estimated-from-its-members` | nothing — see *unasserted* |
 * | Step 7 — the portability claim (**AU-5**) | no wire interaction: §3.3 binds a *converter*, and this leg's cast has none | nothing |
 * | Step 8 — what held | `fetch-the-voice-weights`, `the-telemetry-stream`, `publish-the-voice-model`, `lineage` | `the-weights-depict-no-world`, `the-weights-hang-off-the-voice-model`, `the-stream-reached-its-terminal-event`, `the-local-only-voice-model-cannot-be-published`, `the-voice-model-is-based-on-its-checkpoint`, `the-sfx-lora-is-based-on-its-anchored-base` |
 *
 * ## What is encoded and deliberately NOT asserted, with the clause that blocks each
 *
 * * **AU-1 (blocking) — the pairing has no carrier.** `job-b` is *admitted*, and its
 *   recorded answer says in as many words that it read the pairing positionally over the
 *   flat `dataset.media[]` array. Nothing asserts that reading, because §4.1's FT-I bullet
 *   types a row as *"a KMI `asset` id **and its text**"* and an asset↔asset row with no text
 *   side is in neither the type nor the enumeration — so there is no clause to assert
 *   against. What **is** asserted beside it is the half that *is* folded: §3.4's precedent
 *   refuses a gating fact carried in `hyperparams` (FT-S), so
 *   `the-out-of-slot-pairing-was-refused` bites on the one slot KFT has already ruled on.
 * * **AU-2 — the additivity claim's scope.** A claim about which clauses of §4 each row
 *   reaches is a statement about the *spec's prose*, and KCS §5 asserts over an observation
 *   log. There is no exchange that could be right or wrong about it.
 * * **AU-3 — the ports cannot discriminate.** `the-audio-corpus-reaches-a-training-port`
 *   asserts a path *exists*; it cannot assert that the path is the *right* one, because both
 *   providers declare the same port signature and §5 has no predicate over an *ambiguous*
 *   route. The refusal's own `route_to[]` — which names both providers, including the
 *   refusing one — is recorded in the fixture and left for a reader.
 * * **AU-4 — the doubled estimate.** `job-b-estimated-from-its-members` is refused
 *   `over-budget` for a run that fits, and that refusal is a **defect** produced by a
 *   conformant reading of §7. Asserting `refused` on it would encode the defect as a
 *   requirement, which is the one thing an encoding must never do. It is observed and left
 *   unasserted until §7 answers which array is the sample count.
 * * **AU-5 — portability.** §3.3's matrix binds a converter; this cast has none, and
 *   inventing one would mean choosing between the two conformant readings §3.3.4 cannot
 *   arbitrate.
 * * **AU-6 — no export row for a `full` finetune.** The weights envelope states
 *   `export_row: null` rather than claiming one of §5.3's four rows. Nothing asserts it:
 *   `registry/media-types.tsv` describes this media type as an adapter or an adapter+base
 *   merge, and a `full` finetune's weights are neither.
 * * **KCS delta R.** koine names it here and does not re-file it: a generated `audio/wav` is
 *   exactly the case KCS 0.3.0 forbids asserting by byte equality, and `structure_matches` has no
 *   comparison basis before 0.5.0 §5.2. The preview clips ride `samples[]` and are asserted
 *   on nothing but their liveness.
 *
 * **No console extension is minted, and that is a decision.** `versioning.ts`,
 * `authority.ts`, `flow.ts` and `posture.ts` each discharge a koine finding that says §5
 * *cannot* express a family of properties. AU-1…AU-6 make no such claim — every one of them
 * is a gap in **KFT**, which koine's own Findings table says is *"additive, field-free, and
 * in KFT alone"*. An extension nobody's prose asked for is agora widening KCS by habit, and
 * `kcs:resume-checkpoint` already settled the same question the same way.
 *
 * **The third audio row is deliberately not walked.** `audio-text-to-text` is published at
 * **KFT 0.8.0** — the row `schemas/src/versions.ts` pins today, closed on this branch — and
 * koine's own correction note reserves it: it is *"unexercised vocabulary, it re-enters
 * validation **here**, and a job for it is the next extension of this leg."* koine has not
 * walked it, so this encoding does not either. Encoding a row upstream has not pressure-
 * tested would be agora writing koine's pass for it.
 *
 * **Cast.** koine's §Setup, minus the one peer no step of this leg observes. The general
 * trainer `provider:agent:general-trainer` advertises a `finetune` accepting `text-to-audio`,
 * the in-tier specialist `provider:agent:specialist-trainer` one accepting `audio-to-audio`,
 * `mediastore` holds both corpora and the training-record file, and `refkb` holds the
 * base-model entities with their external anchors (FT-G). `orchestrator` issues the grant and
 * hosts the registry in the prose and is **not** a participant here: its ceiling rides each
 * step's `budget_units`, and the publication refusal is answered by the provider that would
 * have pushed — the shape `kcs:finetune-multimodal` already uses. All KINP §3.4 illustrative
 * placeholders.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  AUDIO_GENERAL,
  AUDIO_MEDIASTORE,
  AUDIO_REFKB,
  AUDIO_SPECIALIST,
} from '../../fixtures/koine.ts';

export const GENERAL = 'provider:agent:general-trainer';
export const SPECIALIST = 'provider:agent:specialist-trainer';
export const MEDIASTORE = 'mediastore:agent:store';
export const REFKB = 'refkb:agent:resolver';

/** Job A's corpus: two sound-effect assets and the caption↔asset records file (FT-I). */
const SFX = 'mediastore:asset:blake3-sfx1';
const CAPTIONS = 'mediastore:asset:blake3-cap9';
/** Job B's corpus: one source↔target pair of the 6,000, whose join is stated nowhere (AU-1). */
const SOURCE = 'mediastore:asset:blake3-src0';
const TARGET = 'mediastore:asset:blake3-tgt0';

/** The two bases — one `ext:hf:…` anchored and Apache-2.0, one a community checkpoint. */
const AUDIO_BASE = 'refkb:model:audio-diffusion-open';
const VOICE_BASE = 'refkb:model:voice-convert-base';
/** The two outputs. */
const SFX_LORA = 'orchestrator:model:sfx-lora-v1';
const VOICE_MODEL = 'orchestrator:model:voice-convert-v1';
/** A `full` finetune's weights, which §5.3's export matrix has no row for (AU-6). */
const VOICE_WEIGHTS = 'provider:asset:blake3-vc9a11';

/**
 * Job B's granted ceiling, in `gpu-seconds` — koine's own number (§Setup).
 *
 * Job A's is this encoding's: the prose fixes a ceiling for Job B alone, so 240,000 is a
 * number chosen to make §7's mechanism observable on the row that walks almost clean, and
 * nothing is claimed about it beyond that the run priced inside it.
 */
const CEILING_B = 900_000;
const CEILING_A = 240_000;

export const AUDIO_MODALITIES: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:audio-modalities',
  title: 'The two audio modality rows, walked end to end (KFT §3.1, six open deltas)',
  timeout_ms: 120_000,
  participants: [
    {
      identity: GENERAL,
      planes: ['knowledge', 'media'],
      standin: { fixtures: AUDIO_GENERAL },
    },
    {
      identity: SPECIALIST,
      planes: ['knowledge', 'media'],
      standin: { fixtures: AUDIO_SPECIALIST },
    },
    { identity: MEDIASTORE, planes: ['media'], standin: { fixtures: AUDIO_MEDIASTORE } },
    { identity: REFKB, planes: ['entity', 'knowledge'], standin: { fixtures: AUDIO_REFKB } },
  ],

  steps: [
    // ---- Step 1 — Job A is expressible, and the media plane already carries it. ----
    {
      id: 'fetch-a-sound-effect',
      kind: 'fetch',
      title:
        'Step 1, held and it needed nothing minted — §2’s media input port literally ' +
        'advertises `audio/*` with `shape: training-set`, so an `audio/wav` asset routes to ' +
        'it with no change. `audio/wav` is IANA’s, not koine’s to mint, exactly as `video/mp4` is',
      participant: MEDIASTORE,
      asset: SFX,
    },
    {
      id: 'fetch-the-caption-records',
      kind: 'fetch',
      title:
        'Step 1 — the caption side has a home: §4.1’s FT-I bullet puts per-sample pairing on ' +
        '`dataset.records[]`, a row referencing both a KMI asset id AND its text, which is ' +
        'the caption↔asset shape Job A needs. The positional `header[]` gives the provider ' +
        'its axes before a byte moves (FT-O)',
      participant: MEDIASTORE,
      asset: CAPTIONS,
      after: ['fetch-a-sound-effect'],
    },
    {
      id: 'job-a',
      kind: 'invoke',
      title:
        'Steps 1 and 2 — the least exotic job the `text-to-audio` row admits, admitted. §4.2 ' +
        'enumerates ALL four carriers (two media assets, one records file, and the ' +
        'base-model entity’s own egress class, FT-B), all four read `exportable`, and the ' +
        'run may burst to the cloud backend its `compute.class` names',
      participant: GENERAL,
      capability: 'finetune.job-a',
      after: ['fetch-the-caption-records'],
      budget_units: CEILING_A,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.7.1',
            job: 'orchestrator:activity:ft-run.a1d0',
            base_model: AUDIO_BASE,
            modality: 'text-to-audio',
            method: 'lora',
            dataset: {
              media: [SFX, 'mediastore:asset:blake3-sfx2'],
              records: [CAPTIONS],
              header: [
                {
                  record: 'header',
                  datasetKind: 'captions',
                  egress: 'exportable',
                  license: 'CC-BY-4.0',
                  tier: 'curated',
                  recordCount: 24_000,
                },
              ],
            },
            hyperparams: { epochs: 8, lr: 0.0001, lora: { r: 32, alpha: 64 } },
            compute: { class: 'single-gpu-a100-80gb', egress: 'derived' },
            seed: 7,
          },
        },
      ],
    },
    {
      id: 'job-a-with-a-local-only-caption-row',
      kind: 'invoke',
      title:
        'Step 2, perturbed and still held — one caption row flipped to `local-only`. §4.1’s ' +
        'FT-N makes a records file’s egress the MOST RESTRICTIVE over its rows, so the file ' +
        'reads `local-only`, the run’s effective class follows, and §4.2’s fourth bullet ' +
        'forbids the cloud placement the manifest asked for. The refusal is a report, never ' +
        'a silent downgrade',
      participant: GENERAL,
      capability: 'finetune.job-a-local-only-caption',
      expect: 'reject',
      after: ['job-a'],
      budget_units: CEILING_A,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.7.1',
            base_model: AUDIO_BASE,
            modality: 'text-to-audio',
            method: 'lora',
            dataset: { media: [SFX], records: [CAPTIONS] },
            compute: { class: 'single-gpu-a100-80gb', egress: 'derived' },
          },
        },
      ],
    },

    // ---- Steps 2 & 3 — Job B, the row §3.1's sentence is actually about. ----
    {
      id: 'fetch-one-source-utterance',
      kind: 'fetch',
      title:
        'Step 2 — the source side of one of 6,000 pairs: a consented personal voice sample, ' +
        '`local-only`, which is what pins the whole run in-tier. The `personal` tier travels ' +
        'as a descriptive signal and is NOT read as a gate — FT-N’s rule holding on a corpus ' +
        'it was not written for',
      participant: MEDIASTORE,
      asset: SOURCE,
    },
    {
      id: 'fetch-one-target-utterance',
      kind: 'fetch',
      title:
        'Step 3 / AU-1, seen from the media plane — the target side of the SAME pair, and ' +
        '`exportable`. Which source goes with which target is stated in neither envelope, ' +
        'because `dataset.media[]` names the referenced corpora and not the training samples',
      participant: MEDIASTORE,
      asset: TARGET,
      after: ['fetch-one-source-utterance'],
    },
    {
      id: 'job-b',
      kind: 'invoke',
      title:
        'Step 2 — the case §3.1’s additivity sentence is actually about, and the gate works: ' +
        'both sides of every pair are `dataset.media[]` entries, §4.2’s *every media asset* ' +
        'reaches them, the `local-only` source side pins the run in-tier, and the specialist ' +
        'takes it. Its answer ALSO records that it read the pairing positionally — that half ' +
        'is AU-1 and is asserted by nothing',
      participant: SPECIALIST,
      capability: 'finetune.job-b',
      after: ['fetch-one-target-utterance'],
      budget_units: CEILING_B,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.7.1',
            job: 'orchestrator:activity:ft-run.b2e1',
            base_model: VOICE_BASE,
            modality: 'audio-to-audio',
            method: 'full',
            dataset: { media: [SOURCE, TARGET] },
            hyperparams: { epochs: 200, lr: 0.0002 },
            compute: { class: 'local-mps', egress: 'derived' },
            seed: 7,
          },
        },
      ],
    },
    {
      id: 'job-b-on-a-tier-with-no-accelerator',
      kind: 'invoke',
      title:
        'Step 2 / FT-J, held — flip Job B to a tier without the accelerator and admission ' +
        'fails WITH A REPORT rather than hanging or cloud-placing. Every finding in this leg ' +
        'is about making a fact expressible, never about what the gate does with one',
      participant: SPECIALIST,
      capability: 'finetune.job-b-tier-without-accelerator',
      expect: 'reject',
      after: ['job-b'],
      budget_units: CEILING_B,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.7.1',
            base_model: VOICE_BASE,
            modality: 'audio-to-audio',
            method: 'full',
            compute: { class: 'local-cpu-only', egress: 'derived' },
          },
        },
      ],
    },
    {
      id: 'job-b-with-the-pairing-in-hyperparams',
      kind: 'invoke',
      title:
        'Step 3, the one slot KFT has already ruled on — `hyperparams.pairing` is the ' +
        'permissive bag no normative clause reads (FT-S), and §3.4’s precedent refuses a ' +
        'gating ref carried there as `invalid`. The other four slots Step 3 tries are ' +
        'refusals KFT has NOT written, so they are not encoded as refusals here',
      participant: SPECIALIST,
      capability: 'finetune.job-b-pairing-in-hyperparams',
      expect: 'reject',
      after: ['job-b-on-a-tier-with-no-accelerator'],
      budget_units: CEILING_B,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.7.1',
            base_model: VOICE_BASE,
            modality: 'audio-to-audio',
            method: 'full',
            dataset: { media: [SOURCE, TARGET] },
            hyperparams: { epochs: 200, pairing: { stride: 2, roles: ['source', 'target'] } },
          },
        },
      ],
    },

    // ---- Step 5 — routing, and the refusal that cannot route. ----
    {
      id: 'job-b-sent-to-the-general-trainer',
      kind: 'invoke',
      title:
        'Step 5 — the general trainer advertises `text-to-audio` and not `audio-to-audio`. ' +
        '§8.1 gives the right grade with nothing minted: an in-enum modality outside THIS ' +
        'provider’s envelope is `out-of-envelope`, re-routable. What its `route_to[]` can ' +
        'name is AU-3 and is asserted by nothing',
      participant: GENERAL,
      capability: 'finetune.job-b-to-the-general-trainer',
      expect: 'reject',
      after: ['job-b-with-the-pairing-in-hyperparams'],
      budget_units: CEILING_B,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.7.1',
            base_model: VOICE_BASE,
            modality: 'audio-to-audio',
            method: 'full',
          },
        },
      ],
    },
    {
      id: 'a-modality-outside-the-enum',
      kind: 'invoke',
      title:
        'Step 5, the other half of the grade — an UNKNOWN token is `invalid` and terminal, ' +
        'not re-routable. Worth encoding because the distinction is what makes the audio ' +
        'refusal above re-routable at all, and because a provider-side string like ' +
        '*unknown-modality* is that provider’s own wording rather than a KFT `code`',
      participant: GENERAL,
      capability: 'finetune.unknown-modality',
      expect: 'reject',
      after: ['job-b-sent-to-the-general-trainer'],
      budget_units: CEILING_A,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: { kft_version: '0.7.1', modality: 'audio-to-midi', method: 'lora' },
        },
      ],
    },

    // ---- Step 6 — the budget prices a paired corpus twice (AU-4, encoded, unasserted). ----
    {
      id: 'job-b-estimated-from-its-members',
      kind: 'invoke',
      title:
        'Step 6 / AU-4, BROKE — §7 resolves cardinality because *"the arrays enumerate their ' +
        'members"*, and for a paired corpus 6,000 samples are 12,000 members. The estimate ' +
        'doubles and refuses `over-budget` a run that FITS, with a truthfully empty ' +
        '`route_to[]`. Nothing asserts this refusal: it is a wrong answer produced by a ' +
        'conformant reading, and asserting it would encode the defect as a requirement',
      participant: SPECIALIST,
      capability: 'finetune.job-b-estimated-by-members',
      expect: 'reject',
      after: ['a-modality-outside-the-enum'],
      budget_units: CEILING_B,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'finetune-job', dialect: 'grounding-only' },
          value: {
            kft_version: '0.7.1',
            base_model: VOICE_BASE,
            modality: 'audio-to-audio',
            method: 'full',
            dataset: { media: [SOURCE, TARGET] },
            estimate_at: 'admission',
          },
        },
      ],
    },

    // ---- Step 8 — what held, recorded so the fold stays narrow. ----
    {
      id: 'the-telemetry-stream',
      kind: 'subscribe',
      title:
        'Step 8, held — §6’s event carries `checkpoint` and `samples[]` as KMI asset ids, ' +
        'which are media-type agnostic: an audio preview clip rides `samples[]` exactly as ' +
        'an image grid does (FT-L), and `job+step` idempotency is untouched',
      participant: SPECIALIST,
      capability: 'finetune.stream',
      after: ['job-b-estimated-from-its-members'],
    },
    {
      id: 'fetch-the-voice-weights',
      kind: 'fetch',
      title:
        'Step 8, held — audio model weights are large bytes, so KMI assets under §5.3, with ' +
        '`media:derived_from` back to the base weights. No new artifact kind and no new ' +
        'media type: nothing in this leg is a missing model. Its `export_row: null` is AU-6 ' +
        'and is asserted by nothing',
      participant: SPECIALIST,
      asset: VOICE_WEIGHTS,
      after: ['the-telemetry-stream'],
      timeout_ms: 30_000,
    },
    {
      id: 'publish-the-voice-model',
      kind: 'invoke',
      title:
        'Step 8, held and the clause that matters most for a consented-voice corpus — §5.4 ' +
        'is modality-blind: the `local-only` source side binds the finetuned voice model and ' +
        'EVERY weight asset it generates, inheritance lands at PUBLICATION rather than at ' +
        'completion, and the model MUST NOT reach a cross-boundary registry or a Hub',
      participant: SPECIALIST,
      capability: 'registry.publish',
      expect: 'reject',
      after: ['fetch-the-voice-weights'],
      inputs: [{ port: { plane: 'entity', types: ['model'] }, ref: VOICE_MODEL }],
    },
    {
      id: 'lineage',
      kind: 'invoke',
      title:
        'Step 8, held — `registry/entity-types.tsv` refines a `model` entity by `modality` ' +
        'against `enums/modality.tsv` and both audio tokens are in that file, so a model ' +
        'entity for an audio base or a finetuned voice model is expressible with NO registry ' +
        'edit. The non-commercial community checkpoint is the ORDINARY base for this row',
      participant: REFKB,
      capability: 'resolve.lineage',
      after: ['publish-the-voice-model'],
      inputs: [
        {
          port: { plane: 'entity', types: ['ent'] },
          value: { of: [SFX_LORA, VOICE_MODEL], walk: 'based_on' },
        },
      ],
    },

    // ---- §5 assertions. Only what held, and only where a folded clause says it. ----
    {
      id: 'the-audio-corpus-reaches-a-training-port',
      kind: 'assert',
      title:
        'Step 1 — no plane, no artifact kind, no media type, no KCB verb, no port kind and ' +
        'no registry row moves for an audio job: a `finetune-job` still reaches weights. ' +
        'That a SECOND provider answers the same query indistinguishably is AU-3, which this ' +
        'predicate cannot see and does not claim to',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'finetune-job' },
        { plane: 'media', mediaType: 'application/vnd.koine.model+safetensors' },
      ],
    },
    {
      id: 'job-a-resolved-exportable',
      kind: 'assert',
      title:
        'Step 2 — §4.2’s first bullet takes the most restrictive class over ALL training ' +
        'data plus the base (FT-B); all four carriers read `exportable`, so the cloud ' +
        'placement is admitted rather than tolerated',
      predicate: 'tier_resolved',
      args: ['job-a', 'exportable'],
    },
    {
      id: 'the-caption-job-ran-inside-its-ceiling',
      kind: 'assert',
      title:
        'Step 1/§7 — the row that walks almost clean prices honestly: `dataset.records[]` ' +
        'carries the sample count, the estimate is taken from it, and the run sits inside ' +
        'the grant. Job B’s estimate does NOT (AU-4), which is the contrast',
      predicate: 'cost_within_ceiling',
      args: ['job-a', CEILING_A],
    },
    {
      id: 'the-cloud-placement-was-refused-not-downgraded',
      kind: 'assert',
      title:
        'Step 2 / FT-N — one `local-only` caption row makes the file `local-only` and the ' +
        'run with it. A gate that silently downgraded the placement would be choosing the ' +
        'operator’s egress for them',
      predicate: 'refused',
      args: ['job-a-with-a-local-only-caption-row'],
    },
    {
      id: 'job-b-resolved-in-tier',
      kind: 'assert',
      title:
        'Step 2 — the sentence §3.1 argued hardest for, and the gate half of it is TRUE: ' +
        'every media asset is enumerated, so the `local-only` source side of a paired corpus ' +
        'pins the whole run in-tier',
      predicate: 'tier_resolved',
      args: ['job-b', 'local-only'],
    },
    {
      id: 'the-unsatisfiable-pin-failed-loudly',
      kind: 'assert',
      title:
        'Step 2 / FT-J — an in-tier pin that cannot run the job is an admission failure with ' +
        'a report. Hang, silent cloud placement and silent downscope are all wrong answers',
      predicate: 'refused',
      args: ['job-b-on-a-tier-with-no-accelerator'],
    },
    {
      id: 'the-out-of-slot-pairing-was-refused',
      kind: 'assert',
      title:
        'Step 3 — AU-1’s only assertable half. §3.4 already refuses a gating fact smuggled ' +
        'through `hyperparams`, so the supervision cannot hide there while §4.1 has no row ' +
        'shape for it. Where the pairing DOES belong is the open delta',
      predicate: 'refused',
      args: ['job-b-with-the-pairing-in-hyperparams'],
    },
    {
      id: 'the-wrong-envelope-was-refused-as-re-routable',
      kind: 'assert',
      title:
        'Step 5 — §8.1’s vocabulary needed nothing minted for audio: an in-enum modality ' +
        'outside this provider’s envelope is `out-of-envelope` and re-routable',
      predicate: 'refused',
      args: ['job-b-sent-to-the-general-trainer'],
    },
    {
      id: 'the-unknown-token-was-refused-outright',
      kind: 'assert',
      title:
        'Step 5 — and an unknown token is `invalid`, terminal, with an empty route. The two ' +
        'grades are distinguishable, which is what the audio refusal above depends on',
      predicate: 'refused',
      args: ['a-modality-outside-the-enum'],
    },
    {
      id: 'the-weights-depict-no-world',
      kind: 'assert',
      title:
        'Step 8 — weights are generated, so KMI delta H requires the envelope to say `null` ' +
        'rather than to say nothing. Silence is what would let an audio run’s artifacts ' +
        'default into a world',
      predicate: 'source_world_is',
      args: [VOICE_WEIGHTS, null],
    },
    {
      id: 'the-weights-hang-off-the-voice-model',
      kind: 'assert',
      title:
        'Step 8 — weight-as-KMI-asset plus lineage composes for an audio model exactly as ' +
        'for a text or an image one (KINP §7.2)',
      predicate: 'asset_attaches_to',
      args: [VOICE_WEIGHTS, VOICE_MODEL],
    },
    {
      id: 'the-stream-reached-its-terminal-event',
      kind: 'assert',
      title:
        'Step 8 / FT-L — the telemetry stream runs to a terminal event with audio previews ' +
        'riding `samples[]`. What the previews SOUND like is what KCS 0.4.0 leaves open and ' +
        'is asserted by nothing here',
      predicate: 'completes',
      args: ['the-telemetry-stream'],
    },
    {
      id: 'the-local-only-voice-model-cannot-be-published',
      kind: 'assert',
      title:
        'Step 8 — §5.4’s inheritance is the clause that matters most for a consented-voice ' +
        'corpus, and it needed nothing: the model is refused at publication',
      predicate: 'refused',
      args: ['publish-the-voice-model'],
    },
    {
      id: 'the-voice-model-is-based-on-its-checkpoint',
      kind: 'assert',
      title:
        'Step 8 — lineage holds through a community checkpoint with no Hub coordinate, which ' +
        'is `audio-to-audio`’s ordinary base rather than its exotic one',
      predicate: 'based_on_exists',
      args: [VOICE_MODEL, VOICE_BASE],
    },
    {
      id: 'the-sfx-lora-is-based-on-its-anchored-base',
      kind: 'assert',
      title:
        'Step 8 / FT-G — and through an `ext:hf:…`-anchored base on the other row, so the ' +
        'lineage story is the same for both audio modalities',
      predicate: 'based_on_exists',
      args: [SFX_LORA, AUDIO_BASE],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title:
        'The leg itself: every step that was meant to succeed did, and every step that was ' +
        'meant to be refused was — over a corpus none of these gates was written for',
      predicate: 'always_completes',
    },
  ],
};
