import { createRegistry } from '@agora/registry';
import type { Json, ScenarioDocument } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { evaluateAssertion, type AssertionContext } from './assertions.ts';
import { readFacts } from './facts.ts';
import { ObservationLog } from './log.ts';
import { EXTENSION_ASSERTIONS, EXTENSION_NAMES, isExtension } from './versioning.ts';

const SCENARIO: ScenarioDocument = {
  kcs_version: '0.2.0',
  id: 'kcs:test',
  title: 'test',
  participants: [{ identity: 'mediastore:agent:composer' }],
  steps: [],
};

/** A context whose log carries one `describe` answer per named step. */
function observing(answers: Record<string, Json>): AssertionContext {
  const log = new ObservationLog(() => '2026-08-19T00:00:00.000Z');
  for (const [step, body] of Object.entries(answers)) {
    log.record({
      step,
      participant: 'mediastore:agent:composer',
      direction: 'response',
      entities: [],
      detail: {},
      facts: readFacts(body),
    });
  }
  return { scenario: SCENARIO, outcomes: new Map(), log, registry: createRegistry() };
}

/** One `capabilities` answer, as a provider's card carries it (KCB §2/§7). */
function card(
  entries: {
    version: string;
    inputDigest?: string;
    outputDigest?: string;
    cost?: number;
    deprecated?: boolean;
    removed_at?: string;
    rank?: number;
  }[],
): Json {
  return {
    capabilities: entries.map((entry) => ({
      name: 'compose',
      version: entry.version,
      deprecated: entry.deprecated ?? false,
      ...(entry.removed_at === undefined ? {} : { removed_at: entry.removed_at }),
      ...(entry.rank === undefined ? {} : { rank: entry.rank }),
      inputs: [{ plane: 'knowledge', shape: 'mood-descriptor', schema_id: entry.inputDigest ?? 'sha256-aaa' }],
      outputs: [{ plane: 'media', media_types: ['audio/wav'], schema_id: entry.outputDigest ?? 'sha256-bbb' }],
      cost: { est_units: entry.cost ?? 1200 },
    })),
  };
}

const ok = (predicate: string, args: Json[], context: AssertionContext): boolean =>
  evaluateAssertion(predicate, args, context).ok;

describe('the console extension vocabulary', () => {
  it('declares exactly the predicates KCS §5 provably cannot say (V-8)', () => {
    // Five names, each carrying the koine finding it discharges. The map is the
    // documentation: a name added without a reason is a name nobody can justify to the spec
    // owner when the escape hatch is eventually folded back into KCS §5.
    expect(EXTENSION_NAMES).toEqual([
      'capability_digest_stable',
      'capability_digest_moved',
      'silent_mutation_detected',
      'successor_offered_beside',
      'deprecation_visible',
    ]);
    for (const name of EXTENSION_NAMES) {
      expect(isExtension(name)).toBe(true);
      expect(EXTENSION_ASSERTIONS[name]).toMatch(/KCB §7/);
    }
    expect(isExtension('firewall_holds')).toBe(false);
  });
});

describe('capability_digest_stable / _moved', () => {
  const context = observing({
    before: card([{ version: '1.3.0', cost: 1200 }]),
    repriced: card([{ version: '1.4.0', cost: 4000 }]),
    edited: card([{ version: '1.4.0', outputDigest: 'sha256-ccc', cost: 4000 }]),
  });

  it('reads a re-price as stable — cost is outside the digest (§7.1)', () => {
    expect(ok('capability_digest_stable', ['compose', 'before', 'repriced'], context)).toBe(true);
    expect(ok('capability_digest_moved', ['compose', 'before', 'repriced'], context)).toBe(false);
  });

  it('reads a shape edit as moved', () => {
    expect(ok('capability_digest_moved', ['compose', 'repriced', 'edited'], context)).toBe(true);
    expect(ok('capability_digest_stable', ['compose', 'repriced', 'edited'], context)).toBe(false);
  });

  it('fails rather than guessing when a side was never observed', () => {
    // "Nothing contradicted it" is the failure mode the whole vocabulary exists to prevent,
    // and an extension is held to it exactly as §5 is.
    const verdict = evaluateAssertion(
      'capability_digest_stable',
      ['compose', 'before', 'never-ran'],
      context,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no declaration of compose was observed in never-ran/);
  });

  it('fails rather than guessing when a step declared the name twice', () => {
    const dual = observing({
      before: card([{ version: '1.3.0' }]),
      window: card([{ version: '1.4.0' }, { version: '2.0.0' }]),
    });
    expect(
      evaluateAssertion('capability_digest_moved', ['compose', 'before', 'window'], dual).detail,
    ).toMatch(/observed 2 declarations of compose/);
  });
});

