/**
 * Stand-in fixtures for the encoded koine pressure tests (`../kcs/scenarios/`).
 *
 * Kept apart from `standins.ts`'s neutral sample cast for one reason: these belong to
 * documents whose source of truth is a file in *another repository*
 * (`koine/scenarios/*.md`). Grouping them here means the whole koine-derived surface —
 * twelve casts covering the thirteen encoded pressure tests (`kcs:kmi-otio-roundtrip` needs
 * none: it drives the translation engine, not a peer), their peers, their recorded
 * exchanges — is one directory a reader can diff against the prose, rather than a set of
 * entries interleaved with the commons' own sample.
 *
 * **A fold extends a recording; it does not add one.** Both DR-7/DR-8 extensions
 * (`kcs:live-schema-mutation` to KCB 0.5.x's F1–F13, `kcs:multi-authority` past the KINP
 * 0.4.0 / KMI 0.3.5 folds) added *fields* to the recordings already here — per-major
 * `binding`, `removal_version`, `license`/`egress`, the resolution and prefix-audit records —
 * because the fold changed what a conformant peer SAYS, not who is in the room. A new file
 * here would have meant a new participant, which would move the live-run evidence's
 * participant tallies; nothing in either extension did.
 *
 * **The cast is koine's, not a deployment's.** Every identity below is a KINP §3.4
 * *illustrative placeholder* — `worldsim` (world producer), `analyzer` (knowledge
 * producer), `refkb` (identity authority), `mediastore` (media producer), `orchestrator`
 * (control-plane host), `provider` (capability provider). §3.4 says in as many words that
 * those rows "are **examples of what a registration looks like**, not a reserved set.
 * Substitute your own." They are role names published in a contracts repo, which is why
 * they may ship in a public runtime where a real operator's participants may not.
 *
 * Fixtures are grouped **per scenario**, not one per peer: a stand-in is a recording of the
 * exchanges one scenario drives, and two scenarios ask the same peer different questions.
 * The identity is the peer's own either way, so adoption deletes a fixture rather than
 * rewriting a scenario.
 */
import worldsToFabricAnalyzer from './koine/worlds-to-fabric/analyzer.json' with { type: 'json' };
import worldsToFabricRefkb from './koine/worlds-to-fabric/refkb.json' with { type: 'json' };
import worldsToFabricWorldsim from './koine/worlds-to-fabric/worldsim.json' with { type: 'json' };
import mediaTransformAnalyzer from './koine/media-transform/analyzer.json' with { type: 'json' };
import mediaTransformMediastore from './koine/media-transform/mediastore.json' with { type: 'json' };
import mediaTransformWorldsim from './koine/media-transform/worldsim.json' with { type: 'json' };
import mediaTransformRefkb from './koine/media-transform/refkb.json' with { type: 'json' };
import finetuneTrainer from './koine/finetune/trainer.json' with { type: 'json' };
import finetuneRefkb from './koine/finetune/refkb.json' with { type: 'json' };
import finetuneAnalyzer from './koine/finetune/analyzer.json' with { type: 'json' };
import multimodalGeneral from './koine/finetune-multimodal/general-trainer.json' with { type: 'json' };
import multimodalSpecialist from './koine/finetune-multimodal/specialist-trainer.json' with { type: 'json' };
import multimodalAnalyzer from './koine/finetune-multimodal/analyzer.json' with { type: 'json' };
import exhaustMediastore from './koine/producer-exhaust-finetune/mediastore.json' with { type: 'json' };
import exhaustTrainer from './koine/producer-exhaust-finetune/trainer.json' with { type: 'json' };
import exhaustSpecialist from './koine/producer-exhaust-finetune/specialist-trainer.json' with { type: 'json' };
import mutationMediastore from './koine/live-schema-mutation/mediastore.json' with { type: 'json' };
import mutationAnalyzer from './koine/live-schema-mutation/analyzer.json' with { type: 'json' };
import mutationOrchestrator from './koine/live-schema-mutation/orchestrator.json' with { type: 'json' };
import mutationTrainer from './koine/live-schema-mutation/trainer.json' with { type: 'json' };
import stressAnalyzer from './koine/format-stress/analyzer.json' with { type: 'json' };
import multiAuthorityAnalyzer from './koine/multi-authority/analyzer.json' with { type: 'json' };
import multiAuthorityRefkb from './koine/multi-authority/refkb.json' with { type: 'json' };
import multiAuthorityArchivekb from './koine/multi-authority/archivekb.json' with { type: 'json' };
import multiAuthorityOrchestrator from './koine/multi-authority/orchestrator.json' with { type: 'json' };
import multiAuthorityMediastore from './koine/multi-authority/mediastore.json' with { type: 'json' };
import multiAuthorityAssetstore from './koine/multi-authority/assetstore.json' with { type: 'json' };
import stressMediastore from './koine/format-stress/mediastore.json' with { type: 'json' };
import resumeTrainer from './koine/resume-checkpoint/specialist-trainer.json' with { type: 'json' };
import resumeOrchestrator from './koine/resume-checkpoint/orchestrator.json' with { type: 'json' };
import resumeRefkb from './koine/resume-checkpoint/refkb.json' with { type: 'json' };
import resumeMediastore from './koine/resume-checkpoint/mediastore.json' with { type: 'json' };
import firehoseWorldsim from './koine/subscription-firehose/worldsim.json' with { type: 'json' };
import firehoseAnalyzer from './koine/subscription-firehose/analyzer.json' with { type: 'json' };
import firehoseMediastore from './koine/subscription-firehose/mediastore.json' with { type: 'json' };
import firehoseRefkb from './koine/subscription-firehose/refkb.json' with { type: 'json' };
import postureWorldsim from './koine/cross-owner-posture/worldsim.json' with { type: 'json' };
import postureAnalyzer from './koine/cross-owner-posture/analyzer.json' with { type: 'json' };
import postureTrainer from './koine/cross-owner-posture/trainer-local.json' with { type: 'json' };
import postureMediastore from './koine/cross-owner-posture/mediastore.json' with { type: 'json' };
import audioGeneral from './koine/audio-modalities/general-trainer.json' with { type: 'json' };
import audioSpecialist from './koine/audio-modalities/specialist-trainer.json' with { type: 'json' };
import audioMediastore from './koine/audio-modalities/mediastore.json' with { type: 'json' };
import audioRefkb from './koine/audio-modalities/refkb.json' with { type: 'json' };

