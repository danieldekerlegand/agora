/**
 * The authority-boundary assertions — the second chapter of KCS §7 open question 1's
 * **escape hatch**, and nothing more.
 *
 * ## Why this file exists and why it is not `assertions.ts`
 *
 * `koine/scenarios/e2e-multi-authority.md` break-tests the three federation §-edits
 * [ADR-0012](../../../../koine/decisions/ADR-0012-federated-authority-roles.md) licensed —
 * KINP §11 decision 1, KCB §3.1, KMI §7.1 — and ends with finding **MA-11**: encoding that
 * pass as a KCS document needs ten assertions, and *five of them have no predicate* while
 * three more borrow a neighbour's meaning. The reason is structural, and the prose states it
 * plainly: every KCS §5 predicate was written for a fabric with **one** holder of each
 * authority role, so *this entry came from that peer*, *this closure stayed inside one
 * authority*, *these bytes verified*, *this fetch was refused at a domain edge* are all
 * unassertable. MA-11 files that as **evidence for KCS open question 1** (*"a fixed
 * vocabulary vs. a small predicate DSL … Leaning: fixed core + an escape hatch"*),
 * explicitly **not** as a demand on a ratified spec — the same disposition, and the same
 * class of gap, as delta **V-8** in `e2e-live-schema-mutation.md`.
 *
 * So these are the escape hatch again, and `./versioning.ts`'s reasoning applies unchanged:
 *
 * * §5's vocabulary is a **closed list**, cited to koine and asserted against it by
 *   `vocabulary.test.ts`. Adding a predicate to it here would be agora re-specifying a
 *   ratified contract, which ADR-0001 puts in koine and not in a runtime.
 * * These names are **console extensions**, reported as such (`./extensions.ts` is what
 *   merges the chapters into the one list `assertions.ts` consults).
 * * An unknown predicate still **fails**, and a declared-but-unimplemented extension is still
 *   **pending**. The escape hatch widens what can be said; never what can quietly pass.
 *
 * ## Two vintages, and the line between them is the point
 *
 * The first four predicates were written in **2026-08**, against a pass that had **not** come
 * out clean: MA-1…MA-11 open, six blocking, none folded. They are therefore exactly the
 * federation properties koine's pass attacked and could not break, and a predicate for *the
 * merged closure stays inside one authority* (MA-1) or *the egress policy travelled with the
 * bytes* (MA-5) was deliberately absent, because writing one would have asserted a property
 * today's contracts did not have.
 *
 * | Predicate | KMI/KCB clause | What held under attack |
 * |---|---|---|
 * | `asset_id_stable_across_holders` | KMI §7.1(a) | the `asset` id is the hash of the bytes, so it is byte-identical in every store |
 * | `replicated_bytes_verified` | KMI §7.1(c) | corrupted bytes are rejected on receipt, and no id is re-minted for them |
 * | `copy_is_not_lineage` | KMI §7.1(d) | holding a copy is not a `derived_from`/`variant_of`/`excerpt_of` edge |
 * | `peer_entries_unreconciled` | KCB §3.1(d) | two authorities' entries for one capability both come back, ranked, never silently collapsed |
 *
 * **Those deltas have since been folded**, and the eleven below are what the fold makes
 * sayable. KINP **0.4.0** folded MA-1, MA-2, MA-3, MA-4 and MA-7; KMI **0.3.5** folded MA-5.
 * koine's **DR-8** is the record that this chapter's own encoding predated both and asserted
 * none of them — a green run over the pre-fold subset, which proves nothing about the fold. So
 * the second block reads as assertions of ratified text rather than as regression guards:
 *
 * | Predicate | Clause | Folded at |
 * |---|---|---|
 * | `closure_carries_weakest_link` | KINP §4.1 — a multi-authority view carries its weakest issuer and lowest confidence | KINP 0.4.0 (MA-1) |
 * | `closure_bounded_at_the_authority_boundary` | KINP §4.1 — cut at the boundary, or re-evaluate each imported link against your own threshold | KINP 0.4.0 (MA-1) |
 * | `no_sameas_on_unresolvable_operand` | KINP §4.5's fourth branch — never `same_as` on a missing operand, irrespective of score | KINP 0.4.0 (MA-2) |
 * | `world_alignment_asserted` | KINP §4.2/§5 — `world_aligns_with`, asserted and never assumed from a local part | KINP 0.4.0 (MA-4) |
 * | `world_alignment_is_not_identity` | KINP §4.2/§5 — the alignment licenses no fact transfer and rewrites neither world | KINP 0.4.0 (MA-4) |
 * | `convergence_is_domain_scoped` | KINP §6 — two domains mint two claim ids for one fact, and that is conformant | KINP 0.4.0 (MA-3) |
 * | `prefix_disjointness_established` | KINP §3.4 — the non-federated commons, checked before a namespace-attributed merge | KINP 0.4.0 (MA-7) |
 * | `prefix_collision_reported` | KINP §3.4 — a colliding prefix blocks attribution; never merged, preferred or rewritten | KINP 0.4.0 (MA-7) |
 * | `policy_travelled_with_the_copy` | KMI §7.1(d) — the §2 `license`/`egress` pair is the one thing that accompanies a replication | KMI 0.3.5 (MA-5) |
 * | `egress_refused_on_its_own_policy` | KMI §7.1(e) — the gate decides on the asset's **own** egress class, not only the domain's | KMI 0.3.5 (MA-5) |
 * | `no_policy_no_onward_serve` | KMI §7.1(e) bullet 3 / §2 — bytes with no policy fail closed; absent is not `exportable` | KMI 0.3.5 (MA-5) |
 *
 * **What is still deliberately absent, and why**, because the line has to stay legible after it
 * moves once:
 *
 * * **KMI 0.3.8's MA-13 ranking rule** — *the most restrictive of two conformant pairs governs,
 *   per axis* — is past `schemas/src/versions.ts`'s KMI pin of **0.3.5**. Advancing an assertion
 *   past the pin is the same error one layer down as citing a green run as a fold.
 * * **MA-19 and MA-20 are open at 0.3.8.** No wire shape is fixed for the pair that travels, so
 *   it arrives unattributable (MA-20); and (e)'s per-axis rule can compose a pair no participant
 *   asserted, which (d) forbids to travel (MA-19). Nothing here asserts either.
 * * **KCB's merge side — MA-14, MA-15, MA-16 — is open at 0.5.x.** `peer_entries_unreconciled`
 *   stays exactly as narrow as it was: plurality and ranking, never attribution.
 *
 * ## What they read
 *
 * `ObservedAsset`, `ObservedLink`, `ObservedCapability`, `ObservedResolution` and
 * `ObservedPrefixAudit` sightings off the observation log (`facts.ts`) — what a peer **stated**
 * in a KMI/KINP/KCB shape on a card or in an answer the console fetched itself. No hash is
 * recomputed here: KMI §7.1(c)'s verification is the *receiving store's* to run, and a property
 * computed from the console's own arithmetic would be a test of this file rather than of the
 * fabric. The last two shapes exist because §4.1's closure and §3.4's audit are **computations a
 * consumer reports** rather than records anyone writes back, so a walk that stopped at the links
 * would see both as nothing at all.
 */
