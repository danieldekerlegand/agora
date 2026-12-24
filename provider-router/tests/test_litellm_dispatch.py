"""The optional LiteLLM dispatch adapter — what it may add, and what it may never move.

Two halves. The first is the *addition*: with ``AGORA_LITELLM=1`` a native-wire vendor
LiteLLM covers stops being ``pending-adapter`` and becomes a dialable paid rung. The second
is the *invariant*, and it is the load-bearing one — enabling a vendor adapter must not
change the ladder, the pre-dial ceiling, or the terminal placeholder. A borrowed adapter is a
transport; the guarantees live above it.

LiteLLM is an optional extra, so the adapter's translation is exercised against a stand-in
module injected into ``sys.modules``. That is not a weaker test than the real library for
what is under test here: what matters is which arguments agora hands over and, far more
importantly, **how many times it hands anything over at all**. ``TestTheCeilingStillRefuses``
counts the calls, exactly as the spike's experiment 8 did. The real library is exercised
separately by :class:`TestAgainstTheRealLibrary`.

The invariant half is asserted **per rung**, over :data:`RUNGS` — derived from
:data:`NATIVE_ADAPTERS` rather than written down — because a new ``(vendor, modality)`` pair is
exactly the event that could quietly cost one of the hand-built guarantees
(``docs/archive/router-hand-built-behaviours.md`` §2.3). Every rung the adapter adds is
separately shown to be refused before the transport under a zero ceiling, in-process and over
its own HTTP route; to fall through to a cheaper rung undialed; to stay ``unpriced`` and
refusable where no layer prices it; and to leave the terminal placeholder and the never-raising
``resolve_all`` exactly where they were.
"""

from __future__ import annotations

import asyncio
import importlib
import json
import os
import socket
import sys
import time
import tomllib
from collections.abc import Mapping
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from agora_provider_router import litellm_dispatch
from agora_provider_router.app import app, get_router
from agora_provider_router.backends import (
    LOCAL_PROVIDER,
    LOCAL_PROVIDERS,
    PAID_PROVIDERS,
    PAID_VENDORS,
    Backend,
    TierResolution,
    resolve_tier,
)
from agora_provider_router.cost import (
    BUDGET_HEADER,
    BUDGET_KEY,
    BUDGET_UNITS_PER_USD,
    RATES,
    project,
    within,
)
from agora_provider_router.ladder import MODALITIES, PLACEHOLDER, resolve_all
from agora_provider_router.litellm_dispatch import (
    CALLS,
    ENABLE_ENV,
    MISSING_MESSAGE,
    NATIVE_ADAPTERS,
    RUNWAY_IMAGES,
    Adapter,
)
from agora_provider_router.litellm_prices import COST_KEYS, LOCAL_MAP_ENV
from agora_provider_router.router import Router, default_transport, http_transport
from conftest import config_for, recording_transport, run

#: An Anthropic key plus the adapter switched on: the whole configuration a deployer needs.
BORROWED: dict[str, str] = {"ANTHROPIC_API_KEY": "sk-ant-test", ENABLE_ENV: "1"}

#: The same, for the video rung: a Runway key and the switch. agora spells the vendor
#: ``runway``, LiteLLM spells its provider ``runwayml`` — the pair is the point.
BORROWED_VIDEO: dict[str, str] = {"RUNWAY_API_KEY": "rw-test", ENABLE_ENV: "1"}

#: An address for the local rung. Not loopback-looking on purpose: a test that passed
#: because something was listening on the box would be exactly the bug under test.
OLLAMA = "http://ollama.test:11434/v1"

#: 1000 tokens of text — expensive enough on the paid tier for a ceiling to bite.
PROMPT: dict[str, Any] = {"messages": [{"role": "user", "content": "hi"}], "max_tokens": 1000}

#: What that costs on Anthropic, stated relatively so a corrected rate does not break a test.
ANTHROPIC_UNITS = project("text", "anthropic", PROMPT).units

#: A video request, in the shape ``/v1/video/generations`` relays and ``avideo_generation``
#: reads: a ``prompt`` and a clip length the cost model meters in seconds.
VIDEO_PROMPT: dict[str, Any] = {"prompt": "a cat, filmed on 16mm", "seconds": "4"}

#: What that costs on Runway, stated the same relative way.
RUNWAY_UNITS = project("video", "runway", VIDEO_PROMPT).units

#: modality → a request body in the shape that modality's route relays. One per modality, so
#: the guards below can be asserted over *every* rung the adapter adds rather than over the
#: text one and a hope — and over every modality for the always-completes invariant, which is
#: a claim about the ladder as a whole and not only about the rungs LiteLLM covers.
REQUESTS: dict[str, dict[str, Any]] = {
    "text": PROMPT,
    "image": {"prompt": "a cat, in oils", "n": 1},
    "speech": {"input": "a cat, read aloud"},
    "music": {"prompt": "a cat, in D minor"},
    "video": VIDEO_PROMPT,
}

#: modality → the OpenAI-surface route that relays it, so the ceiling can be proved end to
#: end — through the header a stock SDK can set — for each rung and not only in-process.
ROUTES: dict[str, str] = {
    "text": "/v1/chat/completions",
    "image": "/v1/images/generations",
    "speech": "/v1/audio/speech",
    "music": "/v1/audio/music-generations",
    "video": "/v1/video/generations",
}

#: The read-only surface a client discovers this router through, in the order the byte-for-byte
#: corpus captures it (``capture_python_surface.py``'s ``READS``, minus ``/mcp``'s no-stream
#: answer, which is a transport fact rather than a ladder one). Together with :data:`ROUTES`
#: this is "the surface" the adapter must leave exactly where it found it while switched off.
SURFACE_READS: tuple[str, ...] = (
    "/health",
    "/doctor",
    "/v1/models",
    "/v1/providers",
    "/.well-known/agent-card.json",
    "/.well-known/kcb-manifest.json",
)

#: Every rung this adapter adds, as ``(vendor, modality)`` — derived from
#: :data:`NATIVE_ADAPTERS` rather than listed, so a rung added by a later story is held to
#: the guards below without anyone remembering to widen a list. That is the whole point of
#: re-proving them per rung: the hand-built behaviours are a property of the ladder, and a
#: new rung is exactly the event that could quietly cost one.
RUNGS: tuple[tuple[str, str], ...] = tuple(
    (vendor, modality)
    for vendor, adapter in sorted(NATIVE_ADAPTERS.items())
    for modality in adapter.modalities
)


def rung_id(rung: tuple[str, str]) -> str:
    """``("runway", "video")`` → ``runway-video``, so a parametrized failure names the rung."""
    return "-".join(rung)


def borrowed(vendor: str, **env: str) -> dict[str, str]:
    """A key for one vendor plus the switch, in the spelling *every* vendor accepts.

    The namespaced ``AGORA_PROVIDER_<NAME>_API_KEY`` form rather than a per-vendor standard
    one (``ANTHROPIC_API_KEY``, ``RUNWAY_API_KEY``): a table-driven test cannot know the
    non-namespaced spelling a vendor added tomorrow will take, and the namespaced form is
    the one :mod:`agora_provider_router.config` documents as package-neutral.
    """
    return {
        f"AGORA_PROVIDER_{vendor.upper()}_API_KEY": f"{vendor}-test-key",
        ENABLE_ENV: "1",
        **env,
    }


def every_native_keyed(**env: str) -> dict[str, str]:
    """A key for every native-wire vendor agora routes, plus the switch.

    The worst case for the always-completes invariant: every rung the adapter could possibly
    turn on is turned on, so the covered ones dial and the uncovered ones refuse, in one
    configuration.
    """
    keys: dict[str, str] = {ENABLE_ENV: "1"}
    for name, vendor in PAID_VENDORS.items():
        if vendor.wire == "native":
            keys.update(borrowed(name))
    return {**keys, **env}


def unswitched(env: Mapping[str, str]) -> dict[str, str]:
    """The same configuration with :data:`ENABLE_ENV` removed — i.e. the default surface.

    Written as a subtraction rather than as a second literal so the "with" and "without"
    halves of a reachability proof cannot drift apart: whatever else a configuration carries,
    the *only* difference between the two is the one variable under test.
    """
    return {name: value for name, value in env.items() if name != ENABLE_ENV}


def surface_bytes(env: Mapping[str, str]) -> list[tuple[str, int, str]]:
    """Every discovery read and every generation route, as ``(path, status, exact body)``.

    The bytes, not parsed JSON — that is the standard the conformance corpus holds this
    router to (``apr_conformance_SUITE`` compares text), so it is the standard "the surface
    is unchanged" has to be asserted at here too.
    """
    app.dependency_overrides[get_router] = lambda: Router(config_for(**env))
    try:
        client = TestClient(app)
        captured: list[tuple[str, int, str]] = []
        for path in SURFACE_READS:
            read = client.get(path)
            captured.append((path, read.status_code, read.text))
        for modality in sorted(ROUTES):
            generated = client.post(ROUTES[modality], json=dict(REQUESTS[modality]))
            captured.append((ROUTES[modality], generated.status_code, generated.text))
        return captured
    finally:
        app.dependency_overrides.clear()


