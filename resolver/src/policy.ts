/**
 * The two normative decisions a reconciler makes, kept pure and away from the wire.
 *
 * 1. **Which relation** — `same_as` or `based_on` (identity.md §4.5, delta C). This is the
 *    firewall: `same_as` licenses fact transfer, `based_on` does not, so choosing wrong is
 *    how "fought a dragon" ends up on the real Napoleon.
 * 2. **Apply or queue** — the hybrid merge policy (§11 decision 2). Auto-apply above a
 *    per-world confidence threshold; route high-impact or below-threshold links to a review
 *    queue.
 *
 * Both are functions of the candidates and the policy alone — no I/O, no clock — because
 * "why did the resolver link these?" has to be answerable from the record afterwards.
 *
 * §4.5 gained a **fourth branch** at KINP 0.4.0 (MA-2) and it is the one that is easy to get
 * wrong, because with three branches it does not look like a hole. The first three read the
 * candidate's world and that world's inheritance mode (§5) and choose a relation; the fourth
 * says what to do when one of those two **operands is missing** — never `same_as`, whatever
 * the match score. That is deliberately *not* the third branch: the third is about a match the
 * resolver is unsure of, and no amount of confidence supplies an operand the rule never got.
 * {@link resolveWorld} is where the distinction is actually made here.
 */
import { worldOf } from '@agora/schemas';

import { CONSENSUS_REALITY, type LinkProposal, type ReconciliationCandidate } from './types.ts';

export interface MergePolicy {
  /** Auto-apply at or above this confidence; below it, queue for review. */
  threshold: number;
  /** Per-world overrides — §11 decision 2: "the threshold is configurable per world". */
  perWorld: Readonly<Record<string, number>>;
  /**
   * Worlds whose entities inherit identity from the world a reference was observed in
   * (§4.5). Inheritance policy is per-world metadata (§5), so it is configured, not guessed
   * — except for playthrough forks, which inherit by construction (see {@link inheritsIdentity}).
   */
  identityInheriting: readonly string[];
  /**
   * How far the top candidate must beat the runner-up to count as unambiguous. Two
   * near-tied candidates are the "ambiguous" case §4.5 sends to review rather than guessing
   * between — a coin flip here is a wrong `same_as` half the time.
   */
  ambiguityMargin: number;
  /** The world an id that is not named into one is read in (§5). */
  defaultWorld: string;
  /**
   * Which of §4.1's two permitted treatments of an **imported** `same_as` link this deployment
   * applies when computing a closure (MA-1). The spec offers exactly these two and no third:
   *
   * - `cut` — traverse only links issued by this consumer's own authority and present the other
   *   domains separately. The withheld links are still reported ({@link ResolvedIdentity.withheld}),
   *   so a cut closure is legible as cut rather than merely short.
   * - `re-evaluate` — traverse an imported link only once it clears **this** consumer's own
   *   threshold for the world, exactly as if it had been proposed under §4.5, and route
   *   anything below it to the review queue (§11 decision 2) instead of into the closure.
   *
   * `cut` is the default because it is the one that needs no judgement about somebody else's
   * link, and because it is what a deployment naming one authority already does by construction.
   */
  closureAcrossAuthorities: 'cut' | 're-evaluate';
}

export const DEFAULT_MERGE_POLICY: MergePolicy = {
  threshold: 0.9,
  perWorld: {},
  identityInheriting: [],
  ambiguityMargin: 0.05,
  defaultWorld: CONSENSUS_REALITY,
  closureAcrossAuthorities: 'cut',
};

export function mergePolicy(overrides: Partial<MergePolicy> = {}): MergePolicy {
  return { ...DEFAULT_MERGE_POLICY, ...overrides };
}

/** The confidence a link must clear in this world before it is applied unreviewed. */
export function thresholdFor(world: string, policy: MergePolicy): number {
  return policy.perWorld[world] ?? policy.threshold;
}

/** The world an id is read in: the one it is named into (§5), else the policy default. */
export function worldFor(id: string | undefined, policy: MergePolicy): string {
  return resolveWorld(id, policy).world;
}

