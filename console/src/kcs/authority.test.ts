/**
 * The authority-boundary extensions, held to the rule the whole vocabulary exists for:
 * **nothing contradicted it is not a pass.**
 *
 * `scenarios.test.ts` proves `kcs:multi-authority` replays green against its fixtures, which
 * proves the predicates *run*. It does not prove they would notice — a predicate that returns
 * `true` on an empty log would satisfy every green run in this tree and catch nothing. So each
 * of the four is exercised here in both directions, on a log built to break it, and the two
 * negative predicates (`copy_is_not_lineage`, `peer_entries_unreconciled`) get the harder
 * half: they must fail on **absence** rather than passing vacuously.
 */
import { createRegistry } from '@agora/registry';
import type { Json, ScenarioDocument } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { AUTHORITY_ASSERTIONS, AUTHORITY_NAMES, isAuthorityExtension } from './authority.ts';
import { evaluateAssertion, type AssertionContext } from './assertions.ts';
import { readFacts } from './facts.ts';
import { isExtension } from './extensions.ts';
import { ObservationLog } from './log.ts';
import type { StepOutcome } from './outcome.ts';

const ASSET = 'mediastore:asset:blake3-a1b2c3';

const SCENARIO: ScenarioDocument = {
  kcs_version: '0.3.0',
  id: 'kcs:test',
  title: 'test',
  participants: [{ identity: 'assetstore:agent:store' }],
  steps: [],
};

/** A context whose log carries one answer per named step, plus optional step outcomes. */
function observing(
  answers: Record<string, Json>,
  outcomes: Record<string, StepOutcome> = {},
): AssertionContext {
  const log = new ObservationLog(() => '2026-08-24T00:00:00.000Z');
  for (const [step, body] of Object.entries(answers)) {
    log.record({
      step,
      participant: 'assetstore:agent:store',
      direction: 'response',
      entities: [],
      detail: {},
      facts: readFacts(body),
    });
  }
  return {
    scenario: SCENARIO,
    outcomes: new Map(Object.entries(outcomes)),
    log,
    registry: createRegistry(),
  };
}

/** One KMI §2 envelope, as a store's answer carries it. */
function envelope(id: string): Json {
  return {
    assets: [
      {
        kmi_version: '0.3.4',
        id,
        media_type: 'audio/wav',
        bytes: 5292000,
        source_world: 'worldsim:world:alderforest',
        attaches_to: [],
      },
    ],
  };
}

/** One `find` answer carrying `count` entries for the same capability name. */
function merged(entries: { version: string; rank?: number }[]): Json {
  return {
    capabilities: entries.map((entry) => ({
      name: 'compose',
      version: entry.version,
      deprecated: false,
      ...(entry.rank === undefined ? {} : { rank: entry.rank }),
      inputs: [{ plane: 'knowledge', schema_id: 'blake3-b41c07' }],
      outputs: [{ plane: 'media', schema_id: 'blake3-2d9f88' }],
    })),
  };
}

/** A step that ran, was expected to be rejected, and was. */
function refusedStep(id: string): StepOutcome {
  return {
    id,
    kind: 'fetch',
    status: 'passed',
    expected: 'reject',
    refused: { status: 409, reason: 'verification failed' },
  } as StepOutcome;
}

const ok = (predicate: string, args: Json[], context: AssertionContext): boolean =>
  evaluateAssertion(predicate, args, context).ok;

describe('the authority-boundary vocabulary', () => {
  it('declares exactly the predicates KCS §5 provably cannot say (MA-11)', () => {
    // Four names, each carrying the koine finding it discharges. The map is the
    // documentation: a name added without a reason is a name nobody can justify to the spec
    // owner when the escape hatch is eventually folded back into KCS §5.
    expect(AUTHORITY_NAMES).toEqual([
      'asset_id_stable_across_holders',
      'replicated_bytes_verified',
      'copy_is_not_lineage',
      'peer_entries_unreconciled',
    ]);
    for (const name of AUTHORITY_NAMES) {
      expect(isAuthorityExtension(name)).toBe(true);
      // And they reach `assertions.ts` through the merged list, not just their own chapter —
      // a predicate declared in a chapter nobody merged is a predicate that reports pending.
      expect(isExtension(name)).toBe(true);
      expect(AUTHORITY_ASSERTIONS[name]).toMatch(/KMI §7\.1|KCB §3\.1/);
    }
    expect(isAuthorityExtension('firewall_holds')).toBe(false);
    expect(isAuthorityExtension('capability_digest_moved')).toBe(false);
  });
});

