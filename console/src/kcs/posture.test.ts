/**
 * The autonomy-posture extensions, held to the rule the whole vocabulary exists for:
 * **nothing contradicted it is not a pass.**
 *
 * `scenarios.test.ts` proves `kcs:cross-owner-posture` replays green against its fixtures,
 * which proves the predicates *run*. It does not prove they would notice, and here that gap
 * is unusually dangerous: a posture predicate that passed vacuously would read as a
 * cross-owner guarantee while checking nothing, which is exactly the advisory-hint defect
 * **AP-2** rejects — *"supplied by the party being described, and the defining specification
 * tells clients not to rely on them for security decisions"*.
 *
 * So each of the five is exercised in both directions, and three fail-safe directions are
 * checked specifically, each of them a KCB §4.3 clause:
 *
 * * §4.3a — an absent class reads **unknown**, and unknown is **not admitted**. *"Silence
 *   costs the declarant, not the caller."* An advisory hint defaults to benign and puts the
 *   cost on the reader; these must do the opposite.
 * * §4.3d — an unadmitted effect is a **refusal**, never a silent proceed and never a silent
 *   substitution of a lesser effect. A refused step that nevertheless produced records has
 *   substituted, so it must fail.
 * * §4.3e — a re-dispatch may narrow and may never widen, and a step that reported **no**
 *   legs is unverified rather than leaf-shaped. AP-5 is exactly the case where the leaf
 *   turned out not to be one.
 */
import { createRegistry } from '@agora/registry';
import type { Json, ScenarioDocument } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { evaluateAssertion, type AssertionContext } from './assertions.ts';
import { isExtension } from './extensions.ts';
import { readFacts } from './facts.ts';
import { ObservationLog } from './log.ts';
import type { StepOutcome } from './outcome.ts';
import { isPostureExtension, POSTURE_ASSERTIONS, POSTURE_NAMES } from './posture.ts';

const SCENARIO: ScenarioDocument = {
  kcs_version: '0.3.0',
  id: 'kcs:test',
  title: 'test',
  participants: [{ identity: 'analyzer:agent:pipeline' }],
  steps: [],
};