/**
 * The world an id is read in, **and whether that is a resolution or a substitution** — the
 * operand §4.5's fourth branch needs (MA-2).
 *
 * `worldFor` has always answered with {@link MergePolicy.defaultWorld} for an id that names no
 * world, and for an id this deployment minted that is correct: §5 says an id not named into a
 * world is read in *the identity authority's* default real world, and this authority's default
 * real world is the one thing this deployment can speak for.
 *
 * It is exactly wrong one namespace over. §5 at 0.4.0: each holder of the identity-authority
 * role has its **own** `…:world:consensus-reality`, and "a consumer MUST NOT infer world
 * identity from the local part of a world id" — `archivekb:world:consensus-reality` is not
 * ours until a `world_aligns_with` link says so (§4.2, MA-4). So substituting *our* default for
 * a foreign id's missing world does not read that id's world; it **invents** one, and it
 * invents the very value that makes {@link inheritsIdentity} answer `true`. That is the hole
 * MA-2 closes: a high-confidence match against a candidate whose world we cannot resolve
 * satisfies the threshold and does not satisfy the rule.
 *
 * Hence: the default resolves an id in **this authority's own namespace** and substitutes for
 * any other. The substituted value is still returned — a caller that only wants a world to
 * display keeps the answer it had — but it is flagged, and the flag is what
 * {@link decideLink} fails closed on.
 */
export function resolveWorld(
  id: string | undefined,
  policy: MergePolicy,
): { world: string; resolved: boolean } {
  // Nothing to resolve, and nothing invented: §5's default IS the answer for a reference that
  // names no id at all, and it is this authority's own real world by definition.
  if (id === undefined) return { world: policy.defaultWorld, resolved: true };
  const named = worldOf(id);
  if (named !== undefined) return { world: named, resolved: true };
  const home = namespaceOf(policy.defaultWorld);
  const own = namespaceOf(id);
  return { world: policy.defaultWorld, resolved: own !== undefined && own === home };
}

/** The minting authority an id names (§3.4) — the first segment of any of §3's id forms. */
export function namespaceOf(id: string | undefined): string | undefined {
  if (id === undefined) return undefined;
  const [namespace] = id.split(':');
  return namespace === undefined || namespace === '' ? undefined : namespace;
}

/**
 * Does an identifier in `candidate`'s world denote the same referent as one in `observed`?
 *
 * True in three cases: the same world; a playthrough fork of it (§5 — a save file *forks*
 * the canon, so its entities are the canon's entities until overridden, which is inheritance
 * by construction rather than by configuration); or a world the operator has declared
 * identity-inheriting.
 */
export function inheritsIdentity(observed: string, candidate: string, policy: MergePolicy): boolean {
  if (observed === candidate) return true;
  if (isForkOf(observed, candidate)) return true;
  return policy.identityInheriting.includes(candidate);
}

/** `worldsim:world:alderforest#save-7f` and `worldsim:world:alderforest` — same canon (§5). */
export function isForkOf(a: string, b: string): boolean {
  return a !== b && baseWorld(a) === baseWorld(b);
}

function baseWorld(world: string): string {
  const [base] = world.split('#');
  return base as string;
}

export interface LinkDecision {
  /** The world the reference was observed in (§5). */
  world: string;
  /**
   * True when {@link world} was **substituted** rather than read — the observed half of §4.5's
   * fourth-branch operand (MA-2). Absent means the caller stated the world, which is a
   * resolution: a caller that names a world has answered the question the branch asks.
   */
  worldUnresolved?: boolean | undefined;
  candidates: readonly ReconciliationCandidate[];
  /** The provisional local being reconciled (§6), when the caller minted one. */
  subject?: string | undefined;
  /**
   * Candidates already reachable from the subject *only* through `based_on` edges. §4.5:
   * such a candidate "is never promoted to `same_as` by transitivity" — the fiction that
   * was modeled on Napoleon does not become Napoleon because a matcher likes the name.
   */
  lineageOnly?: readonly string[];
  policy: MergePolicy;
}

/**
 * Pick a relation and decide whether to apply it — the whole of §4.5 plus §11 decision 2.
 *
 * The order matters. Ambiguity is checked before anything else, because "which candidate"
 * is upstream of "which relation": a resolver that picks a relation for the wrong entity
 * has produced a confident, well-reasoned, wrong link.
 */
