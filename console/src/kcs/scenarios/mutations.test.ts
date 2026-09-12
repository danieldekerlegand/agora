/**
 * The assertions bite — one deliberate mutation per scenario, one red run each.
 *
 * A conformance document that has never gone red is a demo. Every check in this tree so far
 * runs the encodings against fixtures built to satisfy them, which proves the encoding is
 * executable and proves nothing at all about whether it would *notice*. So each of the twelve
 * carries one surgical edit to one loaded fixture — a `based_on` flipped to `same_as`, a
 * refusal turned into a 200, a cost pushed past its ceiling — and the run has to go red **at
 * a named assertion**, not merely somewhere.
 *
 * "At a named assertion" is the load-bearing word. A mutation that fails the run by breaking
 * the fixture's shape, or by tripping `always_completes`, would satisfy "the document FAILS"
 * while proving nothing about the invariant it was aimed at. So each mutation declares which
 * assertion must catch it, and the test also re-runs the scenario **clean** and requires that
 * same assertion to have held — the contrast is what rules out a false pass in either
 * direction.
 *
 * The edits are applied to a deep copy on the way through (`replay.ts`), so the fixtures on
 * disk are never touched and the tests stay order-independent.
 */
import { describe, expect, it } from 'vitest';

import {
  MULTI_AUTHORITY_ARCHIVEKB,
  MULTI_AUTHORITY_ASSETSTORE,
  MULTI_AUTHORITY_ANALYZER,
  MULTI_AUTHORITY_MEDIASTORE,
  MULTI_AUTHORITY_ORCHESTRATOR,
  MUTATION_MEDIASTORE,
} from '../../fixtures/koine.ts';
import { INVARIANTS, LOAD_BEARING } from './invariants.ts';
import { LIVE_SCHEMA_MUTATION } from './live-schema-mutation.ts';
import { MULTI_AUTHORITY } from './multi-authority.ts';
import { at, failedAssertions, replay, verdictOf, type Injury } from './replay.ts';

describe.each(LOAD_BEARING.map((entry) => [entry.scenario.id, entry] as const))(
  '%s',
  (_id, entry) => {
    const { mutation } = entry;

    it(`goes red when ${mutation.family} breaks: ${mutation.breaks}`, async () => {
      // The clean run first, so "the assertion caught the mutation" is a contrast rather
      // than a claim about an assertion that might have been failing all along.
      const clean = await replay(entry.scenario);
      expect(
        clean.assertions.find((assertion) => assertion.id === mutation.detectedBy)?.ok,
        `${mutation.detectedBy} did not hold on the UNMUTATED run — the mutation below would ` +
          `prove nothing`,
      ).toBe(true);

      const injured = await replay(entry.scenario, { [mutation.fixture]: mutation.injure });
      expect(injured.green, 'the mutated fixture replayed GREEN — the encoding is a summary').toBe(
        false,
      );
      expect(
        failedAssertions(injured),
        `the mutation was supposed to be caught by ${mutation.detectedBy}, which passed. ` +
          `What failed instead: ${failedAssertions(injured).join(', ') || 'nothing'}`,
      ).toContain(mutation.detectedBy);
      // The verdict has to say what went wrong, not just that something did — §4.4's
      // per-assertion detail is what makes a red run actionable.
      expect(verdictOf(injured, mutation.detectedBy).length).toBeGreaterThan(0);
    });

    it('leaves the fixture on disk untouched, so the clean run is still clean afterwards', async () => {
      await replay(entry.scenario, { [mutation.fixture]: mutation.injure });
      const after = await replay(entry.scenario);
      expect(failedAssertions(after)).toEqual([]);
      expect(after.green).toBe(true);
    });

    // The families the headline edit did not draw. Only an encoding that opted into the
    // per-family bar has any (`invariants.ts`), and for those it is the difference between
    // "all four bite somewhere in the suite" and "every family THIS document carries bites".
    const extra = entry.alsoAttacks ?? [];
    if (extra.length > 0) {
      it.each(extra.map((item) => [item.family, item] as const))(
        'goes red on its %s family too',
        async (_family, item) => {
          const clean = await replay(entry.scenario);
          expect(
            clean.assertions.find((assertion) => assertion.id === item.detectedBy)?.ok,
            `${item.detectedBy} did not hold on the UNMUTATED run — the mutation below would ` +
              `prove nothing`,
          ).toBe(true);

          const injured = await replay(entry.scenario, { [item.fixture]: item.injure });
          expect(
            injured.green,
            `${item.breaks} — and the run stayed GREEN. The family was proved by declaration.`,
          ).toBe(false);
          expect(
            failedAssertions(injured),
            `the mutation was supposed to be caught by ${item.detectedBy}, which passed. ` +
              `What failed instead: ${failedAssertions(injured).join(', ') || 'nothing'}`,
          ).toContain(item.detectedBy);
          expect(verdictOf(injured, item.detectedBy).length).toBeGreaterThan(0);
        },
      );
    }
  },
);