/** `kcs:worlds-to-fabric` — `koine/scenarios/e2e-worlds-to-fabric.md`. */
export const WORLDS_TO_FABRIC_WORLDSIM = 'fixtures/koine/worlds-to-fabric/worldsim.json';
export const WORLDS_TO_FABRIC_ANALYZER = 'fixtures/koine/worlds-to-fabric/analyzer.json';
export const WORLDS_TO_FABRIC_REFKB = 'fixtures/koine/worlds-to-fabric/refkb.json';

/** `kcs:media-transform` — `koine/scenarios/e2e-media-transform.md`. */
export const MEDIA_TRANSFORM_WORLDSIM = 'fixtures/koine/media-transform/worldsim.json';
export const MEDIA_TRANSFORM_ANALYZER = 'fixtures/koine/media-transform/analyzer.json';
export const MEDIA_TRANSFORM_MEDIASTORE = 'fixtures/koine/media-transform/mediastore.json';
export const MEDIA_TRANSFORM_REFKB = 'fixtures/koine/media-transform/refkb.json';

/** `kcs:finetune` — `koine/scenarios/e2e-finetune.md`. */
export const FINETUNE_TRAINER = 'fixtures/koine/finetune/trainer.json';
export const FINETUNE_REFKB = 'fixtures/koine/finetune/refkb.json';
export const FINETUNE_ANALYZER = 'fixtures/koine/finetune/analyzer.json';

/** `kcs:finetune-multimodal` — `koine/scenarios/e2e-finetune-multimodal.md`. */
export const MULTIMODAL_GENERAL = 'fixtures/koine/finetune-multimodal/general-trainer.json';
export const MULTIMODAL_SPECIALIST = 'fixtures/koine/finetune-multimodal/specialist-trainer.json';
export const MULTIMODAL_ANALYZER = 'fixtures/koine/finetune-multimodal/analyzer.json';

/** `kcs:producer-exhaust-finetune` — `koine/scenarios/e2e-producer-exhaust-finetune.md`. */
export const EXHAUST_MEDIASTORE = 'fixtures/koine/producer-exhaust-finetune/mediastore.json';
export const EXHAUST_TRAINER = 'fixtures/koine/producer-exhaust-finetune/trainer.json';
export const EXHAUST_SPECIALIST =
  'fixtures/koine/producer-exhaust-finetune/specialist-trainer.json';

