#!/usr/bin/env bash
# Run the LiteLLM PROXY-SERVER wire probe (docs/explanation/spike-litellm-proxy-wire.md).
#
# Throwaway by construction, exactly like the leaf spike next door: LiteLLM is installed into a
# scratch venv under $TMPDIR and is NOT a dependency of provider-router/ — and the proxy extra is
# not a dependency of anything. Nothing here runs under `make check`.
#
#   ./docs/reference/spikes/litellm-proxy-wire/run.sh          # transcript to stdout
#   LITELLM_VERSION=1.100.1 ./run.sh                           # pin the version under test
#
# The probe starts the proxy and a stub OpenAI vendor on free loopback ports, so it needs no API
# key and spends nothing. Port numbers differ per run; that is the only part of the committed
# transcript a re-run will not reproduce byte for byte.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
venv="${SPIKE_VENV:-${TMPDIR:-/tmp}/agora-litellm-proxy-venv}"
version="${LITELLM_VERSION:-1.100.1}"

if [ ! -x "$venv/bin/python" ]; then
  uv venv "$venv" >&2
fi
uv pip install --quiet --python "$venv/bin/python" "litellm[proxy]==$version" >&2

exec "$venv/bin/python" "$here/probe_proxy.py"
