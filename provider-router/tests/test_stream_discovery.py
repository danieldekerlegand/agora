"""How a caller finds out that this router streams — the card and the doctor (agora:86 US-3).

A capability nobody can discover is a capability nobody uses, and the alternative to
discovering it here is a caller trying ``"stream": true`` against a deployment to see what
comes back. So the declaration is split the way the two questions are:

* the **card** says the capability may stream, and how — the flag, the media type, the event
  envelope, the terminator and where the routing report rides. That is true of this router
  wherever it runs, so it is static.
* **``/doctor``** says what *this host's* ladder would do with the ask, per ready tier —
  relay chunks (``native``), re-emit a whole body (``fallback``), or hand back the floor's
  stand-in text (``synthetic``). That is a function of the configuration, so it is resolved.

The last test here is the one that keeps the pair honest: the mode ``/doctor`` predicts for a
rung is the mode a stream down that rung actually reports.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_provider_router.app import app, get_router
from agora_provider_router.backends import Backend
from agora_provider_router.ladder import MODALITIES, PLACEHOLDER
from agora_provider_router.litellm_dispatch import ENABLE_ENV
from agora_provider_router.manifest import KCB_MANIFEST_EXTENSION_URI, capability_manifest
from agora_provider_router.router import Router
from agora_provider_router.streaming import (
    CHUNK_OBJECT,
    DONE,
    SSE_MEDIA_TYPE,
    STREAM_KEY,
    UNSTREAMED_MODALITY,
)
from conftest import router_for

MLX = "http://127.0.0.1:8080/v1"

REQUEST: dict[str, Any] = {
    "model": "placeholder-text",
    "messages": [{"role": "user", "content": "stream me"}],
    "max_tokens": 32,
    STREAM_KEY: True,
}


@pytest.fixture(autouse=True)
def _clean_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def body_of(router: Router) -> dict[str, Any]:
    """The KCB manifest body — the one extension's ``params`` on the AgentCard."""
    card = capability_manifest(router)
    (extension,) = card["capabilities"]["extensions"]
    assert extension["uri"] == KCB_MANIFEST_EXTENSION_URI
    params: dict[str, Any] = extension["params"]
    return params


def capability(router: Router, name: str) -> dict[str, Any]:
    entries: list[dict[str, Any]] = body_of(router)["capabilities"]
    (entry,) = [c for c in entries if c["name"] == name]
    return entry


def doctor_of(router: Router) -> dict[str, Any]:
    app.dependency_overrides[get_router] = lambda: router
    with TestClient(app) as client:
        report: dict[str, Any] = client.get("/doctor").json()
    return report


# --- the card ---------------------------------------------------------------


def test_the_card_declares_that_chat_completions_may_stream() -> None:
    declared = capability(router_for(), "generate.text")["streaming"]
    assert declared == {
        "supported": True,
        "request_key": STREAM_KEY,
        "media_type": SSE_MEDIA_TYPE,
        "event_object": CHUNK_OBJECT,
        "terminator": DONE,
        "report": "trailing-chunk",
    }


def test_no_artifact_capability_claims_to_stream() -> None:
    # The rule the manifest keeps everywhere else: nothing is advertised that is not served.
    # An image route answers a whole object, so it carries no streaming block at all rather
    # than one saying false — an absent claim is not a claim.
    router = router_for()
    for modality in MODALITIES:
        if modality == "text":
            continue
        assert "streaming" not in capability(router, f"generate.{modality}")


def test_the_card_does_not_claim_the_a2a_streaming_capability() -> None:
    # A2A's own `capabilities.streaming` means `message/stream`, which this router refuses
    # (-32601). Setting it because the OpenAI route now streams would be advertising an
    # absent surface in the one field a peer reads without unpacking the KCB extension.
    card = capability_manifest(router_for())
    assert "streaming" not in card["capabilities"]