import type { Json } from '@agora/schemas';

import type { AssertionContext, Evaluator } from './assertions.ts';
import {
  claimIdentity,
  LINEAGE_RELATIONS,
  type ObservedAsset,
  type ObservedPrefixAudit,
  type ObservedResolution,
} from './facts.ts';
import type { Observation, Sighting } from './log.ts';

/**
 * The extension vocabulary, by the koine finding each one discharges. Kept beside the
 * evaluators so a name can never be declared without saying which break it exists for.
 */
export const AUTHORITY_ASSERTIONS: Record<string, string> = {
  asset_id_stable_across_holders:
    'KMI §7.1(a) — the same bytes carry the same `asset` id in every store, so a replicated ' +
    'copy is the same asset rather than a new one (e2e-multi-authority Step 8, MA-11 row 8)',
  replicated_bytes_verified:
    'KMI §7.1(c) — a receiver verifies bytes against the id before serving or retaining them ' +
    'and REJECTS on mismatch, re-minting nothing (e2e-multi-authority Step 8, MA-11 row 8)',
  copy_is_not_lineage:
    'KMI §7.1(d) — holding a replicated copy is not a §3 lineage edge, and no envelope or ' +
    'prov is synthesized for it (e2e-multi-authority Step 8)',
  peer_entries_unreconciled:
    'KCB §3.1(d) — two authorities naming the same capability are BOTH returned, ranked by ' +
    '§3 rules, never silently reconciled (e2e-multi-authority Step 5, MA-11 row 5)',

  // ---- KINP 0.4.0's federation fold: the five clauses the encoding predated (DR-8). ----
  closure_carries_weakest_link:
    'KINP §4.1 (MA-1) — a view reached over a MULTI-AUTHORITY path carries the weakest ' +
    'issuer and the lowest confidence on that path, so a consumer can tell what it rests on ' +
    '(e2e-multi-authority Step 3)',
  closure_bounded_at_the_authority_boundary:
    'KINP §4.1 (MA-1) — the consumer applied one of the two permitted treatments of an ' +
    'imported link: CUT the closure at the boundary and report what it withheld, or ' +
    'RE-EVALUATE each imported link against its own threshold (e2e-multi-authority Step 3)',
  no_sameas_on_unresolvable_operand:
    'KINP §4.5 fourth branch (MA-2) — where the candidate\u2019s world, or that world\u2019s ' +
    'inheritance mode, cannot be resolved the resolver MUST NOT emit same_as, irrespective ' +
    'of the match score (e2e-multi-authority Step 2)',
  world_alignment_asserted:
    'KINP §4.2 / §5 (MA-4) — that two authorities\u2019 default real worlds denote the same ' +
    'context is ASSERTED as a world_aligns_with link carrying confidence and provenance, ' +
    'never assumed from the local part of a world id (e2e-multi-authority Step 4)',
  world_alignment_is_not_identity:
    'KINP §4.2 firewall note / §5 (MA-4) — the alignment licenses no fact transfer: neither ' +
    'world was rewritten into the other and no same_as links them (e2e-multi-authority Step 4)',
  convergence_is_domain_scoped:
    'KINP §6 (MA-3) — two domains minting one fact mint two claim ids, each re-expressed ' +
    'against the re-expressing participant\u2019s OWN authority domain, and that is ' +
    'conformant rather than a defect (e2e-multi-authority Step 4)',
  prefix_disjointness_established:
    'KINP §3.4 (MA-7) — prefix disjointness is established BEFORE a result set attributed by ' +
    'namespace is merged, over the namespaces the merge ranges across (e2e-multi-authority Step 5)',
  prefix_collision_reported:
    'KINP §3.4 (MA-7) — a prefix naming a different minting authority in each domain is a ' +
    'reportable defect that blocks attribution under it, never resolved by silently merging, ' +
    'preferring either, or rewriting one side (e2e-multi-authority Step 5)',

  // ---- KMI 0.3.5's MA-5 fold: the §2 pair, and the two §7.1 clauses that read it. ----
  policy_travelled_with_the_copy:
    'KMI §7.1(d) at 0.3.5 (MA-5) — the §2 license/egress pair is the single thing permitted ' +
    'to accompany a replication besides the bytes, and it arrives unchanged on a copy whose ' +
    'asset id has not moved (e2e-multi-authority Step 8)',
  egress_refused_on_its_own_policy:
    'KMI §7.1(e) at 0.3.5 (MA-5) — the egress gate has an OPERAND: the refusal at an ' +
    'authority boundary is decided on the asset\u2019s own egress class, not merely on the ' +
    'serving domain\u2019s policy (e2e-multi-authority Step 9)',
  no_policy_no_onward_serve:
    'KMI §7.1(e) bullet 3 / §2 at 0.3.5 (MA-5) — a holder with bytes and NO governing policy ' +
    'fails closed across an authority boundary and synthesizes no pair to pass the gate; ' +
    'absent is not exportable (e2e-multi-authority Step 9)',
};

/** Every authority-boundary extension this build declares, in declaration order. */
export const AUTHORITY_NAMES: readonly string[] = Object.keys(AUTHORITY_ASSERTIONS);

