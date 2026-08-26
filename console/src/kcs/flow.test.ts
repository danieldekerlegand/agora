/**
 * The subscription-flow extensions, held to the rule the whole vocabulary exists for:
 * **nothing contradicted it is not a pass.**
 *
 * `scenarios.test.ts` proves `kcs:subscription-firehose` replays green against its fixtures,
 * which proves the predicates *run*. It does not prove they would notice. Every one of the
 * five here turns on a **fail-safe direction** that a lenient implementation would get
 * backwards, and each of those directions is a KCB §4.2 clause rather than a preference:
 *
 * * §4.2a — an absent `volume` reads **unknown**, never *low*. So a port that declares
 *   nothing must fail `subscription_volume_declared`, and a pair one of whose halves is
 *   unknown must fail `volume_distinguishes`: undecided is not distinguished.
 * * §4.2c — a producer MUST answer `resumed` / `gap-unavailable` / `resume-unsupported`,
 *   **never with silence**. So a stream that carried a request and no answer must fail.
 * * §4.2d — the channel is between the two peers, on the binding's own axis (BP-5). So a
 *   stream carrying only producer→subscriber frames must fail: a brake the subscriber
 *   cannot pull is the parking assignment ADR-0001 forbids, one layer down.
 * * §4.2b — lossless-vs-lossy is the governing question, so an adaptation that says
 *   *neither* is the silence the clause closes, not an unremarkable case.
 */
import { createRegistry } from '@agora/registry';
import type { Json, ScenarioDocument } from '@agora/schemas';
import { describe, expect, it } from 'vitest';

import { evaluateAssertion, type AssertionContext } from './assertions.ts';
import { isExtension } from './extensions.ts';
import { readFacts } from './facts.ts';
import { FLOW_ASSERTIONS, FLOW_NAMES, isFlowExtension } from './flow.ts';
import { ObservationLog } from './log.ts';

const SCENARIO: ScenarioDocument = {
  kcs_version: '0.3.0',
  id: 'kcs:test',
  title: 'test',
  participants: [{ identity: 'worldsim:agent:author' }],
  steps: [],
};

/** A context whose log carries one answer per named step. */
function observing(answers: Record<string, Json>): AssertionContext {
  const log = new ObservationLog(() => '2026-08-26T00:00:00.000Z');
  for (const [step, body] of Object.entries(answers)) {
    log.record({
      step,
      participant: 'worldsim:agent:author',
      direction: 'response',
      entities: [],
      detail: {},
      facts: readFacts(body),
    });
  }
  return {
    scenario: SCENARIO,
    outcomes: new Map(),
    log,
    registry: createRegistry(),
  };
}

/** One KCB §2 capability entry, with or without §4.2a's envelope on its port. */
function port(name: string, volume?: Record<string, number>): Json {
  return {
    capabilities: [
      {
        name,
        version: '1.0.0',
        outputs: [
          {
            plane: 'knowledge',
            dialect: 'grounding-only',
            shape: 'world-state-delta',
            schema_id: 'sha256-8b40cc',
            ...(volume === undefined ? {} : { volume }),
          },
        ],
      },
    ],
  };
}

const FIREHOSE = { rate: 4, bytes: 6_291_456, references: 120, cost: 12 };
const TRICKLE = { rate: 0.0001, bytes: 4096, references: 0, cost: 1 };

describe('the flow extensions are declared honestly', () => {
  it('names the KCB clause and the koine delta each one discharges', () => {
    expect(FLOW_NAMES.length).toBe(5);
    for (const name of FLOW_NAMES) {
      expect(isFlowExtension(name)).toBe(true);
      // Merged into the one vocabulary `assertions.ts` looks a predicate up in, and reported
      // as an extension — a scenario using one is saying something KCS §5 cannot.
      expect(isExtension(name)).toBe(true);
      expect(FLOW_ASSERTIONS[name]).toMatch(/KCB §4\.2/);
    }
  });
});

