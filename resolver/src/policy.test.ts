import { describe, expect, it } from 'vitest';

import { decideLink, inheritsIdentity, mergePolicy, resolveWorld, thresholdFor } from './index.ts';
import type { ReconciliationCandidate } from './index.ts';

const ALDERFOREST = 'worldsim:world:alderforest';
const REALITY = 'refkb:world:consensus-reality';

function candidate(
  id: string,
  confidence: number,
  world: string,
  name?: string,
): ReconciliationCandidate {
  return {
    id,
    score: confidence * 100,
    confidence,
    match: false,
    types: [],
    world,
    ...(name === undefined ? {} : { name }),
  };
}

describe('same_as vs based_on (identity.md §4.5)', () => {
  const policy = mergePolicy();

  it('links across worlds as based_on — lineage only, no fact transfer', () => {
    // The worked case from §4.3: a fiction modeled on the real Napoleon. `same_as` here is
    // what would make "fought a dragon" a fact about the real figure.
    const proposal = decideLink({
      world: ALDERFOREST,
      subject: 'analyzer:ent:e-8842',
      candidates: [candidate('refkb:ent:napoleon-i', 0.95, REALITY, 'Napoleon I')],
      policy,
    });
    expect(proposal.relation).toBe('based_on');
    expect(proposal.object).toBe('refkb:ent:napoleon-i');
    expect(proposal.why).toMatch(/does not inherit identity/);
  });

  it('links within one world as same_as, and applies it above the threshold', () => {
    const proposal = decideLink({
      world: ALDERFOREST,
      subject: 'analyzer:ent:e-8842',
      candidates: [candidate(`${ALDERFOREST}:ent:npc-renaud`, 0.96, ALDERFOREST)],
      policy,
    });
    expect(proposal).toMatchObject({ relation: 'same_as', review: false });
  });

  it('treats a playthrough fork as identity-inheriting by construction (§5)', () => {
    const fork = `${ALDERFOREST}#save-7f`;
    expect(inheritsIdentity(fork, ALDERFOREST, policy)).toBe(true);
    const proposal = decideLink({
      world: fork,
      candidates: [candidate(`${ALDERFOREST}:ent:npc-renaud`, 0.99, ALDERFOREST)],
      policy,
    });
    // A save file forks the canon, so its entities are the canon's entities — and that
    // needs no operator to vouch for it, hence not high-impact.
    expect(proposal).toMatchObject({ relation: 'same_as', review: false });
  });

  it('reviews a configured cross-world same_as — high-impact (§11 decision 2)', () => {
    const proposal = decideLink({
      world: ALDERFOREST,
      candidates: [candidate('refkb:ent:napoleon-i', 0.99, REALITY)],
      policy: mergePolicy({ identityInheriting: [REALITY] }),
    });
    // Configured inheritance is a claim about two different worlds; getting it wrong is the
    // contamination §4.3 exists to prevent, so it is proposed but never applied silently.
    expect(proposal).toMatchObject({ relation: 'same_as', review: true });
    expect(proposal.why).toMatch(/high-impact/);
  });

  it('never promotes a based_on chain to same_as by transitivity', () => {
    const proposal = decideLink({
      world: REALITY,
      subject: `${ALDERFOREST}:ent:npc-renaud`,
      candidates: [candidate('refkb:ent:napoleon-i', 0.99, REALITY)],
      lineageOnly: ['refkb:ent:napoleon-i'],
      policy,
    });
    // Same world by the caller's own account, high confidence, and still not `same_as`:
    // the entity is already known to be *modeled on* this one (§4.5, final paragraph).
    expect(proposal.relation).toBe('based_on');
    expect(proposal.why).toMatch(/based_on chain/);
  });
});

describe('the hybrid merge policy (§11 decision 2)', () => {
  it('queues a below-threshold match instead of applying it', () => {
    const proposal = decideLink({
      world: ALDERFOREST,
      candidates: [candidate('refkb:ent:napoleon-i', 0.83, REALITY)],
      policy: mergePolicy(),
    });
    expect(proposal).toMatchObject({ relation: 'based_on', review: true, confidence: 0.83 });
    expect(proposal.why).toMatch(/below the 0.9 threshold/);
  });

  it('takes the threshold from the world when one is configured', () => {
    const policy = mergePolicy({ perWorld: { [ALDERFOREST]: 0.8 } });
    expect(thresholdFor(ALDERFOREST, policy)).toBe(0.8);
    expect(thresholdFor(REALITY, policy)).toBe(0.9);
    expect(
      decideLink({
        world: ALDERFOREST,
        candidates: [candidate('refkb:ent:napoleon-i', 0.83, REALITY)],
        policy,
      }).review,
    ).toBe(false);
  });

  it('refuses to pick between two near-tied candidates', () => {
    const proposal = decideLink({
      world: REALITY,
      candidates: [
        candidate('refkb:ent:napoleon-i', 0.97, REALITY, 'Napoleon I'),
        candidate('refkb:ent:napoleon-iii', 0.95, REALITY, 'Napoleon III'),
      ],
      policy: mergePolicy(),
    });
    // Which candidate is upstream of which relation: a confident link to the wrong nephew
    // is worse than no link, and §4.5 says queue it.
    expect(proposal).toMatchObject({ relation: null, review: true });
    expect(proposal.object).toBeUndefined();
    expect(proposal.why).toMatch(/ambiguous/);
  });

  it('proposes nothing, and queues nothing, when nothing matched', () => {
    expect(
      decideLink({ world: REALITY, candidates: [], policy: mergePolicy() }),
    ).toMatchObject({ relation: null, review: false, confidence: 0 });
  });
});