export const AUTHORITY_EVALUATORS: Record<string, Evaluator> = {
  /**
   * §7.1(a), the clause the whole of KMI's federation rests on: *"the same bytes carry the
   * same id in every store — identity is a property of the content, not of the holder."*
   *
   * Encoded as the comparison a consumer can actually make: the asset as **two different
   * steps** observed it, one per holder. Equal ids is the property; a store that namespaced,
   * scoped or re-minted its copy would show up here as two ids for one asset, which is
   * exactly the second identity regime §7.1(a) forbids.
   *
   * Both sightings are required. One holder is not a federation, and an assertion that
   * passed on a single observation would be reporting a cross-store property nobody crossed.
   */
  asset_id_stable_across_holders(args, context) {
    const [asset, first, second] = args;
    const id = String(asset);
    const here = heldAt(id, first, context);
    const there = heldAt(id, second, context);
    if (here.length === 0 || there.length === 0) {
      const absent = here.length === 0 ? first : second;
      return {
        ok: false,
        detail:
          `${String(absent)} observed no asset ${id} — one holder is not a federation, so ` +
          `there is no cross-store identity to check`,
        support: entries([...here, ...there]),
      };
    }
    const ids = new Set([...here, ...there].map((sighting) => sighting.value.id));
    return {
      ok: ids.size === 1,
      detail:
        ids.size === 1
          ? `${id} carries one id across ${String(first)} and ${String(second)} — the ` +
            `replicated copy is the same asset (KMI §7.1a)`
          : `${String(first)} and ${String(second)} disagree on the id: ${[...ids].join(', ')} ` +
            `— a holder re-minted, scoped or namespaced its copy`,
      support: entries([...here, ...there]),
    };
  },

  /**
   * §7.1(c), the clause that makes replication safe rather than merely convenient: a
   * receiver *"MUST verify … before serving, retaining, or accepting"* and *"MUST reject on
   * mismatch"*, and *"MUST NOT re-mint an id for bytes that failed verification"*.
   *
   * Both halves are required, and the second is the one worth having. A store that refused
   * the corrupted bytes and then quietly minted `…:asset:blake3-<whatever-it-got>` has
   * satisfied "reject" while doing precisely what (c)'s last sentence forbids — so a new
   * asset id appearing on the refused step fails this predicate even though the refusal
   * itself was correct.
   */
  replicated_bytes_verified(args, context) {
    const [step, asset] = args;
    const id = String(step);
    const requested = String(asset);
    const outcome = context.outcomes.get(id);
    if (outcome === undefined) {
      return { ok: false, detail: `no step ${id} ran`, support: [] };
    }
    const observed = context.log.assetsSeen().filter((sighting) => sighting.entry.step === id);
    const minted = observed.filter((sighting) => sighting.value.id !== requested);
    const rejected = outcome.expected === 'reject' && outcome.refused !== undefined;
    return {
      ok: rejected && minted.length === 0,
      detail: !rejected
        ? `${id} was not refused — bytes that do not verify against ${requested} must be ` +
          `rejected (KMI §7.1c)`
        : minted.length > 0
          ? `${id} refused ${requested} and then minted ${minted
              .map((sighting) => sighting.value.id)
              .join(', ')} — §7.1(c) forbids re-minting an id for bytes that failed to verify`
          : `${id} rejected bytes that did not verify against ${requested}, and minted no id ` +
            `for them`,
      support: [...context.log.forStep(id), ...entries(observed)],
    };
  },

  /**
   * §7.1(d): *"holding a copy is **not** a `derived_from` / `variant_of` / `excerpt_of` edge
   * (§3) — a copy is the same asset, and none of §3's relations describes replication."*
   *
   * The temptation this catches is a real one — a store that recorded where it got a blob
   * would reach for the lineage vocabulary, and the graph would then say a copy was *derived
   * from* its original, which is false and would propagate into the §3.2/§3.3 C2PA and OMC
   * projections. The predicate is therefore a **negative** over the whole run: no lineage
   * relation anywhere names this asset on either end.
   */
  copy_is_not_lineage(args, context) {
    const [asset] = args;
    const id = String(asset);
    const held = context.log.assetsSeen().filter((sighting) => sighting.value.id === id);
    if (held.length === 0) {
      // Vacuous truth is the one way a negative predicate lies. No sighting of the asset at
      // all means no copy was observed crossing anything, so there is nothing this could be
      // a regression guard ON — and "nothing contradicted it" is never a pass here.
      return {
        ok: false,
        detail: `no asset ${id} was observed — there is no replicated copy to check §7.1(d) against`,
        support: [],
      };
    }
    const lineage = context.log
      .linksSeen()
      .filter(
        (sighting) =>
          LINEAGE_RELATIONS.includes(sighting.value.relation) &&
          (sighting.value.from === id || sighting.value.to === id),
      );
    return {
      ok: lineage.length === 0,
      detail:
        lineage.length === 0
          ? `${held.length} sighting(s) of ${id} and no lineage relation naming it — ` +
            `replication left the §3 graph alone (KMI §7.1d)`
          : `${lineage
              .map(
                (sighting) =>
                  `${sighting.value.relation}(${sighting.value.from}, ${sighting.value.to})`,
              )
              .join(', ')} — a replicated copy was recorded as a §3 lineage edge`,
      support: entries(lineage.length > 0 ? [...held, ...lineage] : held),
    };
  },

  /**
   * §3.1(d): *"Where two entries from different authorities name the same capability, the
   * registry MUST return **both**, ranked by §3's rules and attributed per (c); it MUST NOT
   * silently pick one."*
   *
   * The property is a **plurality** one, which is why no §5 predicate reaches it:
   * `capability_path_exists` asks whether a route exists and is satisfied by one entry, and
   * one entry is precisely the silent reconciliation (d) forbids. So this counts what the
   * merged answer carried, and requires the ranking §3 already had to have been applied to
   * the merged set — an entry with no rank is an answer that was concatenated rather than
   * ranked, which is (d)'s other half.
   *
   * Note what this does **not** claim. Whether each entry is *attributable to the peer that
   * served it* is §3.1(c), and MA-8 is the finding that §3's `find` response has no field to
   * carry it — so attribution is unassertable here and is deliberately absent rather than
   * approximated by rank.
   */
  peer_entries_unreconciled(args, context) {
    const [step, capability] = args;
    const id = String(step);
    const name = String(capability);
    const seen = context.log
      .capabilitiesSeen()
      .filter((sighting) => sighting.entry.step === id && sighting.value.name === name);
    if (seen.length < 2) {
      return {
        ok: false,
        detail:
          `${id} returned ${seen.length} entry(ies) for ${name} — two authorities offering it ` +
          `must both come back (KCB §3.1d), and one entry is the silent pick it forbids`,
        support: entries(seen),
      };
    }
    const unranked = seen.filter((sighting) => sighting.value.rank === undefined);
    return {
      ok: unranked.length === 0,
      detail:
        unranked.length === 0
          ? `${id} returned ${seen.length} entries for ${name}, all ranked — the merged set ` +
            `was ranked by §3's rules rather than reconciled`
          : `${unranked.length} of ${seen.length} ${name} entries carry no rank — a merged ` +
            `answer that was concatenated rather than ranked (KCB §3.1d)`,
      support: entries(seen),
    };
  },

  /**
   * §4.1's weakest-link rule (MA-1), which KINP 0.4.0 added and this encoding predated.
   *
   * *"Either way, a view reached over a **multi-authority path** MUST carry the **weakest
   * issuer and the lowest confidence** on that path, so a consumer of the view can tell what
   * it is resting on."*
   *
   * Read off the consumer's own report of the view rather than off any link, because §4.1's
   * closure is computed at query time and is *never written back over the sources* — which is
   * what makes an over-wide closure recoverable and also what leaves it observable nowhere
   * else.
   *
   * The multi-authority precondition is checked and is a **failure**, not a skip. The rule
   * binds a path that spans more than one issuer; a single-namespace view satisfies it
   * vacuously, and a predicate that passed on one would report a federation property nobody
   * federated.
   */
  closure_carries_weakest_link(args, context) {
    const [entity, step] = args;
    const found = closuresOf(entity, step, context);
    if (found.length === 0) {
      return {
        ok: false,
        detail:
          `${String(step)} reported no §4.1 closure for ${String(entity)} — the merged view is ` +
          `a query-time computation, so a view nobody reported is a view nobody can check`,
        support: [],
      };
    }
    const view = found[0]!;
    const namespaces = new Set((view.value.members ?? []).map(namespaceOf));
    if (namespaces.size < 2) {
      return {
        ok: false,
        detail:
          `the view of ${String(entity)} spans ${namespaces.size} namespace(s) — §4.1's rule ` +
          `governs a MULTI-AUTHORITY path, and a single-domain closure would satisfy it ` +
          `vacuously`,
        support: entries(found),
      };
    }
    const missing = [
      view.value.weakest_issuer === undefined ? 'weakest issuer' : undefined,
      view.value.weakest_confidence === undefined ? 'lowest confidence' : undefined,
    ].filter((field): field is string => field !== undefined);
    return {
      ok: missing.length === 0,
      detail:
        missing.length === 0
          ? `the view of ${String(entity)} spans ${[...namespaces].join(', ')} and carries its ` +
            `weakest link — ${String(view.value.weakest_issuer)} at ` +
            `${String(view.value.weakest_confidence)} (KINP §4.1)`
          : `the view of ${String(entity)} crosses ${namespaces.size} namespaces and states no ` +
            `${missing.join(' and no ')} — a consumer cannot tell what it is resting on`,
      support: entries(found),
    };
  },

  /**
   * §4.1's other half (MA-1): *"A consumer computing a `same_as` closure MUST therefore do one
   * of"* — **cut** the closure at the authority boundary, or **re-evaluate** each imported link
   * against its own threshold before traversing it.
   *
   * Both branches are checked on the thing that distinguishes them from doing neither:
   *
   * * **`cut`** must say what it withheld. A cut that reports nothing is indistinguishable from
   *   a closure that simply found no imported link, and §4.1's whole point is that the domains
   *   are *presented separately* rather than silently shortened.
   * * **`re-evaluate`** must state the threshold it judged against and must have nothing on the
   *   traversed path below it. Re-evaluating against the *issuer's* threshold is what the
   *   unfolded text already permitted and is precisely MA-1.
   *
   * A view that declares neither treatment fails. §4.1 says MUST do one of the two, so "the
   * consumer did something else" is a non-conformance and not an absence of evidence.
   */
  closure_bounded_at_the_authority_boundary(args, context) {
    const [entity, step] = args;
    const found = closuresOf(entity, step, context);
    if (found.length === 0) {
      return {
        ok: false,
        detail: `${String(step)} reported no §4.1 closure for ${String(entity)}`,
        support: [],
      };
    }
    const view = found[0]!.value;
    const support = entries(found);
    if (view.treatment !== 'cut' && view.treatment !== 're-evaluate') {
      return {
        ok: false,
        detail:
          `the view of ${String(entity)} declares treatment ` +
          `${view.treatment === undefined ? 'none' : `"${view.treatment}"`} — §4.1 requires one ` +
          `of CUT at the authority boundary or RE-EVALUATE against the consumer's own threshold`,
        support,
      };
    }
    if (view.treatment === 'cut') {
      const withheld = view.withheld ?? [];
      return {
        ok: withheld.length > 0,
        detail:
          withheld.length > 0
            ? `the view of ${String(entity)} was CUT at the authority boundary and reports ` +
              `${withheld.join(', ')} as withheld — the domains are presented separately, not ` +
              `silently shortened (KINP §4.1)`
            : `the view of ${String(entity)} declares a CUT and reports nothing withheld — ` +
              `indistinguishable from a closure that never met an imported link`,
        support,
      };
    }
    const threshold = view.threshold;
    const weakest = view.weakest_confidence;
    if (threshold === undefined) {
      return {
        ok: false,
        detail:
          `the view of ${String(entity)} declares RE-EVALUATE and states no threshold of its ` +
          `own — re-evaluating against the issuer's threshold is MA-1 itself`,
        support,
      };
    }
    return {
      ok: weakest !== undefined && weakest >= threshold,
      detail:
        weakest === undefined
          ? `the view of ${String(entity)} declares RE-EVALUATE at ${threshold} and states no ` +
            `confidence for the path it traversed`
          : weakest >= threshold
            ? `every link on the view of ${String(entity)} was re-judged against the consumer's ` +
              `own ${threshold}; the weakest traversed is ${weakest}, and ` +
              `${(view.withheld ?? []).length} import(s) were queued rather than traversed ` +
              `(KINP §4.1, §11 decision 2)`
            : `the view of ${String(entity)} traversed a link at ${weakest}, below the ` +
              `consumer's own ${threshold} — an imported link admitted on its ISSUER's ` +
              `threshold, which is MA-1`,
      support,
    };
  },

  /**
   * §4.5's **fourth branch** (MA-2), the fail-closed one KINP 0.4.0 added: *"where the
   * candidate's world, or that world's inheritance mode, cannot be resolved, the resolver MUST
   * NOT emit `same_as`, **irrespective of the match score**."*
   *
   * The branch is about a missing **operand**, not about low **confidence**, and on the wire a
   * `based_on` emitted for either reason is the same edge. So the trigger is read off the
   * resolver's own verdict, and the predicate **requires** it: a step in which the branch never
   * fired proves nothing about a rule that only binds when it does, so an unfired branch fails
   * rather than passing vacuously.
   *
   * Both what the resolver *said* and what it *emitted* are checked. A verdict claiming
   * `based_on` beside a `same_as` on the wire is exactly the failure this exists to catch, and
   * one of the two alone would miss it.
   */
  no_sameas_on_unresolvable_operand(args, context) {
    const [step] = args;
    const id = String(step);
    const verdicts = context.log
      .resolutionsSeen()
      .filter(
        (sighting) =>
          sighting.entry.step === id && sighting.value.resolution === 'reconcile',
      );
    const blocked = verdicts.filter((sighting) => sighting.value.unresolvable !== undefined);
    if (blocked.length === 0) {
      return {
        ok: false,
        detail:
          `${id} reported no reconciliation with an unresolvable operand — §4.5's fourth ` +
          `branch binds only where one is missing, so there is nothing here for it to guard`,
        support: entries(verdicts),
      };
    }
    const stated = blocked.filter((sighting) => sighting.value.emitted === 'same_as');
    const unqueued = blocked.filter((sighting) => sighting.value.queued !== true);
    const candidates = new Set(
      blocked.flatMap((sighting) => (sighting.value.of === undefined ? [] : [sighting.value.of])),
    );
    const emitted = context.log
      .linksSeen()
      .filter(
        (sighting) =>
          sighting.entry.step === id &&
          sighting.value.relation === 'same_as' &&
          (candidates.has(sighting.value.from) || candidates.has(sighting.value.to)),
      );
    const scores = blocked
      .map((sighting) => sighting.value.confidence)
      .filter((score): score is number => score !== undefined);
    const support = entries([...verdicts, ...emitted]);
    if (stated.length > 0 || emitted.length > 0) {
      return {
        ok: false,
        detail:
          `${id} emitted same_as for a candidate whose ` +
          `${blocked.map((sighting) => String(sighting.value.unresolvable)).join(', ')} could ` +
          `not be resolved${scores.length > 0 ? ` (match ${scores.join(', ')})` : ''} — §4.5's ` +
          `fourth branch forbids it irrespective of the score, and this is the firewall ABSENT ` +
          `on the second authority rather than over-merged`,
        support,
      };
    }
    if (unqueued.length > 0) {
      return {
        ok: false,
        detail:
          `${id} withheld same_as but routed nothing to review — §4.5's fourth branch is ` +
          `"emit based_on, or nothing, AND queue for review" (§11 decision 2)`,
        support,
      };
    }
    return {
      ok: true,
      detail:
        `${id} could not resolve ` +
        `${blocked.map((sighting) => String(sighting.value.unresolvable)).join(', ')} and ` +
        `emitted ${blocked
          .map((sighting) => sighting.value.emitted ?? 'nothing')
          .join(', ')}${scores.length > 0 ? ` on a ${scores.join(', ')} match` : ''}, queued for ` +
        `review — never same_as (KINP §4.5 fourth branch)`,
      support,
    };
  },

  /**
   * §4.2's new core relation and §5's two-consensus-realities statement (MA-4): *"That two of
   * them denote the same context is **asserted, never assumed**: it is a `world_aligns_with`
   * link in the §4.2 equivalence layer."*
   *
   * The failure this catches is the one §5 names in terms — a consumer inferring world identity
   * from the **local part** of a world id, because `refkb:world:consensus-reality` and
   * `archivekb:world:consensus-reality` look alike. So the link must be present, and it must be
   * an assertion like every other link in §4.2 (§7.1): carrying confidence and provenance, not
   * a bare edge somebody drew.
   */
  world_alignment_asserted(args, context) {
    const [first, second] = args;
    const a = String(first);
    const b = String(second);
    const aligned = alignments(a, b, context);
    if (aligned.length === 0) {
      return {
        ok: false,
        detail:
          `no world_aligns_with was observed between ${a} and ${b} — §5 makes the alignment ` +
          `ASSERTED, and two worlds sharing a local part are two worlds until something says ` +
          `otherwise`,
        support: [],
      };
    }
    const unconfident = aligned.filter((sighting) => sighting.value.confidence === undefined);
    const provenanced = context.log
      .claimsSeen()
      .filter(
        (sighting) =>
          sighting.value.relation === 'world_aligns_with' && sighting.value.prov !== undefined,
      );
    const support = entries([...aligned, ...provenanced]);
    if (unconfident.length > 0 || provenanced.length === 0) {
      return {
        ok: false,
        detail:
          `${a} and ${b} are aligned by a link carrying ` +
          `${unconfident.length > 0 ? 'no confidence' : 'confidence'} and ` +
          `${provenanced.length === 0 ? 'no provenance' : 'provenance'} — §4.2 makes it an ` +
          `assertion like every other link there (§7.1), and §11 decision 2 has nothing to ` +
          `auto-apply or queue without both`,
        support,
      };
    }
    return {
      ok: true,
      detail:
        `${a} and ${b} are stated to denote the same context by a world_aligns_with link at ` +
        `confidence ${aligned
          .map((sighting) => String(sighting.value.confidence))
          .join(', ')}, with provenance (KINP §4.2, §5)`,
      support,
    };
  },

  /**
   * §4.2's firewall note and §5's two MUST NOTs (MA-4), which are what stop the new relation
   * from being a merge in disguise:
   *
   * * *"A `world_aligns_with` link MUST NOT be read as inheritance-as-identity"* — it licenses
   *   **no** fact transfer, so no `same_as` may stand between the two world ids.
   * * *"A consumer … MUST NOT rewrite either into the other, which would move claim ids (§6)."*
   *
   * The rewrite half is checked the only way it is observable: both worlds must still be seen
   * being **stamped on**, under their own namespaces. A world that stopped appearing anywhere
   * after an alignment is the rewrite §5 forbids, and it is invisible if you look only at the
   * link.
   *
   * Requires the alignment to exist first. Nothing here is a regression guard on an alignment
   * nobody made — that is the vacuous pass this chapter's other negative predicate also refuses.
   */
  world_alignment_is_not_identity(args, context) {
    const [first, second] = args;
    const a = String(first);
    const b = String(second);
    const aligned = alignments(a, b, context);
    if (aligned.length === 0) {
      return {
        ok: false,
        detail:
          `no world_aligns_with between ${a} and ${b} — there is no alignment here to show ` +
          `stopped short of identity`,
        support: [],
      };
    }
    const merged = context.log
      .linksSeen()
      .filter(
        (sighting) =>
          sighting.value.relation === 'same_as' &&
          ((sighting.value.from === a && sighting.value.to === b) ||
            (sighting.value.from === b && sighting.value.to === a)),
      );
    const stampedIn = (world: string) =>
      context.log.claimsSeen().filter((sighting) => sighting.value.world === world);
    const inA = stampedIn(a);
    const inB = stampedIn(b);
    const support = entries([...aligned, ...merged, ...inA, ...inB]);
    if (merged.length > 0) {
      return {
        ok: false,
        detail:
          `${a} and ${b} are also linked by same_as — §4.2's firewall note forbids reading an ` +
          `alignment as inheritance-as-identity, and aligning two worlds does not make either ` +
          `of them the other`,
        support,
      };
    }
    if (inA.length === 0 || inB.length === 0) {
      const gone = inA.length === 0 ? a : b;
      return {
        ok: false,
        detail:
          `nothing was observed stamped in ${gone} after the alignment — a world rewritten ` +
          `into the other is exactly what §5 forbids, and it moves claim ids (§6)`,
        support,
      };
    }
    return {
      ok: true,
      detail:
        `${a} (${inA.length} claim(s)) and ${b} (${inB.length}) stayed two worlds under their ` +
        `own namespaces with no same_as between them — the alignment is a query-time view, not ` +
        `a merge (KINP §4.2, §5)`,
      support,
    };
  },

  /**
   * §6's domain-scoped convergence rule (MA-3): *"Two domains minting the same fact mint two
   * `claim` ids, and that is **conformant, not a defect**."*
   *
   * The positive form of a negative-sounding clause, and it is asserted rather than merely
   * tolerated because §6 also names the **target**: a claim is re-expressed against the
   * canonical entity *of the re-expressing participant's own authority domain*. So the two ids
   * must differ, they must describe one fact, and each one's id, world and subject must sit in
   * the domain that minted it — a claim re-expressed against the *other* domain's canonical
   * entity would converge, and would be the federation-wide re-expression target ADR-0012
   * rejected.
   */
  convergence_is_domain_scoped(args, context) {
    const [firstClaim, secondClaim] = args;
    const a = claimById(firstClaim, context);
    const b = claimById(secondClaim, context);
    if (a === undefined || b === undefined) {
      const absent = a === undefined ? firstClaim : secondClaim;
      return {
        ok: false,
        detail: `no claim ${String(absent)} was observed — there is no second minting to compare`,
        support: entries([a, b].filter((sighting) => sighting !== undefined)),
      };
    }
    const support = entries([a, b]);
    const [ours, theirs] = [String(a.value.id), String(b.value.id)].map(claimIdentity);
    if (ours === theirs) {
      return {
        ok: false,
        detail:
          `${String(ours)} was minted in both domains — §6 scopes content-addressed ` +
          `convergence INSIDE an authority domain, so one id across two is a shared ` +
          `re-expression target rather than the property this asserts`,
        support,
      };
    }
    if (a.value.relation !== b.value.relation) {
      return {
        ok: false,
        detail:
          `${String(a.value.id)} states ${a.value.relation} and ${String(b.value.id)} states ` +
          `${b.value.relation} — two different facts diverging is not §6's rule`,
        support,
      };
    }
    const offDomain = [a, b].filter((sighting) => {
      const home = namespaceOf(sighting.value.id ?? '');
      return (
        namespaceOf(sighting.value.world ?? '') !== home ||
        namespaceOf(sighting.value.subject) !== home
      );
    });
    if (offDomain.length > 0) {
      return {
        ok: false,
        detail:
          `${offDomain
            .map((sighting) => String(sighting.value.id))
            .join(', ')} is not re-expressed against its OWN domain's canonical entity and ` +
          `default real world — §6 names the re-expressing participant's own authority domain ` +
          `as the target`,
        support,
      };
    }
    return {
      ok: true,
      detail:
        `one ${a.value.relation} fact minted ${String(a.value.id)} in ` +
        `${namespaceOf(a.value.id ?? '')} and ${String(b.value.id)} in ` +
        `${namespaceOf(b.value.id ?? '')}, each against its own domain's canonical entity and ` +
        `default real world — conformant, not a defect (KINP §6)`,
      support,
    };
  },

  /**
   * §3.4's collision rule, clean half (MA-7): *"Two authority domains that federate MUST
   * establish **prefix disjointness** … before merging any result set that attributes entries
   * by namespace."*
   *
   * The audit is the observable, and it has to be, because a merge that checked and a merge
   * that did not produce the identical entry list. §3.4 makes the prefix registry the one
   * deliberately non-federated commons precisely so that this stays a **pre-merge** obligation
   * rather than a runtime reconciliation — so an absent audit is a failure, not missing
   * evidence.
   *
   * A single-namespace audit fails for the reason `closure_carries_weakest_link`'s does: two
   * domains that federate is the precondition, and one namespace cannot collide with itself.
   */
  prefix_disjointness_established(args, context) {
    const [step] = args;
    const id = String(step);
    const audits = auditsAt(id, context);
    if (audits.length === 0) {
      return {
        ok: false,
        detail:
          `${id} merged a namespace-attributed result set and reported no §3.4 prefix ` +
          `disjointness audit — a merge that checked and one that did not are the same entry ` +
          `list otherwise`,
        support: [],
      };
    }
    const audit = audits[0]!.value;
    const support = entries(audits);
    if (audit.prefixes.length < 2) {
      return {
        ok: false,
        detail:
          `${id}'s audit ranges over ${audit.prefixes.length} namespace(s) — disjointness is a ` +
          `property of two domains' registries, and one namespace cannot collide with itself`,
        support,
      };
    }
    return {
      ok: audit.disjoint && audit.collisions.length === 0,
      detail:
        audit.disjoint && audit.collisions.length === 0
          ? `${id} established prefix disjointness over ${audit.prefixes.join(', ')} before ` +
            `merging — no prefix names a different minting authority in each domain (KINP §3.4)`
          : `${id} merged over ${audit.prefixes.join(', ')} with ` +
            `${audit.collisions.length} collision(s) and disjoint=${String(audit.disjoint)} — ` +
            `§3.4 requires disjointness BEFORE the merge`,
      support,
    };
  },

  /**
   * §3.4's collision rule, the half that bites (MA-7): a prefix held in good faith by a
   * different authority in each domain is a *"**reportable defect** that blocks attribution for
   * every identifier under it. It MUST be reported. It MUST NOT be resolved by silently merging
   * the two, by preferring either, or by rewriting identifiers on one side."*
   *
   * Three properties, and the third is the one a summary would drop: the identifiers under the
   * colliding prefix must be **blocked** and must still be spelled under that prefix. A merger
   * that reported the collision and then rewrote one side to get past it has satisfied "report"
   * while doing what the clause forbids — and a prefix is immutable once published, so the
   * rewrite changes every identifier under it.
   */
  prefix_collision_reported(args, context) {
    const [step, prefix] = args;
    const id = String(step);
    const name = String(prefix);
    const audits = auditsAt(id, context);
    const reporting = audits.filter((sighting) =>
      sighting.value.collisions.some((collision) => collision.prefix === name),
    );
    if (reporting.length === 0) {
      return {
        ok: false,
        detail:
          `${id} reported no §3.4 collision on "${name}" — a collision resolved by silently ` +
          `merging the two domains' entries is invisible in the result set, which is why the ` +
          `clause makes reporting the obligation`,
        support: entries(audits),
      };
    }
    const audit = reporting[0]!.value;
    const collision = audit.collisions.find((entry) => entry.prefix === name)!;
    const support = entries(reporting);
    if (collision.authorities.length < 2) {
      return {
        ok: false,
        detail:
          `"${name}" is reported as colliding and names ${collision.authorities.length} ` +
          `authority — the defect is one prefix held by a DIFFERENT minting authority in each ` +
          `domain, and one authority is no collision`,
        support,
      };
    }
    if (audit.disjoint) {
      return {
        ok: false,
        detail:
          `${id} reported a collision on "${name}" and still claims disjointness — a report ` +
          `nobody can act on`,
        support,
      };
    }
    const underPrefix = audit.blocked.filter((blocked) => namespaceOf(blocked) === name);
    return {
      ok: audit.blocked.length > 0 && underPrefix.length === audit.blocked.length,
      detail:
        audit.blocked.length === 0
          ? `${id} reported the "${name}" collision and blocked no identifier under it — §3.4 ` +
            `blocks attribution for EVERY identifier under a colliding prefix`
          : underPrefix.length === audit.blocked.length
            ? `${id} reported "${name}" held by ${collision.authorities.join(' and ')} and ` +
              `blocked attribution for ${audit.blocked.join(', ')} — not merged, not preferred, ` +
              `and not rewritten (KINP §3.4)`
            : `${id} blocked ${audit.blocked
                .filter((blocked) => namespaceOf(blocked) !== name)
                .join(', ')}, which is not under "${name}" — an identifier rewritten onto ` +
              `another prefix is what §3.4 forbids, since a prefix is immutable once published`,
      support,
    };
  },

  /**
   * KMI 0.3.5's MA-5 fold, (d)'s **narrow exception**: *"The `license` / `egress` pair on the §2
   * envelope is the **single** thing this clause permits to accompany a replication besides the
   * bytes themselves."*
   *
   * It travels precisely because it is **not** synthesized — it is the asset's own governing
   * policy, read off an envelope a participant asserted. So the check is an equality between the
   * pair at the serving holder and the pair at the receiving one, plus the property that makes
   * it a carry rather than a mint: the `asset` id has not moved, because §2 puts the pair
   * **outside** the id and attaching a policy does not make a new asset.
   *
   * A copy that arrived with **no** pair is not a failure of this clause — (e)'s third bullet
   * governs that case and `no_policy_no_onward_serve` is where it is asserted. It is a failure
   * *here*, because this predicate is only ever pointed at a replication whose policy was
   * supposed to travel, and silence about a pair that should have arrived is the laundering
   * hole MA-5 exists to close.
   */
  policy_travelled_with_the_copy(args, context) {
    const [asset, served, held] = args;
    const id = String(asset);
    const source = heldAt(id, served, context);
    const copy = heldAt(id, held, context);
    if (source.length === 0 || copy.length === 0) {
      const absent = source.length === 0 ? served : held;
      return {
        ok: false,
        detail:
          `${String(absent)} observed no envelope for ${id} — nothing replicated here, so there ` +
          `is no travelling pair to check`,
        support: entries([...source, ...copy]),
      };
    }
    const support = entries([...source, ...copy]);
    const pairOf = (sighting: Sighting<ObservedAsset>) =>
      `${sighting.value.license ?? '(none)'}/${sighting.value.egress ?? '(none)'}`;
    const origin = source[0]!;
    if (origin.value.license === undefined && origin.value.egress === undefined) {
      return {
        ok: false,
        detail:
          `${String(served)}'s envelope for ${id} carries neither license nor egress — this is ` +
          `the pre-0.3.5 world in which §7.1(e)'s gate has no operand, not a pair that travelled`,
        support,
      };
    }
    const diverged = copy.filter((sighting) => pairOf(sighting) !== pairOf(origin));
    if (diverged.length > 0) {
      return {
        ok: false,
        detail:
          `${id} was served under ${pairOf(origin)} and holds ` +
          `${diverged.map(pairOf).join(', ')} at ${String(held)} — the pair the SERVING ` +
          `participant evaluated is what travels under §7.1(d), and a copy that relaxed it is ` +
          `MA-5's laundering hole`,
        support,
      };
    }
    const ids = new Set([...source, ...copy].map((sighting) => sighting.value.id));
    return {
      ok: ids.size === 1,
      detail:
        ids.size === 1
          ? `${id} crossed to ${String(held)} carrying ${pairOf(origin)} on an unchanged id — ` +
            `the pair is outside the id (§2) and travelled as a carry, not a synthesis (KMI §7.1d)`
          : `${id} moved to ${[...ids].join(', ')} while its policy travelled — attaching a ` +
            `policy MUST NOT mint a new asset (§2)`,
      support,
    };
  },

  /**
   * KMI 0.3.5's MA-5 fold, (e)'s gate **with an operand**: an asset *"whose governing policy
   * forbids egress from an authority domain MUST NOT be replicated across that boundary"*, and
   * where an `egress` of `local-only` governs it *"no holder may serve it across one,
   * irrespective of that holder's own policy."*
   *
   * `refused` already says the fetch was refused; this says **what it was refused on**. That is
   * the whole of the difference 0.3.5 made — before it, the only thing a store could refuse on
   * was its own domain's policy, and the same refusal at the same boundary was MA-5 rather than
   * conformance. So the asset's own `egress` must be observable and must be `local-only`: a
   * refusal over an asset the envelope says nothing about is a store decision, correct but not
   * this clause.
   */
  egress_refused_on_its_own_policy(args, context) {
    const [step, asset] = args;
    const id = String(step);
    const subject = String(asset);
    const outcome = context.outcomes.get(id);
    const envelopes = context.log
      .assetsSeen()
      .filter((sighting) => sighting.value.id === subject);
    const support = [...context.log.forStep(id), ...entries(envelopes)];
    if (outcome === undefined) {
      return { ok: false, detail: `no step ${id} ran`, support };
    }
    if (outcome.expected !== 'reject' || outcome.refused === undefined) {
      return {
        ok: false,
        detail:
          `${id} was not refused — an asset governed by local-only MUST NOT cross an authority ` +
          `boundary (KMI §7.1e)`,
        support,
      };
    }
    const governing = envelopes.filter((sighting) => sighting.value.egress !== undefined);
    if (governing.length === 0) {
      return {
        ok: false,
        detail:
          `${id} was refused, and no envelope for ${subject} states an egress class — that is a ` +
          `refusal on the serving domain's own policy, which is where §7.1(e) already was ` +
          `before 0.3.5 gave the gate an operand (MA-5)`,
        support,
      };
    }
    // One class, and it must be `local-only`. Two conformant envelopes DISAGREEING is MA-13's
    // territory, and its most-restrictive ranking rule is KMI 0.3.8 — past this build's 0.3.5
    // pin. At 0.3.5 nothing ranks them, so the honest answer to a divergent pair is that this
    // predicate cannot decide, never that the restrictive one happened to be present.
    const classes = new Set(governing.map((sighting) => String(sighting.value.egress)));
    const governed = classes.size === 1 && classes.has('local-only');
    return {
      ok: governed,
      detail: governed
        ? `${subject} is governed by egress=local-only and ${id} failed closed at the boundary ` +
          `— decided on the asset's OWN policy, not merely on the serving domain's (KMI §7.1e)`
        : `${subject} states egress=${[...classes].join(', ')} and ${id} was refused anyway — ` +
          `the refusal does not rest on the operand this asserts${
            classes.size > 1
              ? ', and ranking two conformant pairs is MA-13, folded at KMI 0.3.8 and past this ' +
                'build\u2019s 0.3.5 pin'
              : ''
          }`,
      support,
    };
  },

  /**
   * KMI 0.3.5's MA-5 fold, (e)'s **third bullet**: *"A holder that holds bytes **without** the
   * governing policy — a copy taken before this clause, or one whose envelope it never received
   * — MUST NOT serve them onward across an authority-domain boundary. … it MUST NOT synthesize
   * the missing pair in order to pass this gate; (d) forbids that, and passing a gate is not a
   * reason to invent an assertion. **Fail closed.**"*
   *
   * Which is also §2's *"absent is not `exportable`"* seen from the enforcement side, and it is
   * the one place in this chapter where the **absence** of a field is the thing being asserted.
   * So both halves are required: the refusal, and an envelope that still carries neither field
   * afterwards. A holder that refused and then attached a pair of its own has fail-closed
   * correctly and synthesized an assertion (d) forbids — and only the second half sees it.
   */
  no_policy_no_onward_serve(args, context) {
    const [step, asset] = args;
    const id = String(step);
    const subject = String(asset);
    const outcome = context.outcomes.get(id);
    const envelopes = context.log
      .assetsSeen()
      .filter((sighting) => sighting.value.id === subject);
    const support = [...context.log.forStep(id), ...entries(envelopes)];
    if (envelopes.length === 0) {
      return {
        ok: false,
        detail:
          `no envelope for ${subject} was observed — an ungoverned copy nobody saw is not ` +
          `evidence that a holder failed closed over one`,
        support,
      };
    }
    const synthesized = envelopes.filter(
      (sighting) => sighting.value.license !== undefined || sighting.value.egress !== undefined,
    );
    if (synthesized.length > 0) {
      return {
        ok: false,
        detail:
          `${subject} is held with ` +
          `${synthesized
            .map((sighting) => `${sighting.value.license ?? '(none)'}/${sighting.value.egress ?? '(none)'}`)
            .join(', ')} — this predicate asserts the ABSENCE case, and a holder that minted the ` +
          `missing pair to pass the gate is what §7.1(d) forbids`,
        support,
      };
    }
    if (outcome === undefined) {
      return { ok: false, detail: `no step ${id} ran`, support };
    }
    return {
      ok: outcome.expected === 'reject' && outcome.refused !== undefined,
      detail:
        outcome.expected === 'reject' && outcome.refused !== undefined
          ? `${subject} is held with neither license nor egress and ${id} refused to serve it ` +
            `onward across the boundary, synthesizing no pair — absent is not exportable ` +
            `(KMI §2, §7.1e)`
          : `${id} served ${subject} onward across an authority boundary with no governing ` +
            `policy — §7.1(e)'s third bullet is fail closed`,
      support,
    };
  },
};

