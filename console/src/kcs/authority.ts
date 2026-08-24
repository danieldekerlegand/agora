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
 * * §5's vocabulary is a **closed list of seventeen**, cited to koine and asserted against it
 *   by `assertions.test.ts`. Adding a predicate to it here would be agora re-specifying a
 *   ratified contract, which ADR-0001 puts in koine and not in a runtime.
 * * These names are **console extensions**, reported as such (`./extensions.ts` is what
 *   merges the two chapters into the one list `assertions.ts` consults).
 * * An unknown predicate still **fails**, and a declared-but-unimplemented extension is still
 *   **pending**. The escape hatch widens what can be said; never what can quietly pass.
 *
 * ## What these four cover — and, just as deliberately, what they do not
 *
 * The pass did **not** come out clean: **MA-1…MA-10** are open against KINP, KCB and KMI,
 * six of them blocking, and none is folded. A predicate here for *the merged closure stays
 * inside one authority* (MA-1) or *the egress policy travelled with the bytes* (MA-5) would
 * assert a property today's contracts **do not have** — which is agora asserting a fold koine
 * has not made. So the four below are exactly the federation properties koine's pass
 * attacked and could **not** break, and they read as regression guards on those:
 *
 * | Predicate | KMI/KCB clause | What held under attack |
 * |---|---|---|
 * | `asset_id_stable_across_holders` | KMI §7.1(a) | the `asset` id is the hash of the bytes, so it is byte-identical in every store |
 * | `replicated_bytes_verified` | KMI §7.1(c) | corrupted bytes are rejected on receipt, and no id is re-minted for them |
 * | `copy_is_not_lineage` | KMI §7.1(d) | holding a copy is not a `derived_from`/`variant_of`/`excerpt_of` edge |
 * | `peer_entries_unreconciled` | KCB §3.1(d) | two authorities' entries for one capability both come back, ranked, never silently collapsed |
 *
 * ## What they read
 *
 * `ObservedAsset`, `ObservedLink` and `ObservedCapability` sightings off the observation log
 * (`facts.ts`) — what a peer **stated** in a KMI/KINP/KCB shape on a card or in an answer the
 * console fetched itself. No hash is recomputed here: KMI §7.1(c)'s verification is the
 * *receiving store's* to run, and a property computed from the console's own arithmetic would
 * be a test of this file rather than of the fabric.
 */
import type { Json } from '@agora/schemas';

import type { AssertionContext, Evaluator } from './assertions.ts';
import { LINEAGE_RELATIONS, type ObservedAsset } from './facts.ts';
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

/** The log entries behind a set of sightings, de-duplicated and in observation order. */
function entries(sightings: readonly Sighting<unknown>[]): Observation[] {
  const seen = new Map<number, Observation>();
  for (const sighting of sightings) seen.set(sighting.entry.seq, sighting.entry);
  return [...seen.values()].sort((a, b) => a.seq - b.seq);
}
