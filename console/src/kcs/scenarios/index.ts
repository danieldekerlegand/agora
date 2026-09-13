/**
 * The encoded koine pressure tests — every one of them, in one list.
 *
 * ## Why this list is the artifact
 *
 * `koine/scenarios/` holds thirteen hand-written pressure tests. Each is a story a person
 * walked, marking what *held* and what *broke*, and each break became a numbered delta that
 * had to be folded into a spec before that spec could be promoted. They are the gate — but
 * until now they were **prose**: nothing replayed them, so nothing caught the day one
 * stopped being true.
 *
 * Under koine's ratification gate a hand-walked pass earns `draft → candidate`, and
 * `candidate → ratified` requires the **machine-replayable KCS encoding** of that pass. Per
 * ADR-0001 koine holds the format and the prose; a runtime commons holds the console that
 * replays a document. This directory is that half, and this list is what makes the count
 * checkable rather than asserted: `coverage.test.ts` reads koine's own `scenarios/` beside
 * this checkout and fails when a prose scenario has no encoding here.
 *
 * ## The rules the encodings are held to
 *
 * 1. **koine is the source of truth, and is never edited from here.** Each entry names the
 *    prose document it replays; the encoding cites it and does not replace it.
 * 2. **KCS 0.2.0 by reference, not by local re-definition.** The document shape comes from
 *    `@agora/schemas`'s `parseScenario`, the observation model from `../runner.ts`, and the
 *    assertion vocabulary from `../assertions.ts` — which is a citation of §5, closed at
 *    seventeen names.
 * 3. **Extension where a scenario needs what §5 cannot say, never replacement.** Two
 *    scenarios needed it — `kcs:live-schema-mutation`, whose own finding V-8 is the record
 *    that KCS §5's control-plane group predates KCB §7, and `kcs:multi-authority`, whose
 *    MA-11 is the record that every §5 predicate was written for a fabric with one holder of
 *    each authority role. The five predicates the first uses
 *    live in `../versioning.ts`, and the four an *authority boundary* needs — MA-11, the
 *    same finding one spec later — in `../authority.ts`. Both are declared as console
 *    extensions and reported as such; `../extensions.ts` is what merges them into one list.
 * 4. **A summary is not an encoding.** Where a pass's load-bearing property is a *refusal* —
 *    an egress gate, a spend ceiling, a grant boundary — it is encoded as an `expect:
 *    reject` step with a `refused` assertion, because a gate that has never refused anything
 *    is a number in a manifest.
 */
import type { ScenarioDocument } from '@agora/schemas';

import { AUDIO_MODALITIES } from './audio-modalities.ts';
import { CROSS_OWNER_POSTURE } from './cross-owner-posture.ts';
import { FINETUNE } from './finetune.ts';
import { FINETUNE_MULTIMODAL } from './finetune-multimodal.ts';
import { FORMAT_STRESS } from './format-stress.ts';
import { LIVE_SCHEMA_MUTATION } from './live-schema-mutation.ts';
import { KMI_OTIO_ROUNDTRIP } from './kmi-otio-roundtrip.ts';
import { MEDIA_TRANSFORM } from './media-transform.ts';
import { MULTI_AUTHORITY } from './multi-authority.ts';
import { PRODUCER_EXHAUST_FINETUNE } from './producer-exhaust-finetune.ts';
import { RESUME_CHECKPOINT } from './resume-checkpoint.ts';
import { SUBSCRIPTION_FIREHOSE } from './subscription-firehose.ts';
import { WORLDS_TO_FABRIC } from './worlds-to-fabric.ts';

export interface EncodedScenario {
  /**
   * The koine-relative path of the prose this replays (KCS §6).
   *
   * A path rather than a title, because it is what the coverage gate compares against: the
   * set of `koine/scenarios/*.md` minus its README must be exactly the set of `source`s
   * below, so a scenario koine adds shows up here as a failing gate rather than as an
   * encoding nobody noticed was missing.
   */
  source: string;
  scenario: ScenarioDocument;
  /** One line: the property the pass exists to prove. */
  summary: string;
  /** The spec the pressure test is a gate on, by koine's short name. */
  gates: string;
}

