#!/usr/bin/env bash
# check-no-skips.sh <gate log> — fail when a gate, or a test inside one, skipped unexpectedly.
#
# Hosted CI runs this over the output of the whole gate. A skip is right on a laptop missing a
# toolchain and wrong in CI, where everything is installed, so every skip there must be one of the
# ALLOWED reasons below. Needs pytest's reasons in the log: run the gate with PYTEST_ADDOPTS=-rs.
set -euo pipefail

log="${1:?usage: check-no-skips.sh <gate log>}"

# One reason per line, each something this repo cannot or deliberately does not provide in CI.
ALLOWED='the \[litellm\] extra is not installed
the lugh sibling \(.*\) is absent
could not import .culturescrape.
set AGORA_LIVE_VENDOR_TEST=1'

# Strip colour and the timestamps a downloaded hosted log carries.
plain="$(sed -E $'s/\x1b\\[[0-9;]*m//g; s/^[0-9-]+T[0-9:.]+Z //' "$log")"

# Without a pytest summary the log is not a gate log, and finding no skips in it means nothing.
grep -qE '^[0-9]+ passed' <<<"$plain" || { echo "no-skips: no test results in $log"; exit 1; }

# Whole gates ("SKIPPED — ", "— skipping", ": SKIP ("), pytest -rs lines, common test, eunit.
skips="$(grep -E 'SKIPPED — |— skipping|: SKIP \(|^SKIPPED \[[0-9]+\]|tc_(user|auto)_skip|\*skipped\*|SKIPPED: ' <<<"$plain" || true)"
unexpected="$(grep -vE "$(paste -sd'|' <<<"$ALLOWED")" <<<"$skips" | sed '/^$/d' || true)"

# vitest prints only a count. The two are the branches for a host WITHOUT koine, and for a koine
# that publishes no mapping; their opposites ran.
vitest_skips="$(sed -nE 's/^ *Tests .*[| ]([0-9]+) skipped.*/\1/p' <<<"$plain" | awk '{n+=$1} END{print n+0}')"
vitest=""
[ "$vitest_skips" -le 2 ] || vitest="$vitest_skips vitest tests, where 2 are expected"

if [ -n "$unexpected$vitest" ]; then
  echo "no-skips: FAIL — these did not run:"
  printf '%s\n%s\n' "$unexpected" "$vitest" | sed '/^$/d; s/^/  /'
  exit 1
fi
echo "no-skips: OK — $(grep -c . <<<"$skips" || true) skip line(s), all on the allow-list"