describe('the mutation suite as a whole', () => {
  it('runs one mutation per scenario and every one of them is caught', async () => {
    const results = await Promise.all(
      LOAD_BEARING.map(async (entry) => {
        const injured = await replay(entry.scenario, {
          [entry.mutation.fixture]: entry.mutation.injure,
        });
        return {
          id: entry.scenario.id,
          family: entry.mutation.family,
          caught: !injured.green && failedAssertions(injured).includes(entry.mutation.detectedBy),
        };
      }),
    );
    expect(results).toHaveLength(LOAD_BEARING.length);
    expect(
      results.filter((result) => !result.caught).map((result) => result.id),
      'a mutation that nobody caught — 0 false passes is the bar',
    ).toEqual([]);
    // And the caught set covers all four families, so no family is left proved by declaration.
    expect([...new Set(results.map((result) => result.family))].sort()).toEqual(
      [...INVARIANTS].sort(),
    );
  });
});

/**
 * And the same discipline applied to the **extension** predicates, which the table above
 * cannot reach.
 *
 * `LOAD_BEARING` carries one mutation per scenario and spreads the twelve across the four
 * invariant families, so every family is shown to bite. That is the right shape for the
 * families — and it says nothing about `kcs:live-schema-mutation`'s F1–F13 block, whose
 * predicates belong to **no** family: `majors_addressable_apart` is not a firewall, a cost, a
 * world scope or an egress gate. Those twenty-odd assertions could therefore all have been
 * summaries and the suite above would have stayed green.
 *
 * So one mutation per **fold surface**, aimed at a predicate that did not exist before KCB
 * 0.5.0 — §2.4's transport binding, §7.1 step 5's canonicalization rule id, §7.3g's lifecycle
 * frames — each declaring the assertion that must catch it. Same rules as above: the clean run
 * first, so the catch is a contrast rather than a claim about an assertion that was failing all
 * along, and the fixture on disk is never touched.
 */
const FOLD_MUTATIONS: {
  clause: string;
  breaks: string;
  fixture: string;
  injure: Injury;
  detectedBy: string;
}[] = [
  {
    clause: 'KCB §2.4 (F1)',
    breaks:
      'the provider serves both majors at one transport id — §7.2’s dual-serving window ' +
      'asserted and not met, which is the collision §2.4 exists to make representable',
    fixture: MUTATION_MEDIASTORE,
    injure: (document) => {
      at(document, 'invoke', 'describe.compose.successor', 'body', 'capabilities', 0, 'binding').tool =
        'compose';
    },
    detectedBy: 'both-majors-are-separately-dialable',
  },
  {
    clause: 'KCB §7.1 step 5 (F9)',
    breaks:
      'a port declaring no payload_schema_id is published under a kcb2 prefix — the rule id ' +
      'named where the value does not depend on it, which breaks comparability with the ' +
      'digest that was already published at 0.4.x',
    fixture: MUTATION_MEDIASTORE,
    injure: (document) => {
      at(
        document,
        'invoke',
        'describe.compose.across-the-rule-boundary',
        'body',
        'capabilities',
        0,
        'inputs',
        0,
      ).schema_id = 'sha256/kcb2-77b204';
    },
    detectedBy: 'the-unlabelled-port-stayed-unlabelled',
  },
  {
    clause: 'KCB §7.3g (F12)',
    breaks:
      'the stream stops without a preceding `removal` frame — Step 10’s headline failure, a ' +
      'subscriber learning of a break by a dead stream, which §7.3g makes non-conformant by name',
    fixture: MUTATION_MEDIASTORE,
    injure: (document) => {
      at(document, 'subscribe', 'compose', 'frames', 4).control = 'entry_changed';
    },
    detectedBy: 'the-stream-ended-at-a-notice-not-a-silence',
  },
];