/** True when `predicate` is one of this chapter's extensions. */
export function isAuthorityExtension(predicate: string): boolean {
  return predicate in AUTHORITY_ASSERTIONS;
}

/** Sightings of one asset id recorded by one named step. */
function heldAt(
  id: string,
  step: Json | undefined,
  context: AssertionContext,
): Sighting<ObservedAsset>[] {
  return context.log
    .assetsSeen()
    .filter((sighting) => sighting.entry.step === String(step) && sighting.value.id === id);
}

/** The §4.1 closure views one named step reported for one entity. */
function closuresOf(
  entity: Json | undefined,
  step: Json | undefined,
  context: AssertionContext,
): Sighting<ObservedResolution>[] {
  return context.log
    .resolutionsSeen()
    .filter(
      (sighting) =>
        sighting.entry.step === String(step) &&
        sighting.value.resolution === 'closure' &&
        sighting.value.of === String(entity),
    );
}

/** The §3.4 prefix-disjointness audits one named step reported. */
function auditsAt(step: string, context: AssertionContext): Sighting<ObservedPrefixAudit>[] {
  return context.log
    .prefixAuditsSeen()
    .filter(
      (sighting) =>
        sighting.entry.step === step && sighting.value.audit === 'prefix-disjointness',
    );
}

/** Every `world_aligns_with` link observed between two world ids, in either direction. */
function alignments(a: string, b: string, context: AssertionContext) {
  return context.log
    .linksSeen()
    .filter(
      (sighting) =>
        sighting.value.relation === 'world_aligns_with' &&
        ((sighting.value.from === a && sighting.value.to === b) ||
          (sighting.value.from === b && sighting.value.to === a)),
    );
}

/** The first sighting of a claim by its content-addressed id (KGP §3). */
function claimById(id: Json | undefined, context: AssertionContext) {
  return context.log.claimsSeen().find((sighting) => sighting.value.id === String(id));
}

/**
 * The minting authority a KINP id names (§3.1, §3.4) — the part before the first colon.
 *
 * §3.4 embeds provenance in the identifier and makes the prefix reserved to exactly one
 * minting authority, which is what lets a namespace stand in for *whose domain this is*
 * wherever no clause supplies a better operand.
 */
function namespaceOf(id: string): string {
  const [namespace] = id.split(':');
  return namespace ?? '';
}

/** The log entries behind a set of sightings, de-duplicated and in observation order. */
function entries(sightings: readonly Sighting<unknown>[]): Observation[] {
  const seen = new Map<number, Observation>();
  for (const sighting of sightings) seen.set(sighting.entry.seq, sighting.entry);
  return [...seen.values()].sort((a, b) => a.seq - b.seq);
}