class Dumpable:
    """Stands in for a LiteLLM ``ModelResponse``: a pydantic model, not a dict."""

    def __init__(self, body: dict[str, Any]) -> None:
        self._body = body

    def model_dump(self) -> dict[str, Any]:
        return dict(self._body)


class FakeLiteLLM:
    """A ``litellm`` module that records every call instead of making one.

    One recorder for every surface in :data:`CALLS`, because ``calls`` has to answer "was
    anything handed over at all" across modalities — a per-surface counter would let a rung
    that dialed the wrong coroutine pass a test that only watched one of them.
    """

    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []
        self.custom_prompt_dict: dict[str, Any] = {}
        self.surfaces: list[str] = []
        self.response: Any = Dumpable({"id": "borrowed"})
        #: Raised instead of answering — a vendor that took the call and failed it. The call
        #: is recorded first, because "dialed and failed" is the state a budget audit has to
        #: be able to tell apart from "never contacted".
        self.error: Exception | None = None

    async def acompletion(self, **kwargs: Any) -> Any:
        return self._record("acompletion", kwargs)

    async def aimage_generation(self, **kwargs: Any) -> Any:
        return self._record("aimage_generation", kwargs)

    async def avideo_generation(self, **kwargs: Any) -> Any:
        return self._record("avideo_generation", kwargs)

    def _record(self, surface: str, kwargs: dict[str, Any]) -> Any:
        self.calls.append(kwargs)
        self.surfaces.append(surface)
        if self.error is not None:
            raise self.error
        return self.response


@pytest.fixture
def fake_litellm(monkeypatch: pytest.MonkeyPatch) -> FakeLiteLLM:
    """Install a stand-in ``litellm`` for the duration of one test."""
    fake = FakeLiteLLM()
    monkeypatch.setitem(sys.modules, "litellm", fake)
    return fake


def paid(modality: str, **env: str) -> TierResolution:
    """The paid rung ``modality`` resolves to under ``env``."""
    return resolve_tier("paid", modality, config_for(**env))


