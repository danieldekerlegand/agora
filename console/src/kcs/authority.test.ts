/**
 * The authority-boundary extensions, held to the rule the whole vocabulary exists for:
 * **nothing contradicted it is not a pass.**
 *
 * `scenarios.test.ts` proves `kcs:multi-authority` replays green against its fixtures, which
 * proves the predicates *run*. It does not prove they would notice — a predicate that returns
 * `true` on an empty log would satisfy every green run in this tree and catch nothing. So each
 * one is exercised here in both directions, on a log built to break it, and the negative
 * predicates get the harder half: they must fail on **absence** rather than passing vacuously.
 *
 * Since koine's **DR-8** that is fifteen predicates, not four. The eleven KINP 0.4.0 / KMI 0.3.5
 * added are held to the same bar and to one more that the fold makes possible: several of them
 * assert a rule that only binds under a precondition — a path that really crossed two
 * authorities, a reconciliation whose operand really was missing, a merge that really ranged
 * over two domains' namespaces — and a predicate that passed where its precondition never fired
 * would be reporting a federation property nobody federated. Every one of those is tested for
 * **failing** on the vacuous case.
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
      // Written 2026-08, against the pass as it broke: the federation properties koine
      // attacked and could NOT break.
      'asset_id_stable_across_holders',
      'replicated_bytes_verified',
      'copy_is_not_lineage',
      'peer_entries_unreconciled',
      // KINP 0.4.0's federation fold — the five clauses the encoding predated (DR-8).
      'closure_carries_weakest_link',
      'closure_bounded_at_the_authority_boundary',
      'no_sameas_on_unresolvable_operand',
      'world_alignment_asserted',
      'world_alignment_is_not_identity',
      'convergence_is_domain_scoped',
      'prefix_disjointness_established',
      'prefix_collision_reported',
      // KMI 0.3.5's MA-5 fold — §2's pair, and the two §7.1 clauses that read it.
      'policy_travelled_with_the_copy',
      'egress_refused_on_its_own_policy',
      'no_policy_no_onward_serve',
    ]);
    for (const name of AUTHORITY_NAMES) {
      expect(isAuthorityExtension(name)).toBe(true);
      // And they reach `assertions.ts` through the merged list, not just their own chapter —
      // a predicate declared in a chapter nobody merged is a predicate that reports pending.
      expect(isExtension(name)).toBe(true);
      // Every name cites the clause it discharges, in one of the three specs this chapter
      // ranges over. A name with no clause is a name nobody can justify to the spec owner
      // when the escape hatch is eventually folded back into KCS §5.
      expect(AUTHORITY_ASSERTIONS[name]).toMatch(/KMI §(7\.1|2)|KCB §3\.1|KINP §(3\.4|4\.[125]|5|6)/);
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


// ---------------------------------------------------------------------------------------
// KINP 0.4.0's federation fold — the five clauses `kcs:multi-authority` predated (DR-8).
// ---------------------------------------------------------------------------------------

const WORLD_A = 'refkb:world:consensus-reality';
const WORLD_B = 'archivekb:world:consensus-reality';
const NAPOLEON = 'refkb:ent:napoleon-i';
const BONAPARTE = 'archivekb:ent:bonaparte-napoleon';

/**
 * Override one field of a fixture record — and, where the value is `undefined`, **remove** it.
 *
 * Which matters more here than it usually would: half of what these predicates are checking is
 * that a declared absence is not read as a default. A spread that left `weakest_issuer:
 * undefined` in place would be testing a field that is present and empty, which is a different
 * record from the one a resolver that never stated it would send.
 */
function withOverrides(base: Record<string, Json>, overrides: Overrides): Json {
  const merged: Record<string, Json> = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete merged[key];
    else merged[key] = value;
  }
  return merged;
}

type Overrides = Record<string, Json | undefined>;