/** `kcs:live-schema-mutation` — `koine/scenarios/e2e-live-schema-mutation.md`. */
export const MUTATION_MEDIASTORE = 'fixtures/koine/live-schema-mutation/mediastore.json';
export const MUTATION_ANALYZER = 'fixtures/koine/live-schema-mutation/analyzer.json';
export const MUTATION_ORCHESTRATOR = 'fixtures/koine/live-schema-mutation/orchestrator.json';
export const MUTATION_TRAINER = 'fixtures/koine/live-schema-mutation/trainer.json';

/** `kcs:format-stress` — `koine/scenarios/kcs-format-stress.md`. */
export const FORMAT_STRESS_ANALYZER = 'fixtures/koine/format-stress/analyzer.json';
export const FORMAT_STRESS_MEDIASTORE = 'fixtures/koine/format-stress/mediastore.json';

/**
 * `kcs:multi-authority` — `koine/scenarios/e2e-multi-authority.md`.
 *
 * The one cast that spans **two** authority domains, so it mints the three placeholder
 * namespaces KINP §3.4's table does not carry — `archivekb` (a second identity authority),
 * `coordinator` (a second control-plane host, seen only as an issuer inside other peers'
 * answers) and `assetstore` (a second media producer). §3.4 says its rows are "examples of
 * what a registration looks like, not a reserved set", and the prose's own §Setup mints them
 * the same way: the existing set contains exactly one of each authority role, which is the
 * first small sign of what that pass goes on to find.
 */
export const MULTI_AUTHORITY_ANALYZER = 'fixtures/koine/multi-authority/analyzer.json';
export const MULTI_AUTHORITY_REFKB = 'fixtures/koine/multi-authority/refkb.json';
export const MULTI_AUTHORITY_ARCHIVEKB = 'fixtures/koine/multi-authority/archivekb.json';
export const MULTI_AUTHORITY_ORCHESTRATOR = 'fixtures/koine/multi-authority/orchestrator.json';
export const MULTI_AUTHORITY_MEDIASTORE = 'fixtures/koine/multi-authority/mediastore.json';
export const MULTI_AUTHORITY_ASSETSTORE = 'fixtures/koine/multi-authority/assetstore.json';

/**
 * `kcs:resume-checkpoint` — `koine/scenarios/kft-resume-checkpoint.md`.
 *
 * The three casts below are the first koine added *after* the encoding set was frozen at
 * nine (koine's own DR-11/DR-12/DR-13 are the record), so their fixtures are recordings of
 * providers that implement the folds those legs forced — KFT §3.4 here, KCB §4.2 and §4.3
 * below — rather than of the 0.5.0/0.4.6 peers the prose broke against.
 */
export const RESUME_TRAINER = 'fixtures/koine/resume-checkpoint/specialist-trainer.json';
export const RESUME_ORCHESTRATOR = 'fixtures/koine/resume-checkpoint/orchestrator.json';
export const RESUME_REFKB = 'fixtures/koine/resume-checkpoint/refkb.json';
export const RESUME_MEDIASTORE = 'fixtures/koine/resume-checkpoint/mediastore.json';

/** `kcs:subscription-firehose` — `koine/scenarios/kcb-subscription-firehose.md`. */
export const FIREHOSE_WORLDSIM = 'fixtures/koine/subscription-firehose/worldsim.json';
export const FIREHOSE_ANALYZER = 'fixtures/koine/subscription-firehose/analyzer.json';
export const FIREHOSE_MEDIASTORE = 'fixtures/koine/subscription-firehose/mediastore.json';
export const FIREHOSE_REFKB = 'fixtures/koine/subscription-firehose/refkb.json';

/** `kcs:cross-owner-posture` — `koine/scenarios/kcb-cross-owner-posture.md`. */
export const POSTURE_WORLDSIM = 'fixtures/koine/cross-owner-posture/worldsim.json';
export const POSTURE_ANALYZER = 'fixtures/koine/cross-owner-posture/analyzer.json';
export const POSTURE_TRAINER = 'fixtures/koine/cross-owner-posture/trainer-local.json';
export const POSTURE_MEDIASTORE = 'fixtures/koine/cross-owner-posture/mediastore.json';

