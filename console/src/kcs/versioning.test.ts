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
    // Seventeen names, each carrying the koine finding it discharges. The map is the
    // documentation: a name added without a reason is a name nobody can justify to the spec
    // owner when the escape hatch is eventually folded back into KCS §5.
    //
    // The first five are V-8's own, measured against KCB 0.4.x. The twelve after them are
    // what the FOLD cost: koine's § *Conformance case* lists thirteen things a replay must
    // now observe (F1-F13) and says a re-run of the unextended document would say nothing
    // about §2.4, §4.4, §7.1 step 5 or §7.3g. That is V-8's number re-measured after the
    // fold, in the direction V-8 predicted — a folded clause asserts more than an unfolded
    // one — and it is filed as evidence for KCS §7 open question 1, never as a demand on KCS.
    expect(EXTENSION_NAMES).toEqual([
      'capability_digest_stable',
      'capability_digest_moved',
      'silent_mutation_detected',
      'successor_offered_beside',
      'deprecation_visible',
      'majors_addressable_apart',
      'refusal_names',
      'resolution_named',
      'refused_before_effect',
      'cross_check_reported',
      'digest_rule_incomparable',
      'digest_rule_labelled_exactly',
      'lifecycle_frame_announces',
      'lifecycle_frame_precedes',
      'stream_ended_after_notice',
      'removal_window_meets_floor',
      'removal_window_short_of_floor',
    ]);
    for (const name of EXTENSION_NAMES) {
      expect(isExtension(name)).toBe(true);
      // Every one cites the clause it reads. The 0.5.x fold put four of them outside §7 —
      // §2.4 addresses a second major and §4.4 negotiates a version — so the citation is
      // checked against the sections this chapter actually spans, not against §7 alone.
      expect(EXTENSION_ASSERTIONS[name]).toMatch(/KCB §(2\.4|4\.4|7)/);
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

// ---------------------------------------------------------------------------------------
// The 0.5.x fold — F1-F13. Each predicate is exercised in both directions, because a
// predicate that has only ever been seen to pass is a predicate nobody has checked.
// ---------------------------------------------------------------------------------------

/** A context whose log carries one refusal outcome, as the runner records one. */
function refusing(step: string, reason: string, produced?: Json): AssertionContext {
  const log = new ObservationLog(() => '2026-08-19T00:00:00.000Z');
  log.record({
    step,
    participant: 'mediastore:agent:composer',
    direction: 'response',
    entities: [],
    detail: { status: 403, refused: true, reason },
    ...(produced === undefined ? {} : { facts: readFacts(produced) }),
  });
  return {
    scenario: SCENARIO,
    outcomes: new Map([
      [
        step,
        {
          id: step,
          kind: 'invoke' as const,
          status: 'passed' as const,
          expected: 'reject' as const,
          refused: { status: 403, reason },
          durationMs: 1,
        },
      ],
    ]),
    log,
    registry: createRegistry(),
  };
}

/** A context whose log carries a stream of frames for one step, in order. */
function streaming(step: string, frames: Json[], status: 'passed' | 'failed' = 'passed'): AssertionContext {
  const log = new ObservationLog(() => '2026-08-19T00:00:00.000Z');
  for (const frame of frames) {
    log.record({
      step,
      participant: 'mediastore:agent:composer',
      direction: 'frame',
      entities: [],
      detail: {},
      facts: readFacts(frame),
    });
  }
  return {
    scenario: SCENARIO,
    outcomes: new Map([
      [step, { id: step, kind: 'subscribe' as const, status, expected: 'ok' as const, durationMs: 1 }],
    ]),
    log,
    registry: createRegistry(),
  };
}

/** One capability entry with whatever §2.4 / §7.1 / §7.3a fields the case is about. */
function entryCard(entries: Record<string, Json>[]): Json {
  return { capabilities: entries.map((entry) => ({ name: 'compose', ...entry })) };
}

describe('majors_addressable_apart (F1 / §2.4)', () => {
  const window = (a: Json, b: Json): AssertionContext =>
    observing({
      window: entryCard([
        { version: '2.0.0', rank: 0, ...(a as Record<string, Json>) },
        { version: '1.4.0', rank: 1, ...(b as Record<string, Json>) },
      ]),
    });

  it('holds when each major declares its own binding', () => {
    expect(
      ok(
        'majors_addressable_apart',
        ['compose', '1.4.0', '2.0.0'],
        window({ binding: { tool: 'compose_2' } }, { binding: { tool: 'compose' } }),
      ),
    ).toBe(true);
  });

  it('fails when both majors resolve to one transport id', () => {
    const verdict = evaluateAssertion(
      'majors_addressable_apart',
      ['compose', '1.4.0', '2.0.0'],
      window({ binding: { tool: 'compose' } }, { binding: { tool: 'compose' } }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/non-conformant/);
  });

  it('fails when a major declares no binding at all — §2.4 says a consumer reads one', () => {
    const verdict = evaluateAssertion(
      'majors_addressable_apart',
      ['compose', '1.4.0', '2.0.0'],
      window({}, { binding: { tool: 'compose' } }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/declares no\s+binding/);
  });
});

describe('refusal_names (F2 / F4 / F5 — §4.4c/d)', () => {
  const context = refusing('call', 'refused for want of a version: compose is published at 1.4.0 and 2.0.0');

  it('holds when the refusal names every phrase the clause requires', () => {
    expect(ok('refusal_names', ['call', 'want of a version', '1.4.0', '2.0.0'], context)).toBe(true);
  });

  it('fails when the refusal names the condition but not what was published', () => {
    const verdict = evaluateAssertion('refusal_names', ['call', '3.0.0'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/without naming 3\.0\.0/);
  });

  it('fails on a step that was never refused — this is about a refusal, not a substitute for one', () => {
    const served = observing({ call: card([{ version: '1.4.0' }]) });
    expect(evaluateAssertion('refusal_names', ['call', 'anything'], served).detail).toMatch(
      /no step call ran/,
    );
  });
});

describe('resolution_named (F3 / §4.4c)', () => {
  it('holds when the answer names the major the caller pinned', () => {
    const pinned = observing({ call: card([{ version: '1.4.0' }]) });
    expect(ok('resolution_named', ['call', 'compose', '1.4.0'], pinned)).toBe(true);
  });

  it('fails when the answer names a major outside the pin', () => {
    const wrong = observing({ call: card([{ version: '2.0.0' }]) });
    const verdict = evaluateAssertion('resolution_named', ['call', 'compose', '1.4.0'], wrong);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/outside the requested major 1/);
  });

  it('fails on a silent provider rather than passing on its silence (MT-1 is open)', () => {
    const silent = observing({ call: { agora: { tier: 'paid' } } });
    const verdict = evaluateAssertion('resolution_named', ['call', 'compose', '1.4.0'], silent);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/MT-3 is open/);
  });
});

describe('refused_before_effect (F4 / §4.4c + §5)', () => {
  it('holds for a refusal that produced nothing and billed nothing', () => {
    expect(ok('refused_before_effect', ['call'], refusing('call', 'major 1 does not authorize major 2'))).toBe(
      true,
    );
  });

  it('fails when the provider did the work first — refused after the effect is not at the gate', () => {
    const late = refusing('call', 'refused', {
      assets: [{ id: 'mediastore:asset:blake3-5c0e33', attaches_to: [] }],
    });
    const verdict = evaluateAssertion('refused_before_effect', ['call'], late);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/the gate ran after the work/);
  });
});

describe('cross_check_reported (F6 / F7 / F8 — §7.1’s reader obligation)', () => {
  const reporting = (verdict: string): AssertionContext =>
    observing({
      read: { cross_checks: [{ capability: 'compose', port: 'mood-descriptor', verdict }] },
    });

  it('holds when the consumer reported the verdict §7.1 requires', () => {
    expect(ok('cross_check_reported', ['read', 'no-cross-check-available'], reporting('no-cross-check-available'))).toBe(
      true,
    );
  });

  it('fails when the consumer reported UNCHANGED — the whole of what V-2 named', () => {
    const verdict = evaluateAssertion(
      'cross_check_reported',
      ['read', 'no-cross-check-available'],
      reporting('unchanged'),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/reported unchanged where no-cross-check-available was required/);
  });

  it('fails on silence — the obligation is discharged by saying what was concluded', () => {
    const quiet = observing({ read: card([{ version: '1.4.0' }]) });
    expect(
      evaluateAssertion('cross_check_reported', ['read', 'no-cross-check-available'], quiet).detail,
    ).toMatch(/reported no cross-check verdict at all/);
  });
});

describe('digest_rule_incomparable / digest_rule_labelled_exactly (F8 / F9 — §7.1 step 5)', () => {
  const port = (schema: string, payload?: string): Json => ({
    plane: 'knowledge',
    shape: 'mood-descriptor',
    schema_id: schema,
    ...(payload === undefined ? {} : { payload_schema_id: payload }),
  });
  const labelled = (schema: string, payload?: string): Json =>
    entryCard([{ version: '1.5.0', inputs: [port(schema, payload)] }]);

  it('reads two different rule ids as incomparable', () => {
    const context = observing({
      kcb2: labelled('sha256/kcb2-aaa', 'sha256-pay'),
      kcb7: labelled('sha256/kcb7-bbb', 'sha256-pay'),
    });
    expect(ok('digest_rule_incomparable', ['compose', 'kcb2', 'kcb7'], context)).toBe(true);
  });

  it('refuses to call two digests under ONE rule incomparable — that is §7.2’s comparison', () => {
    const context = observing({
      one: labelled('sha256/kcb2-aaa', 'sha256-pay'),
      two: labelled('sha256/kcb2-bbb', 'sha256-pay'),
    });
    const verdict = evaluateAssertion('digest_rule_incomparable', ['compose', 'one', 'two'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/the same rule id/);
  });

  it('reads a bare prefix as kcb1 — step 5 makes the default a statement, not a silence', () => {
    const context = observing({
      bare: labelled('sha256-aaa'),
      named: labelled('sha256/kcb2-bbb', 'sha256-pay'),
    });
    expect(ok('digest_rule_incomparable', ['compose', 'bare', 'named'], context)).toBe(true);
  });

  it('holds the label rule in both directions', () => {
    const exact = observing({
      right: entryCard([
        { version: '1.5.0', inputs: [port('sha256/kcb2-aaa', 'sha256-pay')], outputs: [] },
      ]),
    });
    expect(ok('digest_rule_labelled_exactly', ['compose', 'right'], exact)).toBe(true);

    const mislabelled = observing({
      wrong: entryCard([{ version: '1.5.0', inputs: [port('sha256-aaa', 'sha256-pay')] }]),
    });
    const verdict = evaluateAssertion('digest_rule_labelled_exactly', ['compose', 'wrong'], mislabelled);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/mislabels/);

    const overlabelled = observing({
      loud: entryCard([{ version: '1.4.0', inputs: [port('sha256/kcb2-aaa')] }]),
    });
    expect(evaluateAssertion('digest_rule_labelled_exactly', ['compose', 'loud'], overlabelled).ok).toBe(
      false,
    );
  });
});

describe('the §7.3g lifecycle frames (F10 / F11 / F12)', () => {
  const LIFECYCLE: Json[] = [
    { kind: 'score' },
    { control: 'successor_published', direction: 'to-subscriber', version: '2.0.0' },
    { control: 'deprecated', direction: 'to-subscriber', version: '1.4.0', removal_version: '3.0.0' },
    { control: 'removal', direction: 'to-subscriber', version: '1.4.0', removal_version: '3.0.0' },
  ];

  it('reads what a frame announces, and fails on the wrong version', () => {
    const context = streaming('stream', LIFECYCLE);
    expect(ok('lifecycle_frame_announces', ['successor_published', 'version', '2.0.0'], context)).toBe(true);
    expect(ok('lifecycle_frame_announces', ['deprecated', 'removal_version', '3.0.0'], context)).toBe(true);
    expect(ok('lifecycle_frame_announces', ['deprecated', 'removal_version', '2.1.0'], context)).toBe(false);
  });

  it('ignores a frame travelling the other way — §7.3g fixes the direction', () => {
    const upstream = streaming('stream', [
      { control: 'removal', direction: 'to-producer', version: '1.4.0' },
    ]);
    const verdict = evaluateAssertion('lifecycle_frame_announces', ['removal', 'version', '1.4.0'], upstream);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no removal frame reached the subscriber/);
  });

  it('fails a notice that followed the fact it announces', () => {
    const log = new ObservationLog(() => '2026-08-19T00:00:00.000Z');
    log.record({ step: 'dial', participant: 'p', direction: 'response', entities: [], detail: {} });
    log.record({
      step: 'stream',
      participant: 'p',
      direction: 'frame',
      entities: [],
      detail: {},
      facts: readFacts({ control: 'removal', direction: 'to-subscriber', version: '1.4.0' }),
    });
    const late: AssertionContext = {
      scenario: SCENARIO,
      outcomes: new Map(),
      log,
      registry: createRegistry(),
    };
    const verdict = evaluateAssertion('lifecycle_frame_precedes', ['removal', 'dial'], late);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/a notice that follows what it announces is not notice/);
  });

  it('requires the stream’s last frame to be the removal notice', () => {
    expect(ok('stream_ended_after_notice', ['stream'], streaming('stream', LIFECYCLE))).toBe(true);
    const silent = streaming('stream', [{ kind: 'score' }]);
    const verdict = evaluateAssertion('stream_ended_after_notice', ['stream'], silent);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/dead-stream failure/);
  });
});

