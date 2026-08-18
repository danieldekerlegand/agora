"""The byte-for-byte corpus is a capture of THIS router, and this keeps it one.

``provider-router-erl/test/apr_conformance_SUITE_data/python-surface.json`` is the contract
of record for the supersession gate (ADR-0004): ``apr_conformance_SUITE`` replays it against
the Erlang router and demands identical bytes. But that suite only runs where Erlang does,
and ``make check-router-erl`` *skips* on a host without rebar3 — so on most machines nothing
was checking the other half of the equality, that the corpus still matches what the Python
router answers. A stale corpus is worse than an absent one: it would hold the canonical
router to a surface no code produces any more.

This is the same shape of pin as ``test_conformance_fixture.py`` (which pins the console's
captured session), one consumer over, and it is what lets US-3 (agora:10) say the corpus is
**live** rather than frozen — see ``docs/archive/router-hand-built-behaviours.md``.

The capture runs in a subprocess because ``capture_python_surface.py`` clears ``os.environ``
wholesale — that is deliberate there (the record must be a function of the file, not of the
capturing host) and it would wreck the rest of this test session in-process. The comparison
is on the exact bytes, since that is what the corpus is for.
"""

from __future__ import annotations

import ast
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

from agora_provider_router.backends import resolve_tier
from agora_provider_router.litellm_dispatch import ENABLE_ENV
from conftest import config_for

REPO_ROOT = Path(__file__).resolve().parents[2]
CORPUS_DIR = REPO_ROOT / "provider-router-erl" / "test" / "apr_conformance_SUITE_data"
CAPTURE = CORPUS_DIR / "capture_python_surface.py"
CORPUS = CORPUS_DIR / "python-surface.json"
SUITE = CORPUS_DIR.parent / "apr_conformance_SUITE.erl"

#: An environment that would move the surface if the capture were a function of its host: the
#: dispatch adapter switched on, the price source with it, and a key for a vendor the adapter
#: covers. Every name is one the capture clears, which is the whole claim under test.
POLLUTED = {
    ENABLE_ENV: "1",
    "AGORA_PRICE_LITELLM": "1",
    "AGORA_PROVIDER_ANTHROPIC_API_KEY": "sk-ant-ambient-not-a-real-key",
}

REGENERATE = (
    "uv --project provider-router run python "
    "provider-router-erl/test/apr_conformance_SUITE_data/capture_python_surface.py "
    "> provider-router-erl/test/apr_conformance_SUITE_data/python-surface.json"
)


class TestTheConformanceCorpus:
    @pytest.mark.skipif(
        not (CAPTURE.exists() and CORPUS.exists()),
        reason=f"standalone checkout: {CORPUS} (the Erlang suite's corpus) is absent",
    )
    def test_the_captured_surface_is_still_what_this_router_answers(self) -> None:
        captured = subprocess.run(
            [sys.executable, str(CAPTURE)],
            capture_output=True,
            check=True,
            cwd=REPO_ROOT,
        )
        assert captured.stdout.decode("utf-8") == CORPUS.read_text(encoding="utf-8"), (
            f"{CORPUS} no longer matches this router's surface.\n"
            "It is the corpus apr_conformance_SUITE holds the canonical Erlang router to, so a\n"
            "difference is either an intended contract change (regenerate, and change the\n"
            "Erlang router to match) or an accidental one (revert it). Regenerate from the\n"
            f"repo root with:\n  {REGENERATE}"
        )

    @pytest.mark.skipif(
        not (CAPTURE.exists() and CORPUS.exists()),
        reason=f"standalone checkout: {CORPUS} (the Erlang suite's corpus) is absent",
    )
    def test_an_ambient_switch_cannot_reach_the_record(self) -> None:
        """Re-run under an environment that WOULD change the surface: same bytes.

        The optional LiteLLM dispatch adapter is the reason this matters (agora:51). It is
        off unless ``AGORA_LITELLM=1``, and switching it on turns native-wire vendors from
        ``pending-adapter`` into live rungs — a real change to ``/doctor`` and ``/v1/models``.
        The corpus has to describe the *default* surface, since the canonical Erlang router
        has no LiteLLM at all to answer with. ``capture_python_surface.py`` clears
        ``os.environ`` wholesale for exactly this reason; this is the proof it works, and the
        assertion below first shows the polluted environment is one that would otherwise bite.
        """
        assert resolve_tier("paid", "text", config_for(**POLLUTED)).status == "ready", (
            "the pollution under test no longer changes anything — this proof went vacuous"
        )
        captured = subprocess.run(
            [sys.executable, str(CAPTURE)],
            capture_output=True,
            check=True,
            cwd=REPO_ROOT,
            env={**os.environ, **POLLUTED},
        )
        assert captured.stdout.decode("utf-8") == CORPUS.read_text(encoding="utf-8"), (
            "an ambient AGORA_* variable reached the capture. The corpus must be a function "
            "of capture_python_surface.py alone — a record that depends on the capturing "
            "host cannot hold the Erlang router to anything."
        )


class TestTheCorpusPinsTheDefaultSurface:
    """What the record may contain, and who is responsible for clearing the rest.

    ``apr_conformance_SUITE`` applies each captured ``env`` to the Erlang node and scrubs a
    prefix block between cases. A capture that turned on an optional Python-only borrow — or
    that set a variable outside the scrubbed block — would hold the canonical router to a
    surface it has no way to produce, and the failure would land on whoever changed the
    Erlang router next rather than on whoever changed the capture.
    """

    @pytest.mark.skipif(not CORPUS.exists(), reason=f"standalone checkout: {CORPUS} is absent")
    def test_no_captured_environment_switches_the_optional_adapter_on(self) -> None:
        for environment in json.loads(CORPUS.read_text(encoding="utf-8"))["environments"]:
            assert ENABLE_ENV not in environment["env"], (
                f"the {environment['name']!r} capture enables the LiteLLM dispatch adapter, "
                "which the Erlang router cannot answer with — see "
                "docs/archive/litellm-dispatch-adapter.md"
            )

    @pytest.mark.skipif(
        not (CORPUS.exists() and SUITE.exists()),
        reason="standalone checkout: the Erlang suite or its corpus is absent",
    )
    def test_every_captured_variable_is_one_the_suite_scrubs(self) -> None:
        """Including the adapter's own — an unscrubbed leftover would leak between cases."""
        prefixes = scrubbed_prefixes()
        captured = {
            name
            for environment in json.loads(CORPUS.read_text(encoding="utf-8"))["environments"]
            for name in environment["env"]
        }
        for name in sorted({*captured, ENABLE_ENV}):
            assert any(name.startswith(prefix) for prefix in prefixes), (
                f"{name} is set by the corpus (or switches the adapter) but no SCRUBBED_PREFIXES "
                f"entry in {SUITE.name} clears it: {prefixes}"
            )


def scrubbed_prefixes() -> list[str]:
    """``-define(SCRUBBED_PREFIXES, ["AGORA_"]).`` → ``["AGORA_"]``.

    Read out of the suite rather than restated here: the point is to fail when the Erlang
    side narrows what it clears, and a second copy of the list could not notice that.
    """
    source = SUITE.read_text(encoding="utf-8")
    match = re.search(r"-define\(SCRUBBED_PREFIXES,\s*(\[[^\]]*\])\)", source)
    assert match, f"{SUITE} no longer defines SCRUBBED_PREFIXES"
    prefixes = ast.literal_eval(match.group(1))
    assert prefixes, "the suite scrubs nothing"
    return [str(prefix) for prefix in prefixes]
