/**
 * The console extensions, in one list — KCS §7 open question 1's escape hatch, both chapters.
 *
 * `assertions.ts` needs a single vocabulary to look a predicate up in, and the escape hatch
 * has grown a second chapter, so the merge lives here rather than in either chapter or in
 * `assertions.ts` itself:
 *
 * * `./versioning.ts` — **KCB §7**, the capability-lifecycle predicates
 *   `e2e-live-schema-mutation.md` finding **V-8** is the record for. §5's control-plane group
 *   predates KCB §7 entirely.
 * * `./authority.ts` — **KCB §3.1 / KMI §7.1**, the authority-boundary predicates
 *   `e2e-multi-authority.md` finding **MA-11** is the record for. Every §5 predicate was
 *   written for a fabric with one holder of each authority role.
 * * `./flow.ts` — **KCB §4.2**, the subscription-flow predicates
 *   `kcb-subscription-firehose.md` finding **BP-6** is the record for. §5's predicates range
 *   over interactions between participants and a stalled transport window is not one; it is
 *   §4.2d's in-band control frame that supplies the handle.
 * * `./posture.ts` — **KCB §4.3**, the autonomy-posture predicates
 *   `kcb-cross-owner-posture.md` findings **AP-1/AP-7** are the record for. §5's
 *   control-plane group is about spend and reachability, which AP-1 is precisely the axis
 *   the fabric already expressed.
 *
 * Both findings file their gap the same way — as *evidence for* KCS open question 1 (*"fixed
 * core + an escape hatch"*), never as a demand on a ratified spec — and both are held to the
 * same three rules, which is the whole reason they are extensions and not additions:
 *
 * 1. §5's vocabulary stays a **closed list of seventeen**, cited to koine and asserted against
 *    it by `assertions.test.ts`. Extending it here would be agora re-specifying a ratified
 *    contract, which ADR-0001 puts in koine and not in a runtime.
 * 2. These names are reported **as extensions**, so a reader of a report can see that a
 *    scenario asserted something KCS 0.3.0 cannot say.
 * 3. An unknown predicate still fails and a declared-but-unimplemented one is still pending.
 *    The hatch widens what can be *said*, never what can quietly *pass*.
 *
 * A name may be declared in exactly one chapter — a collision would make "which evaluator ran"
 * depend on merge order, and `assertions.test.ts` fails on one.
 */
import {
  AUTHORITY_ASSERTIONS,
  AUTHORITY_EVALUATORS,
  AUTHORITY_NAMES,
} from './authority.ts';
import type { Evaluator } from './assertions.ts';
import { FLOW_ASSERTIONS, FLOW_EVALUATORS, FLOW_NAMES } from './flow.ts';
import { POSTURE_ASSERTIONS, POSTURE_EVALUATORS, POSTURE_NAMES } from './posture.ts';
import {
  EXTENSION_ASSERTIONS as VERSIONING_ASSERTIONS,
  EXTENSION_EVALUATORS as VERSIONING_EVALUATORS,
  EXTENSION_NAMES as VERSIONING_NAMES,
} from './versioning.ts';

/** Every console extension, mapped to the koine finding it discharges. */
export const EXTENSION_ASSERTIONS: Record<string, string> = {
  ...VERSIONING_ASSERTIONS,
  ...AUTHORITY_ASSERTIONS,
  ...FLOW_ASSERTIONS,
  ...POSTURE_ASSERTIONS,
};

/** Every extension predicate this build declares, chapter by chapter, in declaration order. */
export const EXTENSION_NAMES: readonly string[] = [
  ...VERSIONING_NAMES,
  ...AUTHORITY_NAMES,
  ...FLOW_NAMES,
  ...POSTURE_NAMES,
];

export const EXTENSION_EVALUATORS: Record<string, Evaluator> = {
  ...VERSIONING_EVALUATORS,
  ...AUTHORITY_EVALUATORS,
  ...FLOW_EVALUATORS,
  ...POSTURE_EVALUATORS,
};

/** True when `predicate` is a console extension rather than KCS §5 vocabulary. */
export function isExtension(predicate: string): boolean {
  return predicate in EXTENSION_ASSERTIONS;
}