/**
 * KINP 0.4.0's fold of MA-2 — §4.5's **fourth** branch.
 *
 * The hole it closes is not visible in the three-branch rule, which is why it needs its own
 * block: with three branches, a candidate whose world could not be resolved falls through to
 * the same-world case, because the substituted default IS the observed world. That is the
 * firewall being *absent* on the second authority rather than over-merged.
 */
describe('an unresolvable operand is never same_as (§4.5 fourth branch, MA-2)', () => {
  const policy = mergePolicy();
  const FOREIGN = 'archivekb:ent:napoleon-i';

  /** How the wire builds a candidate — the world is resolved from the id, or substituted. */
  function fromWire(id: string, confidence: number): ReconciliationCandidate {
    const world = resolveWorld(id, policy);
    return {
      ...candidate(id, confidence, world.world),
      ...(world.resolved ? {} : { worldUnresolved: true }),
    };
  }

  it('refuses same_as for a candidate whose world was substituted, not read', () => {
    const proposal = decideLink({
      world: REALITY,
      candidates: [fromWire(FOREIGN, 0.99)],
      subject: 'refkb:local:ent:napoleon',
      policy,
    });

    expect(proposal.relation).toBe('based_on');
    expect(proposal.review).toBe(true);
    expect(proposal.why).toMatch(/could not be resolved/);
    expect(proposal.why).toMatch(/fourth branch/);
  });

  it('is not the third branch: no match score supplies the missing operand', () => {
    // The third branch is about a match we distrust, and 1.0 answers it. The fourth is about an
    // input the rule never got, and 1.0 says nothing about that at all.
    for (const confidence of [0.9, 0.95, 0.99, 1]) {
      const proposal = decideLink({
        world: REALITY,
        candidates: [fromWire(FOREIGN, confidence)],
        policy,
      });
      expect(proposal.relation).not.toBe('same_as');
      expect(proposal.review).toBe(true);
    }
  });

  it('degrades rather than stops — same-domain reconciliation is untouched', () => {
    // The control that makes the test above attributable to the missing operand and to nothing
    // else: the same shape of id, minted by THIS authority, still auto-applies `same_as`.
    const proposal = decideLink({
      world: REALITY,
      candidates: [fromWire('refkb:ent:napoleon-i', 0.99)],
      policy,
    });

    expect(proposal.relation).toBe('same_as');
    expect(proposal.review).toBe(false);
  });

  it('fails closed on the OTHER operand too — the world the reference was observed in', () => {
    const proposal = decideLink({
      world: REALITY,
      worldUnresolved: true,
      candidates: [candidate('refkb:ent:napoleon-i', 0.99, REALITY)],
      policy,
    });

    expect(proposal.relation).toBe('based_on');
    expect(proposal.review).toBe(true);
    expect(proposal.why).toMatch(/observed in could not be resolved/);
  });

  it('reads §5 the way 0.4.0 states it: the default resolves our namespace and no other', () => {
    expect(resolveWorld('worldsim:world:alderforest:ent:npc-renaud', policy)).toEqual({
      world: ALDERFOREST,
      resolved: true,
    });
    // Our own authority's id, no world named: §5's default IS the reading.
    expect(resolveWorld('refkb:ent:napoleon-i', policy)).toEqual({ world: REALITY, resolved: true });
    // One namespace over, the same shape of id: the default is a substitution, not a reading.
    expect(resolveWorld('archivekb:ent:napoleon-i', policy)).toEqual({
      world: REALITY,
      resolved: false,
    });
  });
});

/**
 * KINP 0.4.0's fold of MA-4 — every authority has its own `…:world:consensus-reality`.
 */
describe('world identity is asserted, never inferred from a local part (§5, MA-4)', () => {
  const policy = mergePolicy();

  it('treats two authorities’ consensus realities as two worlds', () => {
    const proposal = decideLink({
      world: REALITY,
      candidates: [candidate('archivekb:ent:napoleon-i', 0.99, 'archivekb:world:consensus-reality')],
      policy,
    });

    // Same local part, different authority. §5: "two worlds until something says otherwise",
    // and the something is a `world_aligns_with` link, which does not license identity anyway.
    expect(proposal.relation).toBe('based_on');
    expect(proposal.relation).not.toBe('same_as');
  });

  it('does not rewrite either world into the other, which would move claim ids (§6)', () => {
    const proposal = decideLink({
      world: 'archivekb:world:consensus-reality',
      candidates: [candidate('refkb:ent:napoleon-i', 0.99, REALITY)],
      policy,
    });

    expect(proposal.why).toContain('archivekb:world:consensus-reality');
    expect(proposal.why).toContain(REALITY);
  });
});