/**
 * `kcs:audio-modalities` — `koine/scenarios/kft-audio-modalities.md`.
 *
 * The thirteenth prose pass, and the first whose encoding koine filed as **missing** rather
 * than as late: DR-14 is the record that this directory held twelve casts while
 * `koine/scenarios/` held thirteen documents, and that the count gate would stay red until
 * one landed. So this cast is here for a *scenario* that was added, which is the one case the
 * rule at the top of this file does not cover — a fold extends a recording, and a new pressure
 * test brings its own.
 *
 * Four peers rather than koine's five: `orchestrator` issues the grant and hosts the registry
 * in the prose, and no step of this leg observes it (the ceiling rides `budget_units`, and the
 * §5.4 publication refusal is answered by the provider that would have pushed).
 */
export const AUDIO_GENERAL = 'fixtures/koine/audio-modalities/general-trainer.json';
export const AUDIO_SPECIALIST = 'fixtures/koine/audio-modalities/specialist-trainer.json';
export const AUDIO_MEDIASTORE = 'fixtures/koine/audio-modalities/mediastore.json';
export const AUDIO_REFKB = 'fixtures/koine/audio-modalities/refkb.json';

/** Every koine-derived fixture, by the path its scenario names it at. */
export const KOINE_FIXTURES: Record<string, unknown> = {
  [WORLDS_TO_FABRIC_WORLDSIM]: worldsToFabricWorldsim,
  [WORLDS_TO_FABRIC_ANALYZER]: worldsToFabricAnalyzer,
  [WORLDS_TO_FABRIC_REFKB]: worldsToFabricRefkb,
  [MEDIA_TRANSFORM_WORLDSIM]: mediaTransformWorldsim,
  [MEDIA_TRANSFORM_ANALYZER]: mediaTransformAnalyzer,
  [MEDIA_TRANSFORM_MEDIASTORE]: mediaTransformMediastore,
  [MEDIA_TRANSFORM_REFKB]: mediaTransformRefkb,
  [FINETUNE_TRAINER]: finetuneTrainer,
  [FINETUNE_REFKB]: finetuneRefkb,
  [FINETUNE_ANALYZER]: finetuneAnalyzer,
  [MULTIMODAL_GENERAL]: multimodalGeneral,
  [MULTIMODAL_SPECIALIST]: multimodalSpecialist,
  [MULTIMODAL_ANALYZER]: multimodalAnalyzer,
  [EXHAUST_MEDIASTORE]: exhaustMediastore,
  [EXHAUST_TRAINER]: exhaustTrainer,
  [EXHAUST_SPECIALIST]: exhaustSpecialist,
  [MUTATION_MEDIASTORE]: mutationMediastore,
  [MUTATION_ANALYZER]: mutationAnalyzer,
  [MUTATION_ORCHESTRATOR]: mutationOrchestrator,
  [MUTATION_TRAINER]: mutationTrainer,
  [FORMAT_STRESS_ANALYZER]: stressAnalyzer,
  [FORMAT_STRESS_MEDIASTORE]: stressMediastore,
  [MULTI_AUTHORITY_ANALYZER]: multiAuthorityAnalyzer,
  [MULTI_AUTHORITY_REFKB]: multiAuthorityRefkb,
  [MULTI_AUTHORITY_ARCHIVEKB]: multiAuthorityArchivekb,
  [MULTI_AUTHORITY_ORCHESTRATOR]: multiAuthorityOrchestrator,
  [MULTI_AUTHORITY_MEDIASTORE]: multiAuthorityMediastore,
  [MULTI_AUTHORITY_ASSETSTORE]: multiAuthorityAssetstore,
  [RESUME_TRAINER]: resumeTrainer,
  [RESUME_ORCHESTRATOR]: resumeOrchestrator,
  [RESUME_REFKB]: resumeRefkb,
  [RESUME_MEDIASTORE]: resumeMediastore,
  [FIREHOSE_WORLDSIM]: firehoseWorldsim,
  [FIREHOSE_ANALYZER]: firehoseAnalyzer,
  [FIREHOSE_MEDIASTORE]: firehoseMediastore,
  [FIREHOSE_REFKB]: firehoseRefkb,
  [POSTURE_WORLDSIM]: postureWorldsim,
  [POSTURE_ANALYZER]: postureAnalyzer,
  [POSTURE_TRAINER]: postureTrainer,
  [POSTURE_MEDIASTORE]: postureMediastore,
  [AUDIO_GENERAL]: audioGeneral,
  [AUDIO_SPECIALIST]: audioSpecialist,
  [AUDIO_MEDIASTORE]: audioMediastore,
  [AUDIO_REFKB]: audioRefkb,
};