describe('silent_mutation_detected', () => {
  it('fires only when the digests moved AND the version did not', () => {
    const context = observing({
      base: card([{ version: '1.4.0' }]),
      unbumped: card([{ version: '1.4.0', outputDigest: 'sha256-ccc' }]),
      bumped: card([{ version: '2.0.0', outputDigest: 'sha256-ccc' }]),
      identical: card([{ version: '1.4.0' }]),
    });
    expect(ok('silent_mutation_detected', ['compose', 'base', 'unbumped'], context)).toBe(true);
    // An honest bump is a declared change, not a silent one.
    expect(ok('silent_mutation_detected', ['compose', 'base', 'bumped'], context)).toBe(false);
    // And an unchanged card is Step 3's re-price, with nothing to catch.
    expect(ok('silent_mutation_detected', ['compose', 'base', 'identical'], context)).toBe(false);
  });
});

describe('successor_offered_beside', () => {
  it('needs both majors in ONE answer, with the successor ranked first', () => {
    const together = observing({
      window: card([
        { version: '2.0.0', rank: 0 },
        { version: '1.4.0', rank: 1, deprecated: true, removed_at: '2.1.0' },
      ]),
    });
    expect(ok('successor_offered_beside', ['compose', '1.4.0', '2.0.0'], together)).toBe(true);
  });

  it('fails when the predecessor is ranked above its successor (§7.3d)', () => {
    const misranked = observing({
      window: card([
        { version: '2.0.0', rank: 1 },
        { version: '1.4.0', rank: 0, deprecated: true, removed_at: '2.1.0' },
      ]),
    });
    expect(ok('successor_offered_beside', ['compose', '1.4.0', '2.0.0'], misranked)).toBe(false);
  });

  it('fails when the two majors were never offered together', () => {
    // Serving one at a time is the dual-serving window not happening — which is exactly what
    // §7.2 mandates against, and it must not read as a pass because both versions were seen.
    const apart = observing({
      old: card([{ version: '1.4.0', rank: 0 }]),
      new: card([{ version: '2.0.0', rank: 0 }]),
    });
    const verdict = evaluateAssertion(
      'successor_offered_beside',
      ['compose', '1.4.0', '2.0.0'],
      apart,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/dual-serving window was never observed/);
  });
});

describe('deprecation_visible', () => {
  it('needs the entry returned, marked, dated and ranked below its successor', () => {
    const window = observing({
      window: card([
        { version: '2.0.0', rank: 0 },
        { version: '1.4.0', rank: 1, deprecated: true, removed_at: '2.1.0' },
      ]),
    });
    expect(ok('deprecation_visible', ['compose', '1.4.0'], window)).toBe(true);
  });

  it('fails on an entry that vanished — Step 10’s failure a window early', () => {
    const gone = observing({ window: card([{ version: '2.0.0', rank: 0 }]) });
    const verdict = evaluateAssertion('deprecation_visible', ['compose', '1.4.0'], gone);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/was not returned at all/);
  });

  it('fails on an entry returned unmarked', () => {
    const unmarked = observing({
      window: card([
        { version: '2.0.0', rank: 0 },
        { version: '1.4.0', rank: 1 },
      ]),
    });
    expect(
      evaluateAssertion('deprecation_visible', ['compose', '1.4.0'], unmarked).detail,
    ).toMatch(/returned unmarked/);
  });

  it('fails on a marking with no removal version (§7.3a)', () => {
    const undated = observing({
      window: card([
        { version: '2.0.0', rank: 0 },
        { version: '1.4.0', rank: 1, deprecated: true },
      ]),
    });
    expect(
      evaluateAssertion('deprecation_visible', ['compose', '1.4.0'], undated).detail,
    ).toMatch(/states no removal version/);
  });
});
