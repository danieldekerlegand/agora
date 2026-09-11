#!/usr/bin/env bash
# .chief/verify.sh — Chief verification hook.
#
# Chief runs this after a tasklist's stories are done and its branch has been
# rebased onto the base. Return 0 to ALLOW the merge, non-zero to BLOCK it (the
# branch is left for review). Runs with cwd = repo root, the finished branch
# checked out; $CHIEF_BASE_BRANCH names the base (use it to baseline if you want).
set -uo pipefail

# --- roadmap truth gate ------------------------------------------------------
# ROADMAP.md read against tasks/chief/completed/: every completed tasklist named by
# its FULL stem (in the roadmap or the generated ledger), no row marked OPEN over
# work that has MERGED, and every parked tasklist reading as PARKED.
#
# UNCONDITIONAL, and deliberately above everything below: it is not path-scoped and
# is not skipped on an empty diff, because the property is a property of the TREE
# and the drift happens on branches that touch neither ROADMAP.md nor tasks/chief/ —
# a tasklist merging is what makes some other row stale. It READS and never
# rewrites; a row that legitimately outlives the tasklist beneath it goes in
# scripts/roadmap-truth-allow.txt with what still remains.
bash scripts/check-roadmap-truth.sh \
  || { echo "verify: roadmap truth (see above)"; exit 1; }

changed="$(git diff --name-only "$CHIEF_BASE_BRANCH"...HEAD)"
[ -z "$changed" ] && { echo "verify: no diff vs $CHIEF_BASE_BRANCH"; exit 0; }

# --- documentation link gate -------------------------------------------------
# Every local doc reference must resolve. RATCHET, not a wall: it compares this
# branch against the base and blocks only a REGRESSION, so pre-existing rot is
# retired deliberately instead of blocking every merge from day one. Local refs
# only — an external URL checker fails for network reasons, and a gate that fails
# for reasons unrelated to the change is a gate that gets switched off.
# Set CHIEF_VERIFY_DOCLINKS=0 to skip while iterating.
if [ "${CHIEF_VERIFY_DOCLINKS:-1}" = 1 ] \
   && echo "$changed" | grep -qE '\.md$|^docs/' \
   && [ -f scripts/check-doc-links.mjs ] && command -v node >/dev/null 2>&1; then
  node scripts/check-doc-links.mjs --ratchet --base "${CHIEF_BASE_BRANCH:-main}" \
    || { echo "verify: doc-link regression (see above)"; exit 1; }
fi


# Every area's gate — the same target CI runs (see README "Quality gates").
make check || exit 1
