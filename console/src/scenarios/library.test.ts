import { parseScenario, SPEC_VERSIONS } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { findScenario, SCENARIO_LIBRARY } from './library.ts';

/** The commons' own identity, plus the neutral sample cast. */
const SAMPLE_AUTHORITIES = ['agora', 'producer', 'processor', 'curator', 'consumer', 'external'];

/**
 * The KINP §3.4 **illustrative placeholder** namespaces, which koine's own worked examples
 * and every one of its pressure tests are cast from. §3.4 states in as many words that those
 * rows "are examples of what a registration looks like, not a reserved set. Substitute your
 * own" — so they are role names published in a contracts repo rather than any deployment's
 * cast, which is what makes them shippable in a public runtime.
 */
const KOINE_PLACEHOLDER_AUTHORITIES = [
  'worldsim',
  'analyzer',
  'refkb',
  'mediastore',
  'orchestrator',
  'provider',
  // The three `e2e-multi-authority.md` mints in its own §Setup, in the same illustrative
  // style: §3.4's table holds exactly one identity authority, one host and one media
  // producer, and a federation break-test needs a SECOND of each. They are role names in a
  // contracts repo like the six above, so the shippability argument is unchanged.
  'archivekb',
  'coordinator',
  'assetstore',
];

const NEUTRAL_AUTHORITIES = [...SAMPLE_AUTHORITIES, ...KOINE_PLACEHOLDER_AUTHORITIES];

describe('the scenario library', () => {
  it('offers every scenario the console ships', () => {
    expect(SCENARIO_LIBRARY.map((entry) => entry.scenario.id)).toEqual([
      'kcs:provider-router-roundtrip',
      'kcs:sample-pipeline',
      'kcs:worlds-to-fabric',
      'kcs:media-transform',
      'kcs:kmi-otio-roundtrip',
      'kcs:finetune',
      'kcs:finetune-multimodal',
      'kcs:producer-exhaust-finetune',
      'kcs:live-schema-mutation',
      'kcs:multi-authority',
      'kcs:resume-checkpoint',
      'kcs:subscription-firehose',
      'kcs:cross-owner-posture',
      'kcs:audio-modalities',
      'kcs:format-stress',
    ]);
  });

  it('casts every bundled scenario from the neutral authorities only', () => {
    // The commons is public; an operator's real conformance scenarios and their fixtures live
    // in that operator's private integration repo. What ships here is the agnostic KCS runner,
    // a sample proving it runs end to end, and koine's thirteen pressure tests in their own
    // contracts-repo placeholder cast — a bundled scenario naming a real deployment's
    // participant would put that deployment's cast back into a public runtime. Asserted as an
    // allow-list rather than a deny-list, so the check itself names nobody.
    for (const entry of SCENARIO_LIBRARY) {
      for (const participant of entry.scenario.participants ?? []) {
        expect(NEUTRAL_AUTHORITIES).toContain(participant.identity.split(':')[0]);
      }
    }
  });

  it('holds documents that parse, at the KCS version the commons is pinned to', () => {
    // A menu item that only fails when somebody clicks it is worse than no menu: the
    // library carries the documents themselves, so a scenario that stopped parsing is a
    // red gate here rather than a red run in front of an operator.
    for (const entry of SCENARIO_LIBRARY) {
      expect(parseScenario(entry.scenario).kcs_version).toBe(SPEC_VERSIONS.kcs);
    }
  });

  it('says what each one proves', () => {
    for (const entry of SCENARIO_LIBRARY) {
      expect(entry.summary.length).toBeGreaterThan(0);
    }
    expect(findScenario('kcs:sample-pipeline')?.scenario.participants).toHaveLength(3);
    // The koine encodings additionally cite the prose they replay (KCS §6), which is what
    // makes a menu item traceable back to the pressure test it came from.
    expect(findScenario('kcs:worlds-to-fabric')?.source).toBe(
      'koine/scenarios/e2e-worlds-to-fabric.md',
    );
  });

  it('knows nothing about a scenario it does not ship', () => {
    expect(findScenario('kcs:not-a-scenario')).toBeUndefined();
  });
});