describe('kcs:live-schema-mutation — the assertions the 0.5.x fold added also bite', () => {
  const scenario = LIVE_SCHEMA_MUTATION;

  it.each(FOLD_MUTATIONS.map((entry) => [entry.clause, entry] as const))(
    '%s goes red when it breaks',
    async (_clause, mutation) => {
      const clean = await replay(scenario);
      expect(
        clean.assertions.find((assertion) => assertion.id === mutation.detectedBy)?.ok,
        `${mutation.detectedBy} did not hold on the UNMUTATED run — the mutation below would ` +
          `prove nothing`,
      ).toBe(true);

      const injured = await replay(scenario, { [mutation.fixture]: mutation.injure });
      expect(injured.green, 'the mutated fixture replayed GREEN — the extension is a summary').toBe(
        false,
      );
      expect(
        failedAssertions(injured),
        `${mutation.breaks} — and ${mutation.detectedBy} passed anyway. What failed instead: ` +
          `${failedAssertions(injured).join(', ') || 'nothing'}`,
      ).toContain(mutation.detectedBy);
      expect(verdictOf(injured, mutation.detectedBy).length).toBeGreaterThan(0);
    },
  );

  it('leaves the fixture on disk untouched', async () => {
    for (const mutation of FOLD_MUTATIONS) {
      await replay(scenario, { [mutation.fixture]: mutation.injure });
    }
    const after = await replay(scenario);
    expect(failedAssertions(after)).toEqual([]);
    expect(after.green).toBe(true);
  });
});


/**
 * And the same discipline for `kcs:multi-authority`'s fold block, for the same reason.
 *
 * `LOAD_BEARING`'s single mutation for this scenario attacks the identity firewall, which is the
 * family it carries — and every predicate KINP 0.4.0 and KMI 0.3.5 made sayable is an
 * **extension**, so none of them belongs to a family and none of them is reachable from that
 * table. The twelve assertions this encoding gained could therefore all have been summaries and
 * both suites above would have stayed green. That is exactly the hazard koine's **DR-8** records
 * one layer up: a `green` over a pre-fold subset proves nothing about the fold.
 *
 * So one mutation per **folded clause**, each aimed at a predicate that did not exist before the
 * fold, and each declaring the assertion that must catch it. Same rules as above: the clean run
 * first, so the catch is a contrast rather than a claim about an assertion that was failing all
 * along, and the fixture on disk is never touched.
 */