describe('removal_window_meets_floor / _short_of_floor (F13 / §7.3c)', () => {
  const window = (removal: string): AssertionContext =>
    observing({
      window: entryCard([
        { version: '2.0.0', rank: 0 },
        { version: '1.4.0', rank: 1, deprecated: true, removal_version: removal },
      ]),
    });

  it('reads the successor’s next major as the floor', () => {
    expect(ok('removal_window_meets_floor', ['compose', '1.4.0', 'window'], window('3.0.0'))).toBe(true);
    expect(ok('removal_window_short_of_floor', ['compose', '1.4.0', 'window'], window('3.0.0'))).toBe(false);
  });

  it('calls 2.1.0 what §7.3c calls it — conformant arithmetic and no floor at all', () => {
    expect(ok('removal_window_short_of_floor', ['compose', '1.4.0', 'window'], window('2.1.0'))).toBe(true);
    const verdict = evaluateAssertion('removal_window_meets_floor', ['compose', '1.4.0', 'window'], window('2.1.0'));
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/earlier than the successor's next major 3\.0\.0/);
  });

  it('fails both ways on a deprecation that names no removal (§7.3a)', () => {
    const undated = observing({
      window: entryCard([
        { version: '2.0.0', rank: 0 },
        { version: '1.4.0', rank: 1, deprecated: true },
      ]),
    });
    for (const predicate of ['removal_window_meets_floor', 'removal_window_short_of_floor']) {
      const verdict = evaluateAssertion(predicate, ['compose', '1.4.0', 'window'], undated);
      expect(verdict.ok).toBe(false);
      expect(verdict.detail).toMatch(/names no removal version/);
    }
  });
});