export function decideLink(input: LinkDecision): LinkProposal {
  const { candidates, policy, subject, world } = input;
  const [top, runnerUp] = candidates;
  if (top === undefined) {
    return { relation: null, subject, confidence: 0, review: false, why: 'no candidate matched' };
  }
  if (runnerUp !== undefined && top.confidence - runnerUp.confidence < policy.ambiguityMargin) {
    return {
      relation: null,
      subject,
      confidence: top.confidence,
      review: true,
      why:
        `ambiguous: ${top.id} and ${runnerUp.id} are within ${policy.ambiguityMargin} ` +
        `(${top.confidence} vs ${runnerUp.confidence}) — queued rather than guessed (§4.5)`,
    };
  }

  const lineageOnly = input.lineageOnly ?? [];
  const inherits = inheritsIdentity(world, top.world, policy);
  const crossesWorlds = top.world !== world;
  let relation: 'same_as' | 'based_on' = inherits ? 'same_as' : 'based_on';
  let why = inherits
    ? `${top.world} inherits identity from ${world} (§4.5)`
    : `${top.world} does not inherit identity from ${world} — lineage only (§4.5)`;
  if (relation === 'same_as' && lineageOnly.includes(top.id)) {
    relation = 'based_on';
    why = `${top.id} is reachable only through an existing based_on chain — never promoted by transitivity (§4.5)`;
  }

  // §4.5's fourth branch, fail-closed (MA-2). Checked AFTER the relation is chosen and before
  // anything is applied, because it is not a competing rule — it is the statement that the rule
  // above ran without one of its inputs. `based_on` and review, never `same_as`, irrespective
  // of the match score: the third branch already covers a score we distrust, and a missing
  // operand is not a low score.
  const missing = unresolvedOperand(input, top);
  if (missing !== undefined) {
    return {
      relation: 'based_on',
      subject,
      object: top.id,
      confidence: top.confidence,
      review: true,
      why:
        `${missing} — §4.5 cannot choose a relation without it, so this is based_on and queued, ` +
        `never same_as, irrespective of the ${top.confidence} match (§4.5 fourth branch)`,
    };
  }

  const threshold = thresholdFor(world, policy);
  const proposal: LinkProposal = {
    relation,
    subject,
    object: top.id,
    confidence: top.confidence,
    review: false,
    why,
  };
  if (top.confidence < threshold) {
    return { ...proposal, review: true, why: `${why}; below the ${threshold} threshold for ${world}` };
  }
  // High-impact (§11 decision 2): a `same_as` that crosses a world boundary licenses facts
  // to flow between two worlds on the strength of configured inheritance metadata. A fork
  // inherits by construction and needs no such trust, so it is not high-impact.
  if (relation === 'same_as' && crossesWorlds && !isForkOf(world, top.world)) {
    return {
      ...proposal,
      review: true,
      why: `${why}; a same_as from ${world} into ${top.world} transfers facts across worlds — high-impact (§11 decision 2)`,
    };
  }
  return proposal;
}

/**
 * Which of §4.5's two operands is missing, in one phrase, or `undefined` when both are in hand.
 *
 * The rule reads **the candidate's world** and **that world's inheritance mode** (§5). Only the
 * first of the two can actually go missing in this build, and that is a property of how the
 * mode is held here rather than a reading of the spec: {@link MergePolicy.identityInheriting}
 * is a **closed** list an operator configures, so a world absent from it is configured *not* to
 * inherit — an answer, not a gap — and §5's two by-construction cases (the same world, and a
 * playthrough fork of it) carry their mode in the id. A deployment that ever learns inheritance
 * modes over the wire instead — the route §4.5 explicitly defers (DEFER-A) — grows a third
 * arm here, and that is the change that makes the second operand missable.
 */
function unresolvedOperand(
  input: LinkDecision,
  top: ReconciliationCandidate,
): string | undefined {
  if (top.worldUnresolved === true) {
    return (
      `the world of candidate ${top.id} could not be resolved — ${top.world} is this ` +
      `deployment's default substituted for a world the candidate never named (§5)`
    );
  }
  if (input.worldUnresolved === true) {
    return (
      `the world the reference was observed in could not be resolved — ${input.world} is this ` +
      `deployment's default substituted for a world nothing named (§5)`
    );
  }
  return undefined;
}
