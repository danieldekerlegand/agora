/**
 * Stand-in fixtures for the encoded koine pressure tests (`../kcs/scenarios/`).
 *
 * Kept apart from `standins.ts`'s neutral sample cast for one reason: these belong to
 * documents whose source of truth is a file in *another repository*
 * (`koine/scenarios/*.md`). Grouping them here means the whole koine-derived surface —
 * seven scenarios, their peers, their recorded exchanges — is one directory a reader can
 * diff against the prose, rather than a set of entries interleaved with the commons' own
 * sample.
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
import stressMediastore from './koine/format-stress/mediastore.json' with { type: 'json' };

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
};