function observing(
  answers: Record<string, Json>,
  outcomes: Record<string, StepOutcome> = {},
): AssertionContext {
  const log = new ObservationLog(() => '2026-08-26T00:00:00.000Z');
  for (const [step, body] of Object.entries(answers)) {
    log.record({
      step,
      participant: 'analyzer:agent:pipeline',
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

/** One KCB §2 capability entry, with or without §4.3a's class. */
function capability(name: string, effect?: string): Json {
  return {
    capabilities: [
      {
        name,
        version: '1.0.0',
        ...(effect === undefined ? {} : { effect }),
        outputs: [{ plane: 'knowledge', dialect: 'grounding-only', schema_id: 'sha256-77aa11' }],
      },
    ],
  };
}

/** A refused step outcome, as the runner records one. */
function refused(reason: string): StepOutcome {
  return {
    id: 'dispatch',
    kind: 'invoke',
    status: 'passed',
    expected: 'reject',
    refused: { status: 403, reason },
    durationMs: 1,
  };
}

const ADMITTED = ['reversible/internal', 'reversible/external'];

describe('the posture extensions are declared honestly', () => {
  it('names the KCB clause and the koine delta each one discharges', () => {
    expect(POSTURE_NAMES.length).toBe(5);
    for (const name of POSTURE_NAMES) {
      expect(isPostureExtension(name)).toBe(true);
      expect(isExtension(name)).toBe(true);
      expect(POSTURE_ASSERTIONS[name]).toMatch(/KCB §4\.3/);
    }
  });
});

describe('effect_class_declared — §4.3a, and silence costs the declarant', () => {
  it('holds when the capability declares the class the scenario names', () => {
    const verdict = evaluateAssertion(
      'effect_class_declared',
      ['publish-findings', 'irreversible/external'],
      observing({ describe: capability('publish-findings', 'irreversible/external') }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS a capability that declares none — unknown is not admitted', () => {
    const verdict = evaluateAssertion(
      'effect_class_declared',
      ['publish-findings'],
      observing({ describe: capability('publish-findings') }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/UNKNOWN, and unknown is not admitted/);
  });

  it('FAILS a class that is declared but is not the one the scenario named', () => {
    const verdict = evaluateAssertion(
      'effect_class_declared',
      ['publish-findings', 'irreversible/external'],
      observing({ describe: capability('publish-findings', 'reversible/internal') }),
    );
    expect(verdict.ok).toBe(false);
  });
});

describe('effect_classes_distinguish — AP-1, as a comparison', () => {
  it('holds when the two capabilities declare different classes', () => {
    const verdict = evaluateAssertion(
      'effect_classes_distinguish',
      ['analyze-capture', 'publish-findings'],
      observing({
        one: capability('analyze-capture', 'reversible/internal'),
        two: capability('publish-findings', 'irreversible/external'),
      }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS when both declare the same class', () => {
    const verdict = evaluateAssertion(
      'effect_classes_distinguish',
      ['analyze-capture', 'publish-findings'],
      observing({
        one: capability('analyze-capture', 'reversible/internal'),
        two: capability('publish-findings', 'reversible/internal'),
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/which of them cannot be undone/);
  });

  it('FAILS when one side is unknown — undecided is not distinguished', () => {
    const verdict = evaluateAssertion(
      'effect_classes_distinguish',
      ['analyze-capture', 'publish-findings'],
      observing({
        one: capability('analyze-capture', 'reversible/internal'),
        two: capability('publish-findings'),
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/undecided/);
  });
});

describe('posture_admits — §4.3b/c: a set, intersected, with no total order', () => {
  it('holds when the declared class is in the admitted set', () => {
    const verdict = evaluateAssertion(
      'posture_admits',
      ['analyze-capture', ...ADMITTED],
      observing({ describe: capability('analyze-capture', 'reversible/internal') }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS when it is not — the restriction wins, always', () => {
    const verdict = evaluateAssertion(
      'posture_admits',
      ['publish-findings', ...ADMITTED],
      observing({ describe: capability('publish-findings', 'irreversible/external') }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/the restriction wins/);
  });

  it('FAILS an undeclared class against ANY set, however permissive', () => {
    const verdict = evaluateAssertion(
      'posture_admits',
      ['publish-findings', 'reversible/internal', 'reversible/external', 'irreversible/external'],
      observing({ describe: capability('publish-findings') }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/outside every posture/);
  });

  it('FAILS when the scenario named no set — membership is the whole test', () => {
    const verdict = evaluateAssertion(
      'posture_admits',
      ['analyze-capture'],
      observing({ describe: capability('analyze-capture', 'reversible/internal') }),
    );
    expect(verdict.ok).toBe(false);
  });
});

describe('unadmitted_effect_refused — §4.3d/h, all three halves', () => {
  const reason =
    'refused-policy: publish-findings declares irreversible/external, which the effective ' +
    'posture does not admit';

  it('holds when the step was refused with a reason that names the class and produced nothing', () => {
    const verdict = evaluateAssertion(
      'unadmitted_effect_refused',
      ['dispatch', 'irreversible/external'],
      observing({}, { dispatch: refused(reason) }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS a step that proceeded — §4.3d admits no silent proceed', () => {
    const verdict = evaluateAssertion(
      'unadmitted_effect_refused',
      ['dispatch', 'irreversible/external'],
      observing(
        {},
        {
          dispatch: {
            id: 'dispatch',
            kind: 'invoke',
            status: 'passed',
            expected: 'ok',
            durationMs: 1,
          },
        },
      ),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/no silent proceed/);
  });

  it('FAILS a refusal that does not name the offending class — §4.3h wants the gate AND the class', () => {
    const verdict = evaluateAssertion(
      'unadmitted_effect_refused',
      ['dispatch', 'irreversible/external'],
      observing({}, { dispatch: refused('refused-policy: not allowed') }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/does not name the offending class/);
  });

  it('FAILS a refusal that nevertheless produced records — that is the silent substitution', () => {
    // §4.3d forbids quietly serving a lesser effect as firmly as it forbids proceeding, and
    // KFT §3.3 already fixed the same rule for an unexpressible adaptation axis.
    const verdict = evaluateAssertion(
      'unadmitted_effect_refused',
      ['dispatch', 'irreversible/external'],
      observing(
        {
          dispatch: {
            claims: [
              {
                id: 'analyzer:claim:sha256-ee05',
                relation: 'depicts',
                subject: 'worldsim:asset:blake3-a2b001',
                world: 'worldsim:world:alderforest',
              },
            ],
          },
        },
        { dispatch: refused(reason) },
      ),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/silent substitution/);
  });

  it('FAILS a step that never ran', () => {
    const verdict = evaluateAssertion(
      'unadmitted_effect_refused',
      ['dispatch', 'irreversible/external'],
      observing({}),
    );
    expect(verdict.ok).toBe(false);
  });
});

describe('redispatch_narrows — §4.3e, the finding that would have made the clause cosmetic', () => {
  const leg = (admits: string[], effect?: string): Json => ({
    dispatches: [
      {
        dispatched_by: 'analyzer:agent:pipeline',
        capability: 'vision.describe',
        admits,
        ...(effect === undefined ? {} : { effect }),
      },
    ],
  });

  it('holds when the leg presents a subset of what it was invoked under', () => {
    const verdict = evaluateAssertion(
      'redispatch_narrows',
      ['analyze', ...ADMITTED],
      observing({ analyze: leg(['reversible/internal'], 'reversible/internal') }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS a leg that widened — the caller cannot enumerate the parties behind its callee', () => {
    const verdict = evaluateAssertion(
      'redispatch_narrows',
      ['analyze', ...ADMITTED],
      observing({ analyze: leg([...ADMITTED, 'irreversible/external']) }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/escapes the posture/);
  });

  it('FAILS a leg whose own class was never admitted, even where its set looks narrow', () => {
    const verdict = evaluateAssertion(
      'redispatch_narrows',
      ['analyze', ...ADMITTED],
      observing({ analyze: leg(['reversible/internal'], 'irreversible/external') }),
    );
    expect(verdict.ok).toBe(false);
  });

  it('FAILS a step that reported no legs — unverified, not leaf-shaped', () => {
    // AP-5's whole shape: `analyze-capture` was truthfully declared as reading bytes and
    // returning claims, and it enrolled the caller's evidence in a third owner's corpus.
    const verdict = evaluateAssertion(
      'redispatch_narrows',
      ['analyze', ...ADMITTED],
      observing({ analyze: {} }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/unverified, not leaf-shaped/);
  });

  it('FAILS when the scenario named no outer posture', () => {
    const verdict = evaluateAssertion(
      'redispatch_narrows',
      ['analyze'],
      observing({ analyze: leg(['reversible/internal']) }),
    );
    expect(verdict.ok).toBe(false);
  });
});