def test_the_declaration_is_the_same_wherever_the_router_runs() -> None:
    # The card's half is a statement about the surface, not about the host: a keyed router
    # and a keyless one declare the same thing, and only `/doctor` differs.
    keyless = capability(router_for(), "generate.text")["streaming"]
    keyed = capability(
        router_for(AGORA_PROVIDER_OPENAI_API_KEY="sk-not-real", MLX_SERVE_BASE_URL=MLX),
        "generate.text",
    )["streaming"]
    assert keyless == keyed


# --- the doctor -------------------------------------------------------------


def test_doctor_reports_how_each_ready_tier_would_stream() -> None:
    report = doctor_of(
        router_for(AGORA_PROVIDER_OPENAI_API_KEY="sk-not-real", MLX_SERVE_BASE_URL=MLX)
    )
    assert report["modalities"]["text"]["streaming"] == {
        "supported": True,
        # OpenAI's wire is the one the router speaks, so its chunks are relayed; mlx-serve
        # serves OpenAI SSE at the same path; the floor is offline and deterministic.
        "tiers": {"paid": "native", "mlx": "native", PLACEHOLDER: "synthetic"},
    }


def test_a_native_wire_vendor_is_reported_as_the_whole_body_fallback() -> None:
    # Anthropic is dialable only through a borrowed adapter, whose streaming surface is not
    # this router's to assume — so the ask is honoured by re-emitting a whole body, and
    # `/doctor` says so before anybody dials it. The adapter is what makes the rung resolve
    # at all, so the switch is part of the configuration being described.
    report = doctor_of(
        router_for(**{"AGORA_PROVIDER_ANTHROPIC_API_KEY": "sk-ant-not-real", ENABLE_ENV: "1"})
    )
    assert report["modalities"]["text"]["streaming"]["tiers"]["paid"] == "fallback"


def test_an_unconfigured_tier_is_not_named() -> None:
    # A rung with no backend is not there; "would it stream" has no answer about it, and a
    # report that invented one would be describing a deployment nobody is running.
    tiers = doctor_of(router_for())["modalities"]["text"]["streaming"]["tiers"]
    assert tiers == {PLACEHOLDER: "synthetic"}


def test_doctor_says_the_artifact_routes_do_not_stream() -> None:
    report = doctor_of(router_for())
    for modality in MODALITIES:
        if modality == "text":
            continue
        assert report["modalities"][modality]["streaming"] == {
            "supported": False,
            "reason": UNSTREAMED_MODALITY,
        }


# --- the pair, held together ------------------------------------------------


def streamed_report(router: Router) -> dict[str, Any]:
    """Dial the streamed route on ``router`` and read the routing report off the trailer.

    Built as its own function rather than inline in the loop below: FastAPI reads a
    dependency override's *own* signature for dependencies, so an override carrying the
    router as a defaulted parameter becomes a query field it then tries to deepcopy.
    """
    app.dependency_overrides[get_router] = lambda: router
    with TestClient(app) as client:
        body = client.post("/v1/chat/completions", json=REQUEST).content
    trailer = body.decode().split(f"data: {DONE}")[0].rsplit("data: ", 1)[1]
    report: dict[str, Any] = json.loads(trailer)["agora"]
    return report


def test_the_mode_doctor_predicts_is_the_mode_the_stream_reports() -> None:
    """A prediction nothing checks is a comment. This dials both rungs and compares."""

    async def stream(backend: Backend, payload: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        yield {"choices": [{"delta": {"content": "hi"}, "index": 0}]}
        yield {"choices": [{"delta": {}, "finish_reason": "stop", "index": 0}]}

    for env, tier in ((dict(MLX_SERVE_BASE_URL=MLX), "mlx"), ({}, PLACEHOLDER)):
        router = Router(router_for(**env).config, stream_transport=stream)
        predicted = doctor_of(router)["modalities"]["text"]["streaming"]["tiers"][tier]
        report = streamed_report(router)

        assert report["tier"] == tier
        assert report["stream"]["mode"] == predicted