describe('asset_id_stable_across_holders (KMI §7.1a)', () => {
  it('holds when two holders serve the same bytes under the same id', () => {
    const context = observing({ origin: envelope(ASSET), replica: envelope(ASSET) });
    expect(ok('asset_id_stable_across_holders', [ASSET, 'origin', 'replica'], context)).toBe(true);
  });

  it('fails when the second holder re-minted, scoped or namespaced its copy', () => {
    // The second identity regime §7.1(a) forbids in terms. The requested id is simply absent
    // from the replica's answer, so this lands on the "one holder is not a federation" branch
    // — which is the correct read: nothing crossed under the id that was asked for.
    const context = observing({
      origin: envelope(ASSET),
      replica: envelope('assetstore:asset:blake3-a1b2c3'),
    });
    const verdict = evaluateAssertion(
      'asset_id_stable_across_holders',
      [ASSET, 'origin', 'replica'],
      context,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/replica observed no asset/);
  });

  it('fails rather than passing on a single holder — one store is not a federation', () => {
    const context = observing({ origin: envelope(ASSET) });
    expect(ok('asset_id_stable_across_holders', [ASSET, 'origin', 'replica'], context)).toBe(false);
  });
});

describe('replicated_bytes_verified (KMI §7.1c)', () => {
  it('holds when the mismatch was rejected and no id was minted for it', () => {
    const context = observing({ corrupted: {} }, { corrupted: refusedStep('corrupted') });
    expect(ok('replicated_bytes_verified', ['corrupted', ASSET], context)).toBe(true);
  });

  it('fails when the bytes were served instead of rejected', () => {
    const context = observing(
      { corrupted: envelope(ASSET) },
      { corrupted: { id: 'corrupted', kind: 'fetch', status: 'passed' } as StepOutcome },
    );
    const verdict = evaluateAssertion('replicated_bytes_verified', ['corrupted', ASSET], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/was not refused/);
  });

  it('fails when the receiver refused and then re-minted an id for what failed', () => {
    // The half worth having. "Reject" alone is satisfied by a store that quietly mints
    // `…:asset:blake3-<whatever-it-got>`, which is exactly what (c)'s last sentence forbids.
    const context = observing(
      { corrupted: envelope('assetstore:asset:blake3-31ff02') },
      { corrupted: refusedStep('corrupted') },
    );
    const verdict = evaluateAssertion('replicated_bytes_verified', ['corrupted', ASSET], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/forbids re-minting an id/);
  });
});

describe('copy_is_not_lineage (KMI §7.1d)', () => {
  it('holds when a replicated copy produced no §3 lineage edge', () => {
    const context = observing({ replica: envelope(ASSET) });
    expect(ok('copy_is_not_lineage', [ASSET], context)).toBe(true);
  });

  it('fails when the copy was recorded as derived from its original', () => {
    const context = observing({
      replica: {
        assets: [{ kmi_version: '0.3.4', id: ASSET, media_type: 'audio/wav', attaches_to: [] }],
        links: [
          {
            subject: ASSET,
            relation: 'media:derived_from',
            object: 'mediastore:asset:blake3-000000',
          },
        ],
      },
    });
    const verdict = evaluateAssertion('copy_is_not_lineage', [ASSET], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/recorded as a §3 lineage edge/);
  });

  it('fails on absence rather than passing vacuously', () => {
    // The way a negative predicate lies. No sighting of the asset at all means no copy was
    // observed crossing anything, so there is nothing this could be a regression guard on.
    const verdict = evaluateAssertion('copy_is_not_lineage', [ASSET], observing({}));
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no replicated copy to check/);
  });
});

describe('peer_entries_unreconciled (KCB §3.1d)', () => {
  it('holds when both authorities’ entries came back, ranked', () => {
    const context = observing({
      find: merged([
        { version: '2.1.0', rank: 0 },
        { version: '1.4.0', rank: 1 },
      ]),
    });
    expect(ok('peer_entries_unreconciled', ['find', 'compose'], context)).toBe(true);
  });

  it('fails when the registry silently picked one', () => {
    // One entry is precisely the silent reconciliation (d) forbids — and it is the failure
    // `capability_path_exists` cannot see, because a single route satisfies it perfectly.
    const context = observing({ find: merged([{ version: '2.1.0', rank: 0 }]) });
    const verdict = evaluateAssertion('peer_entries_unreconciled', ['find', 'compose'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/silent pick it forbids/);
  });

  it('fails when the merged answer was concatenated rather than ranked', () => {
    const context = observing({
      find: merged([{ version: '2.1.0', rank: 0 }, { version: '1.4.0' }]),
    });
    const verdict = evaluateAssertion('peer_entries_unreconciled', ['find', 'compose'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/carry no rank/);
  });
});