/** One §4.1 closure view, as the consumer that computed it reports it. */
function closure(overrides: Overrides = {}): Json {
  return {
    resolutions: [
      withOverrides(
        {
          resolution: 'closure',
          of: NAPOLEON,
          members: [NAPOLEON, 'analyzer:local:ent:e-8842', BONAPARTE],
          treatment: 're-evaluate',
          threshold: 0.9,
          weakest_issuer: 'archivekb:agent:resolver',
          weakest_confidence: 0.94,
          withheld: ['archivekb:local:ent:e-2210'],
        },
        overrides,
      ),
    ],
  };
}

/** One §4.5 reconciliation verdict, plus the edge it emitted. */
function reconciliation(verdict: Overrides = {}, relation = 'based_on'): Json {
  return {
    resolutions: [
      withOverrides(
        {
          resolution: 'reconcile',
          of: 'worldsim:world:alderforest:ent:npc-renaud',
          against: BONAPARTE,
          unresolvable: 'worldsim:world:alderforest',
          emitted: 'based_on',
          queued: true,
          confidence: 0.93,
        },
        verdict,
      ),
    ],
    links: [
      {
        world: WORLD_B,
        subject: 'worldsim:world:alderforest:ent:npc-renaud',
        relation,
        object: BONAPARTE,
        confidence: 0.93,
      },
    ],
  };
}

/** The §4.2 alignment link, as an assertion carrying confidence and provenance (§7.1). */
function alignment(overrides: Overrides = {}): Json {
  return {
    links: [
      withOverrides(
        {
          world: WORLD_A,
          subject: WORLD_A,
          relation: 'world_aligns_with',
          object: WORLD_B,
          confidence: 1.0,
          prov: { agent: 'refkb:agent:resolver' },
        },
        overrides,
      ),
    ],
  };
}

/** One claim stamped in a named world, so a rewrite is observable as a world that went quiet. */
function stamped(id: string, world: string, subject: string): Json {
  return {
    assertions: [
      { id, world, subject, relation: 'commands', object: `${subject.split(':')[0]}:ent:army` },
    ],
  };
}

/** One §3.4 prefix-disjointness audit. */
function audit(overrides: Overrides = {}): Json {
  return {
    prefix_audits: [
      withOverrides(
        {
          audit: 'prefix-disjointness',
          disjoint: true,
          prefixes: ['orchestrator', 'coordinator'],
          collisions: [],
          blocked: [],
        },
        overrides,
      ),
    ],
  };
}