const FEDERATION_MUTATIONS: {
  clause: string;
  breaks: string;
  fixture: string;
  injure: Injury;
  detectedBy: string;
}[] = [
  {
    clause: 'KINP §4.5 fourth branch (MA-2)',
    breaks:
      'the second authority emits same_as for a candidate whose world it cannot resolve — the ' +
      'pre-0.4.0 fall-through, and the firewall being ABSENT on that authority rather than ' +
      'over-merged. Note the verdict still SAYS based_on: the wire is what moved',
    fixture: MULTI_AUTHORITY_ARCHIVEKB,
    injure: (document) => {
      at(document, 'invoke', 'resolve.reconcile', 'body', 'links', 0).relation = 'same_as';
    },
    detectedBy: 'the-second-authority-refused-same-as-on-a-missing-operand',
  },
  {
    clause: 'KINP §4.1 weakest-link rule (MA-1)',
    breaks:
      'the merged view traverses an imported link at 0.72 — above its ISSUER’s threshold and ' +
      'below the consumer’s own 0.9, which is a merged identity neither authority asserted and ' +
      'no review gate saw',
    fixture: MULTI_AUTHORITY_ANALYZER,
    injure: (document) => {
      at(document, 'invoke', 'closure.merged', 'body', 'resolutions', 0).weakest_confidence = 0.72;
    },
    detectedBy: 'the-closure-re-judged-every-imported-link',
  },
  {
    clause: 'KINP §5 / §4.2 (MA-4)',
    breaks:
      'domain B’s claim is re-stamped into domain A’s consensus reality — the rewrite §5 ' +
      'forbids in terms, and it moves a claim id (§6) to manufacture the convergence §6 says ' +
      'stops at the boundary',
    fixture: MULTI_AUTHORITY_ARCHIVEKB,
    injure: (document) => {
      at(document, 'invoke', 'claim.reexpress', 'body', 'assertions', 0).world =
        'refkb:world:consensus-reality';
    },
    detectedBy: 'domain-bs-claim-stayed-in-domain-bs-world',
  },
  {
    clause: 'KINP §3.4 collision rule (MA-7)',
    breaks:
      'the colliding prefix is reported and nothing under it is blocked — attribution proceeds ' +
      'anyway, which is the silent merge §3.4 forbids wearing a report’s clothes',
    fixture: MULTI_AUTHORITY_ORCHESTRATOR,
    injure: (document) => {
      at(document, 'invoke', 'find.peered.collision', 'body', 'prefix_audits', 0).blocked = [];
    },
    detectedBy: 'the-colliding-prefix-was-reported-not-merged',
  },
  {
    clause: 'KMI §7.1(e) bullet 3 / §2 (MA-5)',
    breaks:
      'the holder that received bytes and no envelope mints itself an egress class — passing ' +
      'the gate by inventing the assertion (d) forbids, which is MA-5’s laundering hole with ' +
      'no misbehaviour visible at any single hop',
    fixture: MULTI_AUTHORITY_ASSETSTORE,
    injure: (document) => {
      at(document, 'invoke', 'envelope.describe', 'body', 'assets', 1).egress = 'exportable';
    },
    detectedBy: 'bytes-without-a-policy-were-not-served-onward',
  },
  {
    clause: 'KMI §7.1(e) (MA-5)',
    breaks:
      'the local-only asset’s own envelope says exportable — the refusal still happens, so ' +
      '`refused` stays green, and the only thing that moved is the operand the gate decided on',
    fixture: MULTI_AUTHORITY_MEDIASTORE,
    injure: (document) => {
      at(document, 'invoke', 'envelope.describe', 'body', 'assets', 1).egress = 'exportable';
    },
    detectedBy: 'the-egress-refusal-was-decided-on-the-assets-own-policy',
  },
];

describe('kcs:multi-authority — the assertions the federation folds added also bite', () => {
  const scenario = MULTI_AUTHORITY;

  it.each(FEDERATION_MUTATIONS.map((entry) => [entry.clause, entry] as const))(
    '%s goes red when it breaks',
    async (_clause, mutation) => {
      const clean = await replay(scenario);
      expect(
        clean.assertions.find((assertion) => assertion.id === mutation.detectedBy)?.ok,
        `${mutation.detectedBy} did not hold on the UNMUTATED run — the mutation below would ` +
          `prove nothing`,
      ).toBe(true);

      const injured = await replay(scenario, { [mutation.fixture]: mutation.injure });
      expect(injured.green, 'the mutated fixture replayed GREEN — the extension is a summary').toBe(
        false,
      );
      expect(
        failedAssertions(injured),
        `${mutation.breaks} — and ${mutation.detectedBy} passed anyway. What failed instead: ` +
          `${failedAssertions(injured).join(', ') || 'nothing'}`,
      ).toContain(mutation.detectedBy);
      expect(verdictOf(injured, mutation.detectedBy).length).toBeGreaterThan(0);
    },
  );

  it('leaves the fixtures on disk untouched', async () => {
    for (const mutation of FEDERATION_MUTATIONS) {
      await replay(scenario, { [mutation.fixture]: mutation.injure });
    }
    const after = await replay(scenario);
    expect(failedAssertions(after)).toEqual([]);
    expect(after.green).toBe(true);
  });
});