export const KOINE_SCENARIOS: readonly EncodedScenario[] = [
  {
    source: 'scenarios/e2e-worlds-to-fabric.md',
    scenario: WORLDS_TO_FABRIC,
    gates: 'KINP (+ KGP re-validation)',
    summary:
      'The identity firewall: fiction stays out of consensus reality across the ' +
      'media→knowledge bridge, and the two remain queryable together.',
  },
  {
    source: 'scenarios/e2e-media-transform.md',
    scenario: MEDIA_TRANSFORM,
    gates: 'KCB + KMI',
    summary:
      'Any-to-any across four participants: a cross-plane path, a CAS byte-fetch, a spend ' +
      'ceiling that refuses, and a composite whose analysis lands in its constituent’s world.',
  },
  {
    source: 'scenarios/kmi-otio-roundtrip.md',
    scenario: KMI_OTIO_ROUNDTRIP,
    gates: 'KMI',
    summary: 'An OTIO media exchange round-trips through the KMI media plane without reinterpretation.',
  },
  {
    source: 'scenarios/e2e-finetune.md',
    scenario: FINETUNE,
    gates: 'KFT (first pass)',
    summary:
      'One local-only record keeps a whole run off rented compute — and the gate follows the ' +
      'output model into the registry and the eval path.',
  },
  {
    source: 'scenarios/e2e-finetune-multimodal.md',
    scenario: FINETUNE_MULTIMODAL,
    gates: 'KFT (second pass)',
    summary:
      'Fully-multimodal finetunes compose on the ratified planes with no new plane, across a ' +
      'general provider and a specialist.',
  },
  {
    source: 'scenarios/e2e-producer-exhaust-finetune.md',
    scenario: PRODUCER_EXHAUST_FINETUNE,
    gates: 'KFT (third pass)',
    summary:
      'A producing application’s own exhaust is admissible: the descriptor answers the gate’s ' +
      'question before the bytes move.',
  },
  {
    source: 'scenarios/e2e-live-schema-mutation.md',
    scenario: LIVE_SCHEMA_MUTATION,
    gates: 'KCB §7',
    summary:
      'A capability mutates under a live subscriber: the digest catches the unbumped edit, ' +
      'the successor is served beside its predecessor, and the v1 grant never reaches v2.',
  },
  {
    source: 'scenarios/e2e-multi-authority.md',
    scenario: MULTI_AUTHORITY,
    gates: 'KINP §11.1 + KCB §3.1 + KMI §7.1 (ADR-0012)',
    summary:
      'Two independent authority domains compose into one fabric: offline-first minting ' +
      'survives both authorities going dark, and asset identity is byte-stable across stores.',
  },
  {
    source: 'scenarios/kft-resume-checkpoint.md',
    scenario: RESUME_CHECKPOINT,
    gates: 'KFT §3.4 (fourth pass)',
    summary:
      'An interrupted run resumes: the checkpoint has a slot, the gate reads it, the ' +
      'continuation is a new activity, and the estimate prices only the remainder.',
  },
  {
    source: 'scenarios/kcb-subscription-firehose.md',
    scenario: SUBSCRIPTION_FIREHOSE,
    gates: 'KCB §4.2',
    summary:
      'A subscriber sees the volume before it binds, meters delivery, and slows the stream ' +
      'losslessly on the binding’s own axis — with the host nowhere on the path.',
  },
  {
    source: 'scenarios/kcb-cross-owner-posture.md',
    scenario: CROSS_OWNER_POSTURE,
    gates: 'KCB §4.3 (ADR-0013)',
    summary:
      'Two owners’ autonomy postures intersect: the irreversible capability is declared, ' +
      'refused before dispatch, and the delegated leg cannot widen what it was invoked under.',
  },
  {
    source: 'scenarios/kft-audio-modalities.md',
    scenario: AUDIO_MODALITIES,
    gates: 'KFT §3.1 (fifth pass)',
    summary:
      'The two audio rows are exercised and are not clean: the gates hold on a corpus none ' +
      'of them was written for, and the sentences about them do not.',
  },
  {
    source: 'scenarios/kcs-format-stress.md',
    scenario: FORMAT_STRESS,
    gates: 'KCS',
    summary:
      'The format’s own four deltas — bindings, stand-ins, expected rejections, timeouts — ' +
      'exercised one mechanism at a time.',
  },
];

/** The encoding of one koine prose document, or `undefined`. */
export function encodingOf(source: string): EncodedScenario | undefined {
  return KOINE_SCENARIOS.find((entry) => entry.source === source);
}

export {
  AUDIO_MODALITIES,
  CROSS_OWNER_POSTURE,
  FINETUNE,
  FINETUNE_MULTIMODAL,
  FORMAT_STRESS,
  KMI_OTIO_ROUNDTRIP,
  LIVE_SCHEMA_MUTATION,
  MEDIA_TRANSFORM,
  MULTI_AUTHORITY,
  PRODUCER_EXHAUST_FINETUNE,
  RESUME_CHECKPOINT,
  SUBSCRIPTION_FIREHOSE,
  WORLDS_TO_FABRIC,
};