describe('subscription_volume_declared — §4.2a, and absent means unknown', () => {
  it('holds when the port declares an envelope', () => {
    const verdict = evaluateAssertion(
      'subscription_volume_declared',
      ['alderforest.stream'],
      observing({ describe: port('alderforest.stream', FIREHOSE) }),
    );
    expect(verdict.ok).toBe(true);
    expect(verdict.support.length).toBeGreaterThan(0);
  });

  it('FAILS a port that declares none — BP-1 in one predicate', () => {
    const verdict = evaluateAssertion(
      'subscription_volume_declared',
      ['alderforest.stream'],
      observing({ describe: port('alderforest.stream') }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/UNKNOWN, never as low/);
  });

  it('fails a capability the run never observed rather than passing vacuously', () => {
    const verdict = evaluateAssertion(
      'subscription_volume_declared',
      ['alderforest.stream'],
      observing({}),
    );
    expect(verdict.ok).toBe(false);
  });
});

describe('volume_distinguishes — the comparison the subscriber could not make', () => {
  it('holds when a firehose and a trickle declare different envelopes', () => {
    const verdict = evaluateAssertion(
      'volume_distinguishes',
      ['alderforest.stream', 'consensus-reality.stream'],
      observing({
        one: port('alderforest.stream', FIREHOSE),
        two: port('consensus-reality.stream', TRICKLE),
      }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS when both declare the same envelope — that is one firehose, not two ports told apart', () => {
    const verdict = evaluateAssertion(
      'volume_distinguishes',
      ['alderforest.stream', 'consensus-reality.stream'],
      observing({
        one: port('alderforest.stream', FIREHOSE),
        two: port('consensus-reality.stream', FIREHOSE),
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/tells a firehose from a trickle|nothing in the declaration/);
  });

  it('FAILS when one side is unknown — undecided is not distinguished', () => {
    const verdict = evaluateAssertion(
      'volume_distinguishes',
      ['alderforest.stream', 'consensus-reality.stream'],
      observing({
        one: port('alderforest.stream', FIREHOSE),
        two: port('consensus-reality.stream'),
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/undecided/);
  });
});

describe('backpressure_answered — §4.2c/d, and silence is a failure', () => {
  const asked = {
    control_frames: [{ control: 'resume', direction: 'to-producer', basis: 'w:pack:sha256-1' }],
  };

  it('holds when the subscriber asked and the producer answered one of the three', () => {
    const verdict = evaluateAssertion(
      'backpressure_answered',
      ['stream'],
      observing({
        stream: {
          control_frames: [
            { control: 'resume', direction: 'to-producer', basis: 'w:pack:sha256-1' },
            { control: 'resume', direction: 'to-subscriber', answer: 'resumed' },
          ],
        },
      }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS on silence — the clause that makes a gap detectable at all', () => {
    const verdict = evaluateAssertion('backpressure_answered', ['stream'], observing({ stream: asked }));
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/forbids silence/);
  });

  it('FAILS an answer outside §4.2c’s closed set', () => {
    const verdict = evaluateAssertion(
      'backpressure_answered',
      ['stream'],
      observing({
        stream: {
          control_frames: [
            { control: 'resume', direction: 'to-producer' },
            { control: 'resume', direction: 'to-subscriber', answer: 'maybe-later' },
          ],
        },
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/permits only/);
  });

  it('FAILS when only the producer spoke — BP-5, one layer down', () => {
    // A brake the subscriber cannot pull is the parking assignment ADR-0001 forbids: §4.2d
    // puts the channel on the binding's own axis precisely so no third party is needed.
    const verdict = evaluateAssertion(
      'backpressure_answered',
      ['stream'],
      observing({
        stream: {
          control_frames: [{ control: 'backpressure', direction: 'to-subscriber', answer: 'resumed' }],
        },
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/none of them toward the producer/);
  });

  it('FAILS a step that carried no control frame at all', () => {
    const verdict = evaluateAssertion('backpressure_answered', ['stream'], observing({ stream: {} }));
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/nothing was signalled/);
  });
});

describe('lossless_adaptation — §4.2b’s governing question', () => {
  it('holds when the producer reported the adaptation as lossless', () => {
    const verdict = evaluateAssertion(
      'lossless_adaptation',
      ['stream'],
      observing({
        stream: {
          control_frames: [{ control: 'backpressure', direction: 'to-subscriber', lossless: true }],
        },
      }),
    );
    expect(verdict.ok).toBe(true);
  });

  it('FAILS a lossy one — a retraction is never shed, and a merge past a gap leaves no hole', () => {
    const verdict = evaluateAssertion(
      'lossless_adaptation',
      ['stream'],
      observing({
        stream: {
          control_frames: [{ control: 'backpressure', direction: 'to-subscriber', lossless: false }],
        },
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/never permits shedding a retraction/);
  });

  it('FAILS an adaptation that says neither — that is the silence §4.2b closes', () => {
    const verdict = evaluateAssertion(
      'lossless_adaptation',
      ['stream'],
      observing({ stream: { control_frames: [{ control: 'backpressure' }] } }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/lossless or lossy/);
  });
});

describe('fanout_bounded — §4.2f, the hop BP-4 found unbounded', () => {
  it('holds when the declared fan-out sits under the subscriber’s own bound', () => {
    const verdict = evaluateAssertion(
      'fanout_bounded',
      ['alderforest.stream', 480],
      observing({ describe: port('alderforest.stream', FIREHOSE) }),
    );
    expect(verdict.ok).toBe(true);
    expect(verdict.detail).toMatch(/480 fetch\/s/);
  });

  it('FAILS when it does not', () => {
    const verdict = evaluateAssertion(
      'fanout_bounded',
      ['alderforest.stream', 100],
      observing({ describe: port('alderforest.stream', FIREHOSE) }),
    );
    expect(verdict.ok).toBe(false);
  });

  it('FAILS a port that declares no reference count — discoverable only by running', () => {
    const verdict = evaluateAssertion(
      'fanout_bounded',
      ['alderforest.stream', 480],
      observing({ describe: port('alderforest.stream', { rate: 4 }) }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.detail).toMatch(/discoverable only by running/);
  });
});