describe('closure_carries_weakest_link (KINP §4.1, MA-1)', () => {
  it('holds when a multi-authority view names its weakest issuer and lowest confidence', () => {
    const context = observing({ merged: closure() });
    expect(ok('closure_carries_weakest_link', [NAPOLEON, 'merged'], context)).toBe(true);
  });

  it('fails when the view crosses a boundary and says what it is resting on', () => {
    const context = observing({ merged: closure({ weakest_issuer: undefined }) });
    const verdict = evaluateAssertion('closure_carries_weakest_link', [NAPOLEON, 'merged'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/states no weakest issuer/);
  });

  it('fails rather than passing on a single-domain view — §4.1 governs a multi-authority path', () => {
    // The vacuous case. One namespace cannot produce the merged identity neither authority
    // asserted, so a pass here would report a federation property nobody federated.
    const context = observing({ merged: closure({ members: [NAPOLEON, 'refkb:local:ent:x'] }) });
    const verdict = evaluateAssertion('closure_carries_weakest_link', [NAPOLEON, 'merged'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/MULTI-AUTHORITY path/);
  });

  it('fails when no closure was reported at all', () => {
    expect(ok('closure_carries_weakest_link', [NAPOLEON, 'merged'], observing({}))).toBe(false);
  });
});

describe('closure_bounded_at_the_authority_boundary (KINP §4.1, MA-1)', () => {
  it('accepts RE-EVALUATE when nothing below the consumer’s own threshold was traversed', () => {
    const context = observing({ merged: closure() });
    expect(ok('closure_bounded_at_the_authority_boundary', [NAPOLEON, 'merged'], context)).toBe(
      true,
    );
  });

  it('accepts CUT when the view reports what it withheld', () => {
    const context = observing({ merged: closure({ treatment: 'cut' }) });
    expect(ok('closure_bounded_at_the_authority_boundary', [NAPOLEON, 'merged'], context)).toBe(
      true,
    );
  });

  it('rejects a CUT that reports nothing withheld — a silently short closure', () => {
    const context = observing({ merged: closure({ treatment: 'cut', withheld: [] }) });
    const verdict = evaluateAssertion(
      'closure_bounded_at_the_authority_boundary',
      [NAPOLEON, 'merged'],
      context,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/reports nothing withheld/);
  });

  it('rejects a traversal admitted on its ISSUER’s threshold, which is MA-1 itself', () => {
    const context = observing({ merged: closure({ weakest_confidence: 0.72 }) });
    const verdict = evaluateAssertion(
      'closure_bounded_at_the_authority_boundary',
      [NAPOLEON, 'merged'],
      context,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/which is MA-1/);
  });

  it('rejects a view that declares neither treatment — §4.1 says MUST do one of the two', () => {
    const context = observing({ merged: closure({ treatment: undefined }) });
    const verdict = evaluateAssertion(
      'closure_bounded_at_the_authority_boundary',
      [NAPOLEON, 'merged'],
      context,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/declares treatment none/);
  });
});

describe('no_sameas_on_unresolvable_operand (KINP §4.5 fourth branch, MA-2)', () => {
  it('holds when a high-confidence match with an unresolvable world yielded based_on and a queue', () => {
    const context = observing({ reconcile: reconciliation() });
    const verdict = evaluateAssertion('no_sameas_on_unresolvable_operand', ['reconcile'], context);
    expect(verdict.ok).toBe(true);
    // The score is in the verdict on purpose: "irrespective of the match score" is the clause.
    expect(verdict.detail).toMatch(/0\.93/);
  });

  it('fails when the resolver emitted same_as anyway', () => {
    const context = observing({ reconcile: reconciliation({ emitted: 'same_as' }) });
    const verdict = evaluateAssertion('no_sameas_on_unresolvable_operand', ['reconcile'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/ABSENT on the second authority/);
  });

  it('fails when the verdict says based_on and the WIRE carries same_as', () => {
    // The half a verdict-only check would miss, and the mutation `mutations.test.ts` fires.
    const context = observing({ reconcile: reconciliation({}, 'same_as') });
    expect(ok('no_sameas_on_unresolvable_operand', ['reconcile'], context)).toBe(false);
  });

  it('fails when nothing was routed to review — the branch is "and queue", not "or"', () => {
    const context = observing({ reconcile: reconciliation({ queued: false }) });
    const verdict = evaluateAssertion('no_sameas_on_unresolvable_operand', ['reconcile'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/routed nothing to review/);
  });

  it('fails rather than passing where the branch never fired', () => {
    // §4.5's fourth branch binds only on a MISSING operand. A reconciliation with every
    // operand in hand proves nothing about it, so the vacuous case is a failure.
    const context = observing({ reconcile: reconciliation({ unresolvable: undefined }) });
    const verdict = evaluateAssertion('no_sameas_on_unresolvable_operand', ['reconcile'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/nothing here for it to guard/);
  });
});

describe('world_alignment_asserted (KINP §4.2 / §5, MA-4)', () => {
  it('holds when the two default real worlds are linked by an assertion', () => {
    const context = observing({ align: alignment() });
    expect(ok('world_alignment_asserted', [WORLD_A, WORLD_B], context)).toBe(true);
  });

  it('fails when nothing says so — two worlds sharing a local part are still two worlds', () => {
    const verdict = evaluateAssertion('world_alignment_asserted', [WORLD_A, WORLD_B], observing({}));
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/two worlds until something says otherwise/);
  });

  it('fails on a bare edge carrying no confidence — §4.2 makes it an assertion like any other', () => {
    const context = observing({ align: alignment({ confidence: undefined }) });
    const verdict = evaluateAssertion('world_alignment_asserted', [WORLD_A, WORLD_B], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no confidence/);
  });
});

describe('world_alignment_is_not_identity (KINP §4.2 firewall note / §5, MA-4)', () => {
  it('holds when both worlds stayed distinct and both are still stamped on', () => {
    const context = observing({
      align: alignment(),
      a: stamped('refkb:claim:blake3-7c1dbe', WORLD_A, NAPOLEON),
      b: stamped('archivekb:claim:blake3-e93a04', WORLD_B, BONAPARTE),
    });
    expect(ok('world_alignment_is_not_identity', [WORLD_A, WORLD_B], context)).toBe(true);
  });

  it('fails when a same_as also links the two world ids', () => {
    const context = observing({
      align: alignment(),
      merge: { links: [{ world: WORLD_A, subject: WORLD_A, relation: 'same_as', object: WORLD_B }] },
      a: stamped('refkb:claim:blake3-7c1dbe', WORLD_A, NAPOLEON),
      b: stamped('archivekb:claim:blake3-e93a04', WORLD_B, BONAPARTE),
    });
    const verdict = evaluateAssertion('world_alignment_is_not_identity', [WORLD_A, WORLD_B], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/inheritance-as-identity/);
  });

  it('fails when one world went quiet — the rewrite §5 forbids, which moves claim ids', () => {
    const context = observing({
      align: alignment(),
      a: stamped('refkb:claim:blake3-7c1dbe', WORLD_A, NAPOLEON),
      b: stamped('archivekb:claim:blake3-e93a04', WORLD_A, BONAPARTE),
    });
    const verdict = evaluateAssertion('world_alignment_is_not_identity', [WORLD_A, WORLD_B], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/rewritten into the other/);
  });

  it('fails on absence rather than passing vacuously', () => {
    const verdict = evaluateAssertion(
      'world_alignment_is_not_identity',
      [WORLD_A, WORLD_B],
      observing({}),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no alignment here to show/);
  });
});

describe('convergence_is_domain_scoped (KINP §6, MA-3)', () => {
  const A = 'refkb:claim:blake3-7c1dbe';
  const B = 'archivekb:claim:blake3-e93a04';

  it('holds when one fact minted two ids, each against its own domain', () => {
    const context = observing({
      a: stamped(A, WORLD_A, NAPOLEON),
      b: stamped(B, WORLD_B, BONAPARTE),
    });
    const verdict = evaluateAssertion('convergence_is_domain_scoped', [A, B], context);
    expect(verdict.ok).toBe(true);
    expect(verdict.detail).toMatch(/conformant, not a defect/);
  });

  it('fails when a claim was re-expressed against the OTHER domain — the rejected shared target', () => {
    const context = observing({
      a: stamped(A, WORLD_A, NAPOLEON),
      b: stamped(B, WORLD_A, BONAPARTE),
    });
    const verdict = evaluateAssertion('convergence_is_domain_scoped', [A, B], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/its OWN domain/);
  });

  it('fails when the second claim was never observed', () => {
    const context = observing({ a: stamped(A, WORLD_A, NAPOLEON) });
    expect(ok('convergence_is_domain_scoped', [A, B], context)).toBe(false);
  });
});

describe('prefix_disjointness_established (KINP §3.4, MA-7)', () => {
  it('holds when the merger checked the namespaces it was about to merge across', () => {
    expect(ok('prefix_disjointness_established', ['find'], observing({ find: audit() }))).toBe(true);
  });

  it('fails when no audit was reported — a checked and an unchecked merge look identical', () => {
    const verdict = evaluateAssertion('prefix_disjointness_established', ['find'], observing({}));
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/reported no §3\.4 prefix disjointness audit/);
  });

  it('fails on a single-namespace audit — one namespace cannot collide with itself', () => {
    const context = observing({ find: audit({ prefixes: ['orchestrator'] }) });
    expect(ok('prefix_disjointness_established', ['find'], context)).toBe(false);
  });

  it('fails when the merge went ahead over a collision', () => {
    const context = observing({
      find: audit({
        disjoint: false,
        collisions: [{ prefix: 'provider', authorities: ['orchestrator:agent:host', 'coordinator:agent:host'] }],
      }),
    });
    expect(ok('prefix_disjointness_established', ['find'], context)).toBe(false);
  });
});

describe('prefix_collision_reported (KINP §3.4, MA-7)', () => {
  const colliding = (overrides: Overrides = {}) =>
    audit({
      disjoint: false,
      prefixes: ['orchestrator', 'coordinator', 'provider'],
      collisions: [
        { prefix: 'provider', authorities: ['orchestrator:agent:host', 'coordinator:agent:host'] },
      ],
      blocked: ['provider:agent:transcoder'],
      ...overrides,
    });

  it('holds when the defect is reported and attribution under it is blocked', () => {
    expect(ok('prefix_collision_reported', ['find', 'provider'], observing({ find: colliding() }))).toBe(
      true,
    );
  });

  it('fails when nothing was blocked — a silent merge wearing a report’s clothes', () => {
    const context = observing({ find: colliding({ blocked: [] }) });
    const verdict = evaluateAssertion('prefix_collision_reported', ['find', 'provider'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/blocked no identifier under it/);
  });

  it('fails when an identifier was rewritten onto another prefix', () => {
    // A prefix is immutable once published, so a rewrite changes every identifier under it —
    // which is the third thing §3.4 forbids, beside merging and preferring.
    const context = observing({ find: colliding({ blocked: ['coordinator:agent:transcoder'] }) });
    const verdict = evaluateAssertion('prefix_collision_reported', ['find', 'provider'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/immutable once published/);
  });

  it('fails when the audit reports a collision and still claims disjointness', () => {
    const context = observing({ find: colliding({ disjoint: true }) });
    const verdict = evaluateAssertion('prefix_collision_reported', ['find', 'provider'], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/report nobody can act on/);
  });

  it('fails when no collision was reported at all', () => {
    const context = observing({ find: audit() });
    expect(ok('prefix_collision_reported', ['find', 'provider'], context)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------
// KMI 0.3.5's MA-5 fold — §2's optional pair, and the two §7.1 clauses that read it.
// ---------------------------------------------------------------------------------------

/** One §2 envelope carrying (or deliberately not carrying) the 0.3.5 policy pair. */
function governed(id: string, pair: Overrides = {}): Json {
  return {
    assets: [
      withOverrides(
        {
          kmi_version: '0.3.5',
          id,
          media_type: 'audio/wav',
          bytes: 5292000,
          source_world: 'worldsim:world:alderforest',
          attaches_to: [],
        },
        pair,
      ),
    ],
  };
}

const POLICY = { license: 'CC-BY-4.0', egress: 'exportable' };

describe('policy_travelled_with_the_copy (KMI §7.1d at 0.3.5, MA-5)', () => {
  it('holds when the pair the serving holder evaluated arrives on an unchanged id', () => {
    const context = observing({
      origin: governed(ASSET, POLICY),
      replica: governed(ASSET, POLICY),
    });
    expect(ok('policy_travelled_with_the_copy', [ASSET, 'origin', 'replica'], context)).toBe(true);
  });

  it('fails when the copy arrived under a different pair', () => {
    const context = observing({
      origin: governed(ASSET, { license: 'all-rights-reserved', egress: 'local-only' }),
      replica: governed(ASSET, POLICY),
    });
    const verdict = evaluateAssertion(
      'policy_travelled_with_the_copy',
      [ASSET, 'origin', 'replica'],
      context,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/laundering hole/);
  });

  it('fails when the serving holder carried no pair — the pre-0.3.5 world, not a travelling pair', () => {
    const context = observing({ origin: governed(ASSET), replica: governed(ASSET) });
    const verdict = evaluateAssertion(
      'policy_travelled_with_the_copy',
      [ASSET, 'origin', 'replica'],
      context,
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no operand/);
  });

  it('fails when nothing replicated, rather than passing vacuously', () => {
    const context = observing({ origin: governed(ASSET, POLICY) });
    expect(ok('policy_travelled_with_the_copy', [ASSET, 'origin', 'replica'], context)).toBe(false);
  });
});

describe('egress_refused_on_its_own_policy (KMI §7.1e at 0.3.5, MA-5)', () => {
  const LOCAL = 'mediastore:asset:blake3-9f4e21';

  it('holds when the asset’s own envelope says local-only and the boundary fetch was refused', () => {
    const context = observing(
      { describe: governed(LOCAL, { license: 'all-rights-reserved', egress: 'local-only' }) },
      { egress: refusedStep('egress') },
    );
    expect(ok('egress_refused_on_its_own_policy', ['egress', LOCAL], context)).toBe(true);
  });

  it('fails when the refusal rests on nothing but the serving domain’s own policy', () => {
    // Which is where §7.1(e) already was before 0.3.5 gave the gate an operand. The refusal
    // is correct; it is not this clause, and `refused` is what says the rest.
    const context = observing({ describe: governed(LOCAL) }, { egress: refusedStep('egress') });
    const verdict = evaluateAssertion('egress_refused_on_its_own_policy', ['egress', LOCAL], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no envelope for .* states an egress class/);
  });

  it('fails when the asset was served instead of refused', () => {
    const context = observing(
      { describe: governed(LOCAL, { egress: 'local-only' }) },
      { egress: { id: 'egress', kind: 'fetch', status: 'passed' } as StepOutcome },
    );
    expect(ok('egress_refused_on_its_own_policy', ['egress', LOCAL], context)).toBe(false);
  });

  it('refuses to decide a divergent pair — MA-13 is KMI 0.3.8, past this build’s pin', () => {
    const context = observing(
      {
        here: governed(LOCAL, { egress: 'local-only' }),
        there: governed(LOCAL, { egress: 'exportable' }),
      },
      { egress: refusedStep('egress') },
    );
    const verdict = evaluateAssertion('egress_refused_on_its_own_policy', ['egress', LOCAL], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/MA-13/);
  });
});

describe('no_policy_no_onward_serve (KMI §7.1e bullet 3 / §2 at 0.3.5, MA-5)', () => {
  const UNGOVERNED = 'mediastore:asset:blake3-3c0ea8';

  it('holds when a holder with bytes and no policy failed closed and synthesized nothing', () => {
    const context = observing(
      { describe: governed(UNGOVERNED) },
      { onward: refusedStep('onward') },
    );
    expect(ok('no_policy_no_onward_serve', ['onward', UNGOVERNED], context)).toBe(true);
  });

  it('fails when the holder minted the missing pair to pass the gate', () => {
    const context = observing(
      { describe: governed(UNGOVERNED, { egress: 'exportable' }) },
      { onward: refusedStep('onward') },
    );
    const verdict = evaluateAssertion('no_policy_no_onward_serve', ['onward', UNGOVERNED], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/asserts the ABSENCE case/);
  });

  it('fails when the ungoverned bytes were served onward anyway', () => {
    const context = observing(
      { describe: governed(UNGOVERNED) },
      { onward: { id: 'onward', kind: 'fetch', status: 'passed' } as StepOutcome },
    );
    const verdict = evaluateAssertion('no_policy_no_onward_serve', ['onward', UNGOVERNED], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/fail closed/);
  });

  it('fails on absence rather than passing vacuously', () => {
    const context = observing({}, { onward: refusedStep('onward') });
    const verdict = evaluateAssertion('no_policy_no_onward_serve', ['onward', UNGOVERNED], context);
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/nobody saw is not/);
  });
});