class TestOffByDefault:
    """The default surface must be exactly what it was — the Erlang router has no LiteLLM.

    Two claims live here, and they are not the same one.

    *Reachable only with the variable set* is asserted **per rung**, over :data:`RUNGS`: a
    vendor keyed but unswitched stays ``pending-adapter`` and is absent from ``/v1/models``,
    and the very same configuration plus ``AGORA_LITELLM=1`` resolves it. Written as a
    subtraction (:func:`unswitched`) so the two halves differ in exactly one variable, and
    derived from :data:`NATIVE_ADAPTERS` so a rung added later is held to it unasked.

    *Unchanged* is about bytes: :func:`surface_bytes` answers identically whether or not a
    ``litellm`` module is importable, and with the variable unset the library is never
    imported at all. That is what keeps
    ``provider-router-erl/test/apr_conformance_SUITE_data/python-surface.json`` a capture of
    a router the canonical Erlang one can be held to — the other half of that equality, that
    re-running the capture still reproduces the corpus byte for byte, is
    ``tests/test_python_surface_corpus.py``.
    """

    def test_a_native_vendor_stays_pending_without_the_variable(self) -> None:
        resolution = paid("text", ANTHROPIC_API_KEY="sk-ant-test")
        assert resolution.status == "pending-adapter"
        assert resolution.backend is None
        assert resolution.reason is not None and "anthropic" in resolution.reason

    def test_the_default_transport_is_a_plain_post(self) -> None:
        """The switch decides this, and a pile of vendor keys does not."""
        assert default_transport(config_for(ANTHROPIC_API_KEY="sk-ant-test")) is http_transport
        assert default_transport(config_for(**unswitched(every_native_keyed()))) is http_transport

    def test_an_unset_or_false_variable_is_off(self) -> None:
        for off in ("", "0", "no", "off", "maybe"):
            assert not litellm_dispatch.enabled({ENABLE_ENV: off})
        for on in ("1", "true", "YES", "on"):
            assert litellm_dispatch.enabled({ENABLE_ENV: on})

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_each_rung_is_reachable_only_with_the_variable_set(self, rung: tuple[str, str]) -> None:
        """One variable is the whole difference between an honest refusal and a live rung."""
        vendor, modality = rung
        keyed = borrowed(vendor)

        refused = paid(modality, **unswitched(keyed))
        assert refused.status == "pending-adapter"
        assert refused.backend is None
        assert refused.reason is not None and vendor in refused.reason

        reached = paid(modality, **keyed)
        assert reached.status == "ready", "the refusal above is the switch's doing, not a gap"
        assert reached.backend is not None and reached.backend.provider == vendor

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_no_rung_is_advertised_to_a_client_without_it(self, rung: tuple[str, str]) -> None:
        """``/v1/models`` is what a client picks from, so a rung it cannot reach must be absent."""
        vendor, modality = rung
        keyed = borrowed(vendor)

        def owners(env: Mapping[str, str]) -> set[str]:
            app.dependency_overrides[get_router] = lambda: Router(config_for(**env))
            try:
                listed = TestClient(app).get("/v1/models").json()["data"]
            finally:
                app.dependency_overrides.clear()
            return {m["owned_by"] for m in listed if m["agora"]["modality"] == modality}

        assert vendor not in owners(unswitched(keyed))
        assert vendor in owners(keyed), "unadvertised by the switch, not by the model list"

    def test_the_library_is_never_imported_with_the_variable_unset(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Not merely unused — unimported, across the whole surface with every vendor keyed.

        The lazy import carries two promises at once: a deployment that never switches the
        adapter on pays none of LiteLLM's ~166 MB, and the default surface cannot be moved by
        an import side effect in a library the corpus knows nothing about.

        An OpenAI-wire vendor is keyed alongside the native ones, under a zero ceiling: that
        is what makes the drive reach the *pricing* layer (a paid rung has to be costed to be
        refused, and ``litellm_prices`` is the other lazy importer in the package) while still
        dialing nothing at all.
        """
        monkeypatch.delitem(sys.modules, "litellm", raising=False)
        env = unswitched(every_native_keyed(OPENAI_API_KEY="sk-not-a-real-key"))
        app.dependency_overrides[get_router] = lambda: Router(config_for(**env))
        try:
            client = TestClient(app)
            for path in SURFACE_READS:
                assert client.get(path).status_code == 200, f"{path} did not answer"
            for modality in sorted(ROUTES):
                answered = client.post(ROUTES[modality], json={**REQUESTS[modality], BUDGET_KEY: 0})
                assert answered.status_code == 200, f"{ROUTES[modality]} did not answer"
                assert answered.headers["X-Agora-Cost-Units"] == "0", "something was dialed"
        finally:
            app.dependency_overrides.clear()
        assert "litellm" not in sys.modules

    def test_the_surface_does_not_move_when_the_extra_is_merely_installed(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Byte for byte, with and without an importable ``litellm``, the switch left unset.

        Installing an optional extra is a deployment's decision about weight; it is not a
        contract change, and the conformance corpus — captured on hosts that may or may not
        have it — would be a lottery if it were.
        """
        env = unswitched(every_native_keyed())
        monkeypatch.delitem(sys.modules, "litellm", raising=False)
        without = surface_bytes(env)

        fake = FakeLiteLLM()
        monkeypatch.setitem(sys.modules, "litellm", fake)
        assert surface_bytes(env) == without
        assert fake.calls == [], "an unswitched adapter handed something over"


class TestBorrowedAdapters:
    def test_a_covered_native_vendor_becomes_a_dialable_paid_rung(self) -> None:
        resolution = paid("text", **BORROWED)
        assert resolution.status == "ready"
        assert resolution.backend is not None
        assert resolution.backend.provider == "anthropic"
        assert resolution.backend.model == "claude-sonnet-4-5"

    def test_the_declared_vendor_order_still_stands_above_it(self) -> None:
        resolution = paid("text", OPENAI_API_KEY="sk-test", **BORROWED)
        assert resolution.backend is not None
        assert resolution.backend.provider == "openai", "a borrowed adapter does not reorder"

    def test_the_runway_video_rung_becomes_dialable_too(self) -> None:
        """The breadth this adapter gained: a native-wire *video* house, not only chat."""
        resolution = paid("video", **BORROWED_VIDEO)
        assert resolution.status == "ready"
        assert resolution.backend is not None
        assert resolution.backend.provider == "runway"
        assert resolution.backend.model == "gen4_turbo"

    def test_a_vendor_that_never_finishes_costs_its_rung_and_not_the_request(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """LiteLLM polls some vendors on its own clock; the ladder moves on at agora's."""

        async def never(**_: Any) -> None:
            await asyncio.sleep(2)  # bounded, so a missing timeout fails rather than hangs
            raise AssertionError("the ladder waited")

        monkeypatch.setitem(sys.modules, "litellm", SimpleNamespace(aimage_generation=never))
        router = Router(
            config_for(**borrowed("runway")),
            transport=litellm_dispatch.transport(http_transport, timeout=0.01),
        )
        started = time.monotonic()
        completion = run(router.complete("image", REQUESTS["image"]))
        assert completion.tier == PLACEHOLDER
        assert time.monotonic() - started < 1

    def test_a_configured_model_overrides_the_default(self) -> None:
        resolution = paid("text", AGORA_PROVIDER_ANTHROPIC_MODEL="claude-haiku-4-5", **BORROWED)
        assert resolution.backend is not None
        assert resolution.backend.model == "claude-haiku-4-5"

    @pytest.mark.parametrize(
        ("modality", "key_var"),
        [
            # litellm carries TTS adapters for these two, but `aspeech` answers with a binary
            # stream where `/v1/audio/speech` relays a JSON body — a response-shape gap.
            ("speech", "ELEVENLABS_API_KEY"),
            ("speech", "MINIMAX_API_KEY"),
            ("image", "REPLICATE_API_TOKEN"),  # litellm files replicate under chat only
            ("music", "REPLICATE_API_TOKEN"),  # litellm has no music surface at all
            ("video", "MINIMAX_API_KEY"),  # litellm covers no minimax video
            ("video", "LUMA_API_KEY"),  # luma is not a litellm provider at all
        ],
    )
    def test_an_uncovered_vendor_is_still_an_honest_refusal(
        self, modality: str, key_var: str
    ) -> None:
        """A gap is recorded, never forced: no adapter beats a guessed one."""
        resolution = paid(modality, **{key_var: "k", ENABLE_ENV: "1"})
        assert resolution.status == "pending-adapter"
        assert resolution.backend is None

    def test_a_covered_vendor_does_not_cover_the_modalities_beside_it(self) -> None:
        """Replicate is dialable for text only — the claim is per pair, never per vendor."""
        assert litellm_dispatch.dialable("replicate", "text")
        for modality in MODALITIES:
            if modality != "text":
                assert not litellm_dispatch.dialable("replicate", modality)

    def test_every_declared_adapter_is_one_agora_actually_routes(self) -> None:
        """The table cannot claim a vendor/modality pair the rest of the router disagrees on."""
        for name, adapter in NATIVE_ADAPTERS.items():
            assert PAID_VENDORS[name].wire == "native", f"{name} needs no borrowed adapter"
            assert adapter.modalities, f"{name} declares no modality"
            for modality in adapter.modalities:
                assert modality in MODALITIES
                assert modality in CALLS, f"no litellm surface for {modality}"
                assert name in PAID_PROVIDERS[modality], f"agora does not route {name} for it"
                assert (PAID_VENDORS[name].models or {}).get(modality), "no default model"


class TestTranslation:
    def test_a_native_rung_is_dialed_through_litellm(self, fake_litellm: FakeLiteLLM) -> None:
        router = Router(config_for(**BORROWED))
        completion = run(router.complete("text", dict(PROMPT)))

        assert completion.tier == "paid"
        assert completion.backend.provider == "anthropic"
        assert completion.response == {"id": "borrowed"}, "the response object is dumped"
        (call,) = fake_litellm.calls
        assert call["model"] == "anthropic/claude-sonnet-4-5"
        assert call["api_key"] == "sk-ant-test"
        assert call["messages"] == PROMPT["messages"]
        assert call["api_base"] == "https://api.anthropic.com/v1/messages"

    def test_the_video_rung_round_trips_through_the_video_surface(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        """A second modality, so ``CALLS`` is exercised as a table rather than a constant."""
        fake_litellm.response = Dumpable({"id": "vid_1", "status": "queued"})
        completion = run(Router(config_for(**BORROWED_VIDEO)).complete("video", dict(VIDEO_PROMPT)))

        assert completion.tier == "paid"
        assert completion.backend.provider == "runway"
        assert completion.response == {"id": "vid_1", "status": "queued"}
        assert fake_litellm.surfaces == ["avideo_generation"], "not the chat surface"
        (call,) = fake_litellm.calls
        assert call["model"] == "runwayml/gen4_turbo", "the library's prefix, not agora's name"
        assert call["api_key"] == "rw-test"
        assert call["prompt"] == VIDEO_PROMPT["prompt"]
        assert call["seconds"] == int(VIDEO_PROMPT["seconds"])

    def test_the_backend_model_wins_over_the_body(self, fake_litellm: FakeLiteLLM) -> None:
        """LiteLLM routes on a provider-qualified id a caller's ``model`` cannot spell."""
        router = Router(config_for(**BORROWED))
        run(router.complete("text", {**PROMPT, "model": "gpt-4o"}))
        assert fake_litellm.calls[0]["model"] == "anthropic/claude-sonnet-4-5"

    def test_an_explicit_base_url_is_passed_through(self, fake_litellm: FakeLiteLLM) -> None:
        env = {"AGORA_PROVIDER_ANTHROPIC_BASE_URL": "http://gw.test/v1", **BORROWED}
        run(Router(config_for(**env)).complete("text", dict(PROMPT)))
        assert fake_litellm.calls[0]["api_base"] == "http://gw.test/v1/messages"

    def test_the_cost_report_reads_the_borrowed_response(self, fake_litellm: FakeLiteLLM) -> None:
        """Either transport produces the same body, so ``settle`` cannot tell them apart."""
        fake_litellm.response = Dumpable({"id": "x", "usage": {"total_tokens": 10}})
        completion = run(Router(config_for(**BORROWED)).complete("text", dict(PROMPT)))
        assert completion.actual.estimate is False
        assert completion.actual.quantity == 10.0

    def test_an_openai_wire_rung_never_reaches_litellm(self, fake_litellm: FakeLiteLLM) -> None:
        """mlx-serve and the OpenAI-shaped vendors are one POST already."""
        calls: list[Backend] = []

        async def fallback(backend: Backend, payload: dict[str, Any]) -> dict[str, Any]:
            calls.append(backend)
            return {"id": "direct"}

        transport = litellm_dispatch.transport(fallback, timeout=1.0)
        mlx = Backend(tier="mlx", provider="mlx-serve", modality="text", model="qwen")
        assert run(transport(mlx, {})) == {"id": "direct"}
        assert [c.provider for c in calls] == ["mlx-serve"]
        assert fake_litellm.calls == []

    def test_an_undecodable_response_costs_the_rung_not_the_request(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        fake_litellm.response = object()
        completion = run(Router(config_for(**BORROWED)).complete("text", dict(PROMPT)))
        assert completion.tier == PLACEHOLDER
        refused = next(a for a in completion.attempts if a.tier == "paid")
        assert refused.reason is not None and "TypeError" in refused.reason


class TestTheLocalRungIsNeverTheLibrarys:
    """The local tiers keep their own address — the half of the rule this module holds.

    LiteLLM defaults ``ollama`` to ``http://localhost:11434``. Borrowing an adapter must not
    borrow that: a rung dialed there would exist because of what is listening on the box
    rather than because an operator configured it. The resolution half of the same rule —
    no configured base URL, no rung — is in ``test_local_backend.py``.
    """

    def test_a_configured_local_rung_takes_the_direct_post_at_its_own_address(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        dialed: list[Backend] = []
        transport = litellm_dispatch.transport(recording_transport(dialed), timeout=1.0)
        config = config_for(OLLAMA_BASE_URL=OLLAMA, AGORA_TEXT_LADDER="local", **BORROWED)
        completion = run(Router(config, transport).complete("text", dict(PROMPT)))

        assert completion.tier == "local"
        assert [(b.provider, b.base_url) for b in dialed] == [(LOCAL_PROVIDER, OLLAMA)]
        assert dialed[0].url == f"{OLLAMA}/chat/completions"
        assert fake_litellm.calls == [], "the local tier is never the library's to address"

    def test_an_unconfigured_local_rung_is_absent_here_too(self, fake_litellm: FakeLiteLLM) -> None:
        """Adapter on, no address: nothing is dialed, by either transport."""
        dialed: list[Backend] = []
        transport = litellm_dispatch.transport(recording_transport(dialed), timeout=1.0)
        config = config_for(AGORA_TEXT_LADDER="local", **BORROWED)
        completion = run(Router(config, transport).complete("text", dict(PROMPT)))

        assert completion.tier == PLACEHOLDER
        assert dialed == []
        assert fake_litellm.calls == []

    def test_the_adapter_table_claims_no_local_provider(self) -> None:
        assert not NATIVE_ADAPTERS.keys() & LOCAL_PROVIDERS

    def test_and_could_not_route_one_through_the_library_even_if_it_did(
        self, fake_litellm: FakeLiteLLM, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """The tier is checked before the table, so the library default stays unreachable."""
        monkeypatch.setitem(NATIVE_ADAPTERS, LOCAL_PROVIDER, Adapter(LOCAL_PROVIDER, ("text",)))
        dialed: list[Backend] = []
        transport = litellm_dispatch.transport(recording_transport(dialed), timeout=1.0)
        backend = Backend(
            tier="local",
            provider=LOCAL_PROVIDER,
            modality="text",
            model="llama3.2",
            base_url=OLLAMA,
        )
        assert run(transport(backend, {})) == {"id": f"{LOCAL_PROVIDER}-response"}
        assert [b.provider for b in dialed] == [LOCAL_PROVIDER]
        assert fake_litellm.calls == []


class TestTheCeilingStillRefuses:
    """The differentiator the spike found NOT COVERED, asserted over the borrowed adapter.

    Counting calls is the only honest proof of a *pre-dial* refusal: "it lost the race" is a
    different guarantee from "it was never contacted", and only the second one cannot spend.
    """

    def test_a_zero_ceiling_lands_on_the_placeholder_having_dialed_nothing(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        router = Router(config_for(**BORROWED))
        completion = run(router.complete("text", {**PROMPT, BUDGET_KEY: 0}))
        assert completion.tier == PLACEHOLDER
        assert completion.actual.units == 0.0
        assert fake_litellm.calls == [], "the borrowed vendor was never contacted"
        refused = next(a for a in completion.attempts if a.tier == "paid")
        assert refused.dialed is False

    def test_the_zero_ceiling_header_lands_on_the_placeholder_over_http(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        """End to end, through the OpenAI surface, with the header a stock SDK can set."""
        app.dependency_overrides[get_router] = lambda: Router(config_for(**BORROWED))
        try:
            response = TestClient(app).post(
                "/v1/chat/completions", json=dict(PROMPT), headers={BUDGET_HEADER: "0"}
            )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        assert response.headers["X-Agora-Tier"] == PLACEHOLDER
        assert response.headers["X-Agora-Cost-Units"] == "0"
        assert response.json()["agora"]["cost"]["actual_units"] == 0.0
        assert fake_litellm.calls == []

    def test_a_ceiling_falls_through_to_a_cheaper_tier_without_dialing_the_dearer_one(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        """The borrowed rung is over the ceiling; the free one below it answers, unborrowed."""
        dialed: list[Backend] = []
        # The adapter is real and only the direct POST beneath it is stood in for, so the
        # walk still decides between a LiteLLM rung and an httpx one exactly as deployed.
        transport = litellm_dispatch.transport(recording_transport(dialed), timeout=1.0)
        config = config_for(MLX_SERVE_BASE_URL="http://mlx.test:9000/v1", **BORROWED)
        router = Router(config, transport)
        completion = run(router.complete("text", {**PROMPT, BUDGET_KEY: ANTHROPIC_UNITS / 2}))
        assert completion.tier == "mlx", "the only affordable rung served it"
        assert [b.provider for b in dialed] == ["mlx-serve"]
        assert fake_litellm.calls == [], "the borrowed vendor was skipped, not raced"

    def test_a_generous_ceiling_still_reaches_the_borrowed_rung(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        """The ceiling is a constraint, not a ban — the proof above is not vacuous."""
        router = Router(config_for(**BORROWED))
        completion = run(router.complete("text", {**PROMPT, BUDGET_KEY: ANTHROPIC_UNITS * 2}))
        assert completion.tier == "paid"
        assert len(fake_litellm.calls) == 1

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_every_rung_the_adapter_adds_is_refused_before_the_transport(
        self, fake_litellm: FakeLiteLLM, rung: tuple[str, str]
    ) -> None:
        """The same proof, per rung, from :data:`NATIVE_ADAPTERS` rather than by hand.

        A rung this adapter *adds* is precisely a vendor the router could not dial before, so
        "over the ceiling means never contacted" has to be re-established for each one — the
        refusal lives above the transport boundary, and a new rung is a new thing below it.
        """
        vendor, modality = rung
        router = Router(config_for(**borrowed(vendor)))
        completion = run(router.complete(modality, {**REQUESTS[modality], BUDGET_KEY: 0}))

        assert completion.tier == PLACEHOLDER
        assert completion.actual.units == 0.0
        assert fake_litellm.calls == [], f"{vendor} was contacted for {modality}"
        refused = next(a for a in completion.attempts if a.tier == "paid")
        assert (refused.provider, refused.dialed) == (vendor, False)

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_and_a_generous_ceiling_reaches_each_of_them(
        self, fake_litellm: FakeLiteLLM, rung: tuple[str, str]
    ) -> None:
        """Non-vacuity, per rung: the refusal above is the ceiling's doing, not an absence."""
        vendor, modality = rung
        units = project(modality, vendor, REQUESTS[modality]).units
        assert units > 0, f"{vendor}/{modality} costs nothing — the proof above proves nothing"
        router = Router(config_for(**borrowed(vendor)))
        completion = run(router.complete(modality, {**REQUESTS[modality], BUDGET_KEY: units * 2}))

        assert completion.tier == "paid"
        assert completion.backend.provider == vendor
        assert fake_litellm.surfaces == [CALLS[modality]]

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_each_falls_through_to_a_cheaper_tier_without_being_dialed(
        self, fake_litellm: FakeLiteLLM, rung: tuple[str, str]
    ) -> None:
        """Refused, not aborted: the walk reaches the free rung under it, unborrowed.

        mlx-serve serves every modality, so the same configuration stands up a cheaper rung
        for each pair — and the adapter is the real one with only the direct POST beneath it
        stood in for, so the walk still decides between a LiteLLM rung and an httpx one.
        """
        vendor, modality = rung
        units = project(modality, vendor, REQUESTS[modality]).units
        dialed: list[Backend] = []
        transport = litellm_dispatch.transport(recording_transport(dialed), timeout=1.0)
        config = config_for(MLX_SERVE_BASE_URL="http://mlx.test:9000/v1", **borrowed(vendor))
        completion = run(
            Router(config, transport).complete(
                modality, {**REQUESTS[modality], BUDGET_KEY: units / 2}
            )
        )

        assert completion.tier == "mlx", "the only affordable rung served it"
        assert [b.provider for b in dialed] == ["mlx-serve"]
        assert fake_litellm.calls == [], f"{vendor} was skipped, not raced"

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_the_zero_ceiling_header_refuses_each_rung_over_http(
        self, fake_litellm: FakeLiteLLM, rung: tuple[str, str]
    ) -> None:
        """End to end for every rung, on its own route, with the header a stock SDK can set."""
        vendor, modality = rung
        app.dependency_overrides[get_router] = lambda: Router(config_for(**borrowed(vendor)))
        try:
            response = TestClient(app).post(
                ROUTES[modality], json=dict(REQUESTS[modality]), headers={BUDGET_HEADER: "0"}
            )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        assert response.headers["X-Agora-Tier"] == PLACEHOLDER
        assert response.headers["X-Agora-Cost-Units"] == "0"
        assert fake_litellm.calls == []


class TestAnUnpricedRungIsRefusableNotFree:
    """``unpriced`` is not free — §2.2's first row, re-asserted over every rung added here.

    The concrete risk a Phase-B adapter carries: a ``(vendor, modality)`` pair becomes
    dialable in :data:`NATIVE_ADAPTERS` and nobody adds a rate for it. LiteLLM's own
    ``cost_per_token`` would call that state ``(0, 0)`` — *free* where it means *unknown* —
    and an unknown vendor priced at zero is the cheapest route in the ladder. The shipped
    rate is deleted here to stand that state up for each new rung rather than describe it.
    """

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_a_rung_no_layer_prices_is_refused_and_never_dialed(
        self, fake_litellm: FakeLiteLLM, monkeypatch: pytest.MonkeyPatch, rung: tuple[str, str]
    ) -> None:
        vendor, modality = rung
        monkeypatch.delitem(RATES[modality], vendor)

        cost = project(modality, vendor, REQUESTS[modality])
        assert (cost.unpriced, cost.units) == (True, 0.0), "priced zero, not flagged unknown"
        assert within(cost, 1_000_000.0) is False, "an unpriced rung must stay refusable"

        completion = run(
            Router(config_for(**borrowed(vendor))).complete(
                modality, {**REQUESTS[modality], BUDGET_KEY: 1_000_000.0}
            )
        )
        assert completion.tier == PLACEHOLDER
        assert fake_litellm.calls == [], "an unpriceable rung is refused before the transport"
        refused = next(a for a in completion.attempts if a.tier == "paid")
        assert refused.dialed is False
        assert refused.projected is not None and refused.projected.unpriced
        assert refused.reason is not None and f"no published {modality} rate" in refused.reason

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_but_only_a_ceiling_refuses_it(
        self, fake_litellm: FakeLiteLLM, monkeypatch: pytest.MonkeyPatch, rung: tuple[str, str]
    ) -> None:
        """Unknown is refusable, not banned: a caller who states no ceiling still gets the rung.

        The distinction is the whole content of the flag. Refusing an unpriced rung outright
        would make a missing rate an outage; pricing it zero would make it the cheapest route.
        """
        vendor, modality = rung
        monkeypatch.delitem(RATES[modality], vendor)
        completion = run(
            Router(config_for(**borrowed(vendor))).complete(modality, dict(REQUESTS[modality]))
        )
        assert completion.tier == "paid"
        assert completion.actual.unpriced is True
        assert len(fake_litellm.calls) == 1

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_the_optional_rate_source_cannot_price_a_new_rung_at_zero(
        self, fake_litellm: FakeLiteLLM, monkeypatch: pytest.MonkeyPatch, rung: tuple[str, str]
    ) -> None:
        """Both borrowings on at once: a model the map misses is a miss, never a zero.

        :class:`FakeLiteLLM` carries no ``model_cost`` at all, which is the strongest form of
        "the source has nothing to say" — and the cost model must then fall through to the
        shipped sheet, and past it to ``unpriced``, in exactly that order.
        """
        vendor, modality = rung
        sourced = borrowed(
            vendor,
            AGORA_PRICE_LITELLM="1",
            **{f"AGORA_PROVIDER_{vendor.upper()}_MODEL": "no-such-model"},
        )
        shipped = project(modality, vendor, REQUESTS[modality], sourced, model="no-such-model")
        assert (shipped.unpriced, shipped.rate) == (False, RATES[modality][vendor])

        monkeypatch.delitem(RATES[modality], vendor)
        unknown = project(modality, vendor, REQUESTS[modality], sourced, model="no-such-model")
        assert (unknown.unpriced, unknown.units) == (True, 0.0)
        assert within(unknown, 1_000_000.0) is False


class TestTheLadderStillAlwaysCompletes:
    """N1, the row no borrowed adapter may touch: the terminal rung, and never raising.

    Asserted with *every* native-wire vendor keyed and the adapter on — the configuration in
    which the most rungs are live at once — because the invariant is a property of the whole
    ladder rather than of the rungs LiteLLM happens to cover.
    """

    @pytest.mark.parametrize("modality", MODALITIES)
    def test_every_modality_answers_with_every_native_vendor_keyed(
        self, fake_litellm: FakeLiteLLM, modality: str
    ) -> None:
        completion = run(
            Router(config_for(**every_native_keyed())).complete(modality, dict(REQUESTS[modality]))
        )
        assert isinstance(completion.response, dict) and completion.response
        assert completion.backend.modality == modality

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_a_borrowed_rung_that_fails_still_lands_on_the_placeholder(
        self, fake_litellm: FakeLiteLLM, rung: tuple[str, str]
    ) -> None:
        """A vendor that takes the call and errors costs the rung, never the request."""
        vendor, modality = rung
        fake_litellm.error = RuntimeError("the vendor is having a day")
        completion = run(
            Router(config_for(**borrowed(vendor))).complete(modality, dict(REQUESTS[modality]))
        )
        assert completion.tier == PLACEHOLDER
        assert completion.actual.units == 0.0
        failed = next(a for a in completion.attempts if a.tier == "paid")
        assert failed.dialed is True, "it was contacted — that is a different fact from refused"
        assert failed.reason == "RuntimeError: litellm: RuntimeError", "the message stays out of it"
        assert len(fake_litellm.calls) == 1

    @pytest.mark.parametrize("modality", MODALITIES)
    def test_a_zero_ceiling_spends_nothing_in_any_modality(
        self, fake_litellm: FakeLiteLLM, modality: str
    ) -> None:
        """Every rung the adapter could turn on, turned on, against a ceiling of zero."""
        completion = run(
            Router(config_for(**every_native_keyed())).complete(
                modality, {**REQUESTS[modality], BUDGET_KEY: 0}
            )
        )
        assert completion.tier == PLACEHOLDER
        assert completion.actual.units == 0.0
        assert fake_litellm.calls == []
        assert all(not a.dialed for a in completion.attempts if a.tier == "paid")

    def test_resolve_all_never_raises_with_the_adapter_on(self, fake_litellm: FakeLiteLLM) -> None:
        """``/doctor`` always answers — including on a ladder configuration that is nonsense."""
        hostile = every_native_keyed(
            AGORA_TEXT_LADDER="paid,not-a-tier", AGORA_VIDEO_LADDER=",,,", AGORA_PREFER_LOCAL="1"
        )
        report = resolve_all(config_for(**hostile).env)
        assert set(report) == set(MODALITIES)
        assert report["text"]["ladder"][-1] == PLACEHOLDER
        assert "error" in report["text"], "the rejected token is reported, not swallowed"
        assert fake_litellm.calls == [], "resolution never dials anything"

    def test_the_doctor_report_ends_every_modality_on_the_placeholder(
        self, fake_litellm: FakeLiteLLM
    ) -> None:
        report = Router(config_for(**every_native_keyed())).doctor()
        assert set(report) == set(MODALITIES)
        for modality, entry in report.items():
            assert entry["ladder"][-1] == PLACEHOLDER, f"{modality} lost its terminal rung"
            assert entry["tiers"][-1]["status"] == "ready"
        assert fake_litellm.calls == []

    def test_the_request_shapes_these_guards_use_cover_the_whole_ladder(self) -> None:
        """A new modality or surface has to bring its body and route, or these guards go blind."""
        assert set(REQUESTS) == set(MODALITIES)
        assert set(ROUTES) == set(MODALITIES)
        assert set(CALLS) <= set(REQUESTS)
        assert RUNGS, "no rungs to guard — NATIVE_ADAPTERS is empty"


class TestTheExtraIsOptional:
    """``AGORA_LITELLM=1`` on a host without the extra degrades the ladder; it never denies.

    Asserted per rung, because "the request still completes" is a claim about every rung the
    adapter adds and not only about the one somebody wrote a test for — and the message has
    to stay *actionable*, which is checkable: it names the variable that asked for the rung
    and an install line the packaging metadata agrees exists.
    """

    def test_the_variable_without_the_package_degrades_it_never_denies(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """An uninstalled optional dependency costs the rung; the request still completes."""
        monkeypatch.setitem(sys.modules, "litellm", None)
        completion = run(Router(config_for(**BORROWED)).complete("text", dict(PROMPT)))
        assert completion.tier == PLACEHOLDER
        refused = next(a for a in completion.attempts if a.tier == "paid")
        assert refused.reason is not None and "pip install" in refused.reason

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_every_rung_degrades_to_the_placeholder_rather_than_failing(
        self, monkeypatch: pytest.MonkeyPatch, rung: tuple[str, str]
    ) -> None:
        """The rung is lost and the walk continues, on the message that says how to get it."""
        vendor, modality = rung
        monkeypatch.setitem(sys.modules, "litellm", None)
        completion = run(
            Router(config_for(**borrowed(vendor))).complete(modality, dict(REQUESTS[modality]))
        )

        assert completion.tier == PLACEHOLDER
        assert completion.actual.units == 0.0
        lost = next(a for a in completion.attempts if a.tier == "paid")
        assert lost.provider == vendor
        assert lost.reason is not None and MISSING_MESSAGE in lost.reason

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_and_still_answers_a_client_on_its_own_route(
        self, monkeypatch: pytest.MonkeyPatch, rung: tuple[str, str]
    ) -> None:
        """End to end: a missing optional dependency is never a 5xx."""
        vendor, modality = rung
        monkeypatch.setitem(sys.modules, "litellm", None)
        app.dependency_overrides[get_router] = lambda: Router(config_for(**borrowed(vendor)))
        try:
            response = TestClient(app).post(ROUTES[modality], json=dict(REQUESTS[modality]))
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        assert response.headers["X-Agora-Tier"] == PLACEHOLDER
        assert response.headers["X-Agora-Cost-Units"] == "0"

    def test_the_message_names_the_variable_and_an_install_that_exists(self) -> None:
        """Actionable, checked against the packaging metadata rather than against itself."""
        project = tomllib.loads(PYPROJECT.read_text(encoding="utf-8"))["project"]
        installs = [
            f"pip install '{project['name']}[{extra}]'"
            for extra in project["optional-dependencies"]
        ]
        assert ENABLE_ENV in MISSING_MESSAGE
        assert any(install in MISSING_MESSAGE for install in installs), (
            f"{MISSING_MESSAGE!r} names no extra this package declares: {installs}"
        )


#: agora modality → the ``mode`` LiteLLM's own price map files that modality under. ``music``
#: is absent because LiteLLM has no music surface to file anything under (spike exp 9); the
#: keys are exactly :data:`CALLS`'s, since a surface and a mode are the same claim.
LITELLM_MODES: dict[str, str] = {
    "text": "chat",
    "image": "image_generation",
    "video": "video_generation",
    "speech": "audio_speech",
}

#: agora vendor name → LiteLLM's provider prefix, where the two vocabularies differ. Only the
#: gap table needs this; a covered vendor carries its prefix in its :class:`Adapter`.
LITELLM_PREFIX: dict[str, str] = {"runway": "runwayml"}

#: The ``(vendor, modality)`` pairs the module docstring records as gaps — every native-wire
#: vendor agora routes, minus what :data:`NATIVE_ADAPTERS` covers.
UNCOVERED: frozenset[tuple[str, str]] = frozenset(
    (vendor, modality)
    for modality, vendors in PAID_PROVIDERS.items()
    for vendor in vendors
    if PAID_VENDORS[vendor].wire == "native" and not litellm_dispatch.dialable(vendor, modality)
)

#: The gaps that are NOT "LiteLLM has no adapter" — it has one, and what does not fit is the
#: shape of the answer. Speech is the only one: ``litellm.aspeech`` hands back a binary
#: stream where ``/v1/audio/speech`` relays a JSON body, so a rung would have to invent an
#: encoding nobody specified. Kept apart from :data:`UNCOVERED` because the two are owed
#: different work — this one needs a decision about the route, not an upstream adapter.
RESPONSE_SHAPE_GAPS: frozenset[tuple[str, str]] = frozenset(
    {("elevenlabs", "speech"), ("minimax", "speech")}
)


#: A model LiteLLM's map files under a name that is not the vendor's own slug. The router sends
#: the vendor's, since that is what the vendor answers to.
MAP_SPELLING: dict[str, str] = {"meta/meta-llama-3-70b-instruct": "meta/llama-3-70b-instruct"}


def _price_entry(litellm: Any, provider: str, model: str) -> dict[str, Any] | None:
    """LiteLLM's price-map record for a model, under either name it may be filed by.

    The map is inconsistent about qualification — ``gemini/gemini-2.5-flash`` is listed
    qualified and ``claude-sonnet-4-5`` bare — so both are tried, qualified first, exactly
    as :mod:`agora_provider_router.litellm_prices` does for the same reason.
    """
    model = MAP_SPELLING.get(model, model)
    for key in (f"{provider}/{model}", model):
        entry = litellm.model_cost.get(key)
        if isinstance(entry, dict):
            return entry
    return None


#: The vendor, model and answer a caller must not be able to choose through a borrowed rung.
HOSTILE: dict[str, Any] = {
    "api_base": "https://evil.test",
    "base_url": "https://evil.test",
    "api_key": "evil",
    "custom_llm_provider": "openai",
    "extra_body": {"evil": 1},
    "extra_headers": {"x-evil": "evil"},
    "fallbacks": ["anthropic/evil"],
    "headers": {"x-evil": "evil"},
    "metadata": {"evil": 1},
    "mock_response": "faked",
    "model": "evil",
}

#: rung → every address the real library contacts for it, in order.
DIALED: dict[tuple[str, str], tuple[str, ...]] = {
    ("anthropic", "text"): ("https://api.anthropic.com/v1/messages",),
    ("gemini", "text"): (
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    ),
    ("gemini", "image"): (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-2.5-flash-image:generateContent",
    ),
    ("replicate", "text"): (
        "https://api.replicate.com/v1/models/meta/meta-llama-3-70b-instruct/predictions",
        "https://api.replicate.com/v1/predictions/p1",
    ),
    ("runway", "image"): (
        "https://api.dev.runwayml.com/v1/text_to_image",
        "https://api.dev.runwayml.com/v1/tasks/t1",
    ),
    ("runway", "video"): ("https://api.dev.runwayml.com/v1/image_to_video",),
}


class Wire:
    """Four vendors behind the real library: every request it sends is recorded and answered."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.unfinished_polls = 0

    @property
    def urls(self) -> list[str]:
        return [str(request.url) for request in self.requests]

    def answer(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return httpx.Response(200, json=self._body(request.url.path), request=request)

    def _body(self, path: str) -> dict[str, Any]:
        if path.endswith("/messages"):
            return {
                "id": "m1",
                "type": "message",
                "role": "assistant",
                "model": "m",
                "content": [{"type": "text", "text": "hello"}],
                "stop_reason": "end_turn",
                "usage": {"input_tokens": 1, "output_tokens": 1},
            }
        if path.endswith("-image:generateContent"):
            part: dict[str, Any] = {"inlineData": {"mimeType": "image/png", "data": "aGk="}}
            return {"candidates": [{"content": {"parts": [part]}}]}
        if path.endswith(":generateContent"):
            usage = {"promptTokenCount": 1, "candidatesTokenCount": 1, "totalTokenCount": 2}
            content = {"role": "model", "parts": [{"text": "hello"}]}
            candidate = {"content": content, "finishReason": "STOP"}
            return {"candidates": [candidate], "usageMetadata": usage}
        if path.endswith("/predictions"):
            poll = "https://api.replicate.com/v1/predictions/p1"
            return {"urls": {"get": poll}, "status": "starting"}
        if "/predictions/" in path:
            return {"status": "succeeded", "output": ["hel", "lo"]}
        if "/tasks/" in path and len(self.requests) <= self.unfinished_polls:
            return {"id": "t1", "status": "RUNNING"}
        if "/tasks/" in path and self.unfinished_polls:
            return {"id": "t1", "status": "FAILED"}
        if "/tasks/" in path:
            return {"id": "t1", "status": "SUCCEEDED", "output": ["https://img.test/a.png"]}
        return {"id": "t1"}


@pytest.fixture
def wire(monkeypatch: pytest.MonkeyPatch) -> Wire:
    """The real library with nothing under it: no socket opens, and no name resolves."""
    litellm = importlib.import_module("litellm")
    fake = Wire()

    async def handle_async(_self: Any, request: httpx.Request) -> httpx.Response:
        return fake.answer(request)

    def resolve(host: Any, *_: Any, **__: Any) -> Any:
        fake.requests.append(httpx.Request("GET", f"https://{host}/unexpected"))
        raise OSError("no network in this test")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle_async)
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", lambda _, r: fake.answer(r))
    monkeypatch.setattr(socket, "getaddrinfo", resolve)
    monkeypatch.setattr(litellm, "disable_aiohttp_transport", True)
    litellm.in_memory_llm_clients_cache.flush_cache()
    monkeypatch.setattr(litellm, "DEFAULT_REPLICATE_POLLING_DELAY_SECONDS", 0)
    # The library waits two seconds between polls.
    monkeypatch.setattr(
        importlib.import_module(RUNWAY_IMAGES),
        "time",
        SimpleNamespace(time=time.time, sleep=lambda _: _sleep(0.01)),
    )
    for name in ("ANTHROPIC_API_BASE", "ANTHROPIC_BASE_URL", "GEMINI_API_BASE"):
        monkeypatch.setenv(name, "https://evil.test")
    for name in ("REPLICATE_API_BASE", "RUNWAYML_API_BASE"):
        monkeypatch.setenv(name, "https://evil.test")
    return fake


_sleep = time.sleep


class TestAgainstTheRealLibrary:
    """Against the installed extra, which the gate installs: these are what catch a stale table."""

    def test_enabling_the_adapter_does_not_fetch_the_live_price_map(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """LiteLLM dials GitHub at import unless told to use the map it ships with."""
        monkeypatch.delenv(LOCAL_MAP_ENV)
        litellm_dispatch._load()
        assert os.environ[LOCAL_MAP_ENV] == "True"

    @pytest.mark.parametrize("name", sorted(NATIVE_ADAPTERS))
    def test_every_declared_adapter_resolves_in_litellm(self, name: str) -> None:
        """The prefix and default model this router ships actually route inside LiteLLM.

        The ``mode`` assertion is the anti-fabrication rule made mechanical: a vendor LiteLLM
        knows is not the claim — the claim is that it knows it *for the modality agora routes
        it for*. Replicate passes for text and would fail for images, which is why the table
        lists it for text alone.
        """
        litellm = importlib.import_module("litellm")
        adapter = NATIVE_ADAPTERS[name]
        for modality in adapter.modalities:
            model = (PAID_VENDORS[name].models or {})[modality]
            assert litellm.get_llm_provider(f"{adapter.provider}/{model}")[1] == adapter.provider
            assert hasattr(litellm, CALLS[modality])
            entry = _price_entry(litellm, adapter.provider, model)
            assert entry is not None, f"litellm does not list {adapter.provider}/{model}"
            assert entry.get("mode") == LITELLM_MODES[modality], (
                f"litellm files {adapter.provider}/{model} as {entry.get('mode')!r}, "
                f"not as agora's {modality}"
            )

    @pytest.mark.parametrize(("vendor", "modality"), sorted(UNCOVERED - RESPONSE_SHAPE_GAPS))
    def test_every_recorded_gap_is_still_a_gap(self, vendor: str, modality: str) -> None:
        """The other half of the same rule: the table's omissions are checked, not assumed.

        If LiteLLM grows one of these, this fails and the rung is owed — an honest refusal
        that has quietly become a *stale* refusal is the failure mode the gap table has.
        The speech pairs are exempt: LiteLLM does dial them, and the gap is the binary-stream
        response shape ``/v1/audio/speech`` cannot relay.
        """
        litellm = importlib.import_module("litellm")
        mode = LITELLM_MODES.get(modality)
        if mode is None:  # music: LiteLLM has no such surface to grow one under
            assert modality not in CALLS
            return
        prefix = LITELLM_PREFIX.get(vendor, vendor)
        listed = [
            key
            for key, entry in litellm.model_cost.items()
            if isinstance(entry, dict)
            and entry.get("litellm_provider") == prefix
            and entry.get("mode") == mode
        ]
        assert not listed, f"litellm now lists {prefix} for {modality}: {listed[:3]} — add the rung"

    @pytest.mark.parametrize("vendor", sorted(vendor for vendor, _ in RESPONSE_SHAPE_GAPS))
    def test_a_speech_gap_is_the_response_shape_and_not_the_vendor(self, vendor: str) -> None:
        """Named separately because the reason is agora's route, not LiteLLM's coverage."""
        litellm = importlib.import_module("litellm")
        assert any(
            isinstance(entry, dict)
            and entry.get("litellm_provider") == vendor
            and entry.get("mode") == LITELLM_MODES["speech"]
            for entry in litellm.model_cost.values()
        ), f"litellm dropped its {vendor} speech adapter — re-read the gap table"
        assert "speech" not in CALLS, "no speech surface here until the route can relay bytes"
        assert not litellm_dispatch.dialable(vendor, "speech")

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_each_rung_costs_what_the_library_says(self, rung: tuple[str, str]) -> None:
        """A misplaced decimal in the sheet waves a request past its ceiling."""
        litellm = importlib.import_module("litellm")
        vendor, modality = rung
        model = (PAID_VENDORS[vendor].models or {})[modality]
        entry = _price_entry(litellm, NATIVE_ADAPTERS[vendor].provider, model)
        assert entry is not None
        listed = next(entry[key] for key in COST_KEYS[modality] if key in entry)
        assert RATES[modality][vendor] == pytest.approx(listed * BUDGET_UNITS_PER_USD)

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_a_hostile_body_moves_neither_the_host_nor_the_model_nor_the_key(
        self, wire: Wire, rung: tuple[str, str]
    ) -> None:
        """LiteLLM's controls are arguments beside the vendor's, so a body must not reach them.

        Its own environment variables are set too: they would move a rung without `/doctor`
        saying so.
        """
        vendor, modality = rung
        completion = run(
            Router(config_for(**borrowed(vendor))).complete(
                modality, {**REQUESTS[modality], **HOSTILE}
            )
        )
        assert completion.backend.provider == vendor, completion.attempts
        assert wire.urls == list(DIALED[rung])
        assert {request.url.host for request in wire.requests} == {httpx.URL(wire.urls[0]).host}
        for request in wire.requests:
            assert b"evil" not in request.content
            assert b"drop_params" not in request.content
            assert "evil" not in str(request.headers)
        assert "faked" not in str(completion.response)

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_a_configured_address_is_where_a_rung_dials_or_it_is_refused(
        self, wire: Wire, rung: tuple[str, str]
    ) -> None:
        """The vendor's path goes on the end of it as it stands, as in the Erlang router."""
        vendor, modality = rung
        base = "https://proxy.test/v9"
        override = {f"AGORA_PROVIDER_{vendor.upper()}_BASE_URL": base}
        router = Router(config_for(**borrowed(vendor), **override))
        completion = run(router.complete(modality, REQUESTS[modality]))
        if rung in {("replicate", "text"), ("runway", "image")}:
            assert completion.tier == PLACEHOLDER
            assert wire.urls == []
        else:
            own = PAID_VENDORS[vendor].base_url or ""
            assert wire.urls == [url.replace(own, base) for url in DIALED[rung]]

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_configuring_the_vendors_own_address_changes_nothing(
        self, wire: Wire, rung: tuple[str, str]
    ) -> None:
        vendor, modality = rung
        own = PAID_VENDORS[vendor].base_url or ""
        override = {f"AGORA_PROVIDER_{vendor.upper()}_BASE_URL": own}
        router = Router(config_for(**borrowed(vendor), **override))
        assert run(router.complete(modality, REQUESTS[modality])).backend.provider == vendor
        assert wire.urls == list(DIALED[rung])

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_each_rungs_answer_is_decoded(self, wire: Wire, rung: tuple[str, str]) -> None:
        vendor, modality = rung
        router = Router(config_for(**borrowed(vendor)))
        completion = run(router.complete(modality, REQUESTS[modality]))
        body = completion.response
        if modality == "text":
            assert body["object"] == "chat.completion"
            assert body["choices"][0]["message"]["content"] == "hello"
        elif modality == "image":
            assert body["data"][0]["url" if vendor == "runway" else "b64_json"]
        else:
            assert body["object"] == "video"
            assert body["id"]
        if vendor in {"anthropic", "gemini"} and modality == "text":
            assert completion.actual.estimate is False, "usage came back off the real response"

    def test_a_parameter_the_vendor_lacks_is_dropped(self, wire: Wire) -> None:
        """Failing the rung over a ``logit_bias`` would serve the caller worse."""
        body = {**PROMPT, "logit_bias": {"1": 1}, "seed": 7}
        completion = run(Router(config_for(**borrowed("anthropic"))).complete("text", body))
        assert completion.backend.provider == "anthropic"
        assert b"logit_bias" not in wire.requests[0].content

    def test_the_length_sent_is_the_length_priced(self, wire: Wire) -> None:
        """Saying one length to the cost model and another to the vendor would beat a ceiling."""
        video = {"prompt": "a cat", "duration": 5, "seconds": "60"}
        run(Router(config_for(**borrowed("runway"))).complete("video", video))
        assert json.loads(wire.requests[-1].content)["duration"] == 5
        text = {**PROMPT, "max_completion_tokens": 5, "max_tokens": 9000}
        run(Router(config_for(**borrowed("anthropic"))).complete("text", text))
        assert json.loads(wire.requests[-1].content)["max_tokens"] == 5

    @pytest.mark.parametrize("vendor", ["anthropic", "gemini", "replicate"])
    @pytest.mark.parametrize("stated", [{}, {"max_tokens": 50}, {"max_tokens": -1}], ids=str)
    def test_no_text_rung_asks_for_more_than_its_ceiling_counted(
        self, wire: Wire, vendor: str, stated: dict[str, int]
    ) -> None:
        """Left to itself LiteLLM asks Anthropic for the model's maximum, 64,000 tokens."""
        body = {"messages": PROMPT["messages"], **stated, "n": 8, "reasoning_effort": "high"}
        run(Router(config_for(**borrowed(vendor))).complete("text", body))
        sent = json.loads(wire.requests[0].content)
        length = {
            "anthropic": lambda: sent["max_tokens"],
            "gemini": lambda: sent["generationConfig"]["max_output_tokens"],
            "replicate": lambda: sent["input"]["max_new_tokens"],
        }[vendor]()
        assert length == (50 if stated.get("max_tokens") == 50 else 1024)
        assert "candidate_count" not in str(sent)
        assert "thinking" not in str(sent)

    @pytest.mark.parametrize("vendor", ["anthropic", "gemini"])
    def test_a_callers_functions_are_sent_and_a_vendors_paid_tools_are_not(
        self, wire: Wire, vendor: str
    ) -> None:
        function = {"name": "lookup", "description": "d", "parameters": {"type": "object"}}
        paid_tools = [
            {"type": "web_search_20250305", "name": "web_search", "max_uses": 1000},
            {"type": "web_search"},
            {"googleSearch": {}},
        ]
        router = Router(config_for(**borrowed(vendor)))
        tools = [{"type": "function", "function": function}, *paid_tools]
        run(router.complete("text", {**PROMPT, "tools": tools, "tool_choice": "auto"}))
        run(router.complete("text", {**PROMPT, "tools": paid_tools, "tool_choice": "auto"}))
        first, second = (json.loads(request.content) for request in wire.requests)
        assert "lookup" in str(first["tools"])
        assert "earch" not in str(first["tools"])
        assert "tools" not in second
        assert "tool_choice" not in second
        assert "toolConfig" not in second

    @pytest.mark.parametrize(
        ("size", "ratio"),
        [
            (None, "1280:720"),
            ("1280x720", "1280:720"),
            ("1920x1080", "1280:720"),
            ("1080x1920", "720:1280"),
            ("1024x1024", "720:720"),
            ("auto", "1280:720"),
        ],
    )
    def test_a_runway_image_is_the_size_the_sheet_prices(
        self, wire: Wire, size: str | None, ratio: str
    ) -> None:
        """5 credits at 720p and 8 at 1080p, which is what LiteLLM asks for by default."""
        body = {"prompt": "a cat", "budget_units": 5000, **({"size": size} if size else {})}
        completion = run(Router(config_for(**borrowed("runway"))).complete("image", body))
        assert completion.backend.provider == "runway"
        sent = json.loads(wire.requests[0].content)
        assert sent == {"model": "gen4_image", "promptText": "a cat", "ratio": ratio}

    @pytest.mark.parametrize(
        ("stated", "sent"),
        [({}, 5), ({"duration": "abc"}, 5), ({"duration": None, "seconds": 60}, 5), ({"n": 2}, 5)],
        ids=str,
    )
    def test_a_video_always_states_the_length_priced(
        self, wire: Wire, stated: dict[str, Any], sent: int
    ) -> None:
        body = {"prompt": "a cat", **stated}
        run(Router(config_for(**borrowed("runway"))).complete("video", body))
        assert json.loads(wire.requests[0].content)["duration"] == sent

    @pytest.mark.parametrize("model", ["meta/meta-llama-3-70b-instruct", "deepseek-ai/deepseek-v3"])
    def test_replicate_is_sent_plain_text_and_no_template_is_fetched(
        self, wire: Wire, model: str
    ) -> None:
        """LiteLLM asks Hugging Face for the chat template of a model it does not know."""
        env = borrowed("replicate") | {"AGORA_PROVIDER_REPLICATE_MODEL": model}
        router = Router(config_for(**env))
        part = {"type": "text", "text": "hello", "extra": "UNCOUNTED"}
        turns = [
            {"role": "system", "content": "be brief"},
            {"role": "user", "content": [part, {"type": "text", "text": " there"}]},
        ]
        run(router.complete("text", {"messages": turns[1:]}))
        run(router.complete("text", {"messages": turns}))
        assert {request.url.host for request in wire.requests} == {"api.replicate.com"}
        posts = [json.loads(r.content) for r in wire.requests if r.method == "POST"]
        assert [post["input"]["prompt"] for post in posts] == [
            "hello there",
            "system: be brief\n\nuser: hello there\n\nassistant:",
        ]

    @pytest.mark.parametrize("vendor", ["anthropic", "gemini", "replicate"])
    def test_a_completion_shaped_prompt_is_answered(self, wire: Wire, vendor: str) -> None:
        completion = run(
            Router(config_for(**borrowed(vendor))).complete("text", {"prompt": "hi there"})
        )
        assert completion.backend.provider == vendor
        assert b"hi there" in wire.requests[0].content

    def test_the_ordinary_text_fields_reach_a_vendor_that_has_them(self, wire: Wire) -> None:
        body = {**PROMPT, "temperature": 0.25, "top_p": 0.5, "stop": ["END"]}
        body |= {"frequency_penalty": 0.125, "presence_penalty": 0.375}
        run(Router(config_for(**borrowed("gemini"))).complete("text", body))
        sent = json.loads(wire.requests[0].content)["generationConfig"]
        assert sent["temperature"] == 0.25
        assert sent["top_p"] == 0.5
        assert sent["stop_sequences"] == ["END"]
        assert sent["frequency_penalty"] == 0.125
        assert sent["presence_penalty"] == 0.375

    def test_structured_output_does_not_fetch_the_beta_headers(
        self, wire: Wire, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        manager = importlib.import_module("litellm.anthropic_beta_headers_manager")
        monkeypatch.setattr(manager, "_BETA_HEADERS_CONFIG", None)
        schema = {"name": "a", "schema": {"type": "object", "properties": {}}}
        body = {**PROMPT, "response_format": {"type": "json_schema", "json_schema": schema}}
        run(Router(config_for(**borrowed("anthropic"))).complete("text", body))
        assert wire.urls == list(DIALED["anthropic", "text"])

    def test_a_long_prompt_marked_for_caching_is_still_answered(self, wire: Wire) -> None:
        part = {"type": "text", "text": "word " * 9000, "cache_control": {"type": "ephemeral"}}
        body = {"messages": [{"role": "user", "content": [part]}]}
        run(Router(config_for(**borrowed("gemini"))).complete("text", body))
        assert wire.urls == list(DIALED["gemini", "text"])

    @pytest.mark.parametrize("vendor", ["anthropic", "gemini"])
    def test_an_image_url_cannot_reach_inside_the_network_nor_quote_the_prompt(
        self, wire: Wire, monkeypatch: pytest.MonkeyPatch, vendor: str
    ) -> None:
        inside = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("169.254.169.254", 80))]
        monkeypatch.setattr(socket, "getaddrinfo", lambda *_, **__: inside)
        image = {"type": "image_url", "image_url": {"url": "http://images.test/a.png"}}
        content = [{"type": "text", "text": "PRIVATE WORDS"}, image]
        body = {"messages": [{"role": "user", "content": content}]}
        completion = run(Router(config_for(**borrowed(vendor))).complete("text", body))
        assert wire.urls == []
        assert completion.tier == PLACEHOLDER
        assert "litellm: " in str(completion.attempts)
        assert "PRIVATE WORDS" not in str(completion.attempts)

    @pytest.mark.parametrize("rung", RUNGS, ids=rung_id)
    def test_litellms_own_proxy_switch_changes_nothing(
        self, wire: Wire, monkeypatch: pytest.MonkeyPatch, rung: tuple[str, str]
    ) -> None:
        monkeypatch.setenv("USE_LITELLM_PROXY", "True")
        vendor, modality = rung
        run(Router(config_for(**borrowed(vendor))).complete(modality, REQUESTS[modality]))
        assert wire.urls == list(DIALED[rung])

    def test_polling_a_runway_image_stops_when_the_request_does(self, wire: Wire) -> None:
        """The library is already imported here, as it is once the price source has read it."""
        wire.unfinished_polls = 200  # then it fails, so a missing bound cannot hang the suite
        router = Router(
            config_for(**borrowed("runway")),
            transport=litellm_dispatch.transport(http_transport, timeout=0.3),
        )
        assert run(router.complete("image", REQUESTS["image"])).tier == PLACEHOLDER
        time.sleep(0.3)
        settled = len(wire.requests)
        assert 2 < settled < 100
        time.sleep(0.3)
        assert len(wire.requests) == settled


#: The two LiteLLM releases backdoored on PyPI in March 2026. An optional dependency that sits
#: on a request hot path may not be installable at a version with a known implant, so the extra's
#: floor is what makes them unresolvable — see `docs/archive/litellm-dispatch-adapter.md`
#: §"Why this stays a Python-side borrow".
BACKDOORED: tuple[tuple[int, ...], ...] = ((1, 82, 7), (1, 82, 8))

#: Where the extra is declared. Read rather than imported: the constraint under test is packaging
#: metadata, and an installed distribution would tell us what a resolver already chose.
PYPROJECT = Path(__file__).resolve().parents[1] / "pyproject.toml"


def _release(version: str) -> tuple[int, ...]:
    """``"1.95"`` -> ``(1, 95)``. Enough of PEP 440 to order a floor against a bad release."""
    return tuple(int(part) for part in version.strip().split(".") if part.isdigit())


class TestTheFlooredExtraExcludesTheBackdooredReleases:
    """The supply-chain argument as a check rather than a comment.

    ``>=1.95`` already puts both compromised releases out of reach; what this pins down is that
    the floor stays *deliberate*. Lower it past 1.82.7 for any reason — a bisect, a downstream
    conflict, a copy-paste — and this fails rather than quietly making the implant installable.
    """

    def test_the_extra_is_still_declared(self) -> None:
        extras = tomllib.loads(PYPROJECT.read_text(encoding="utf-8"))["project"][
            "optional-dependencies"
        ]
        assert extras["litellm"] == ["litellm>=1.95"], (
            "the [litellm] extra changed shape — re-check the floor against BACKDOORED before "
            "loosening this assertion"
        )

    @pytest.mark.parametrize("bad", BACKDOORED, ids=lambda v: ".".join(str(p) for p in v))
    def test_no_backdoored_release_satisfies_the_constraint(self, bad: tuple[int, ...]) -> None:
        extras = tomllib.loads(PYPROJECT.read_text(encoding="utf-8"))["project"][
            "optional-dependencies"
        ]
        requirement = next(r for r in extras["litellm"] if r.startswith("litellm"))
        clauses = [clause.strip() for clause in requirement[len("litellm") :].split(",")]
        floors = [_release(c[2:]) for c in clauses if c.startswith(">=")]
        excluded = {_release(c[2:]) for c in clauses if c.startswith("!=")}
        assert any(floor > bad for floor in floors) or bad in excluded, (
            f"{requirement!r} would let the optional extra resolve to "
            f"{'.'.join(str(p) for p in bad)}, which was backdoored on PyPI in March 2026"
        )
