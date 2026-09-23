"""The streamed surface: SSE when asked, the whole body when not, the ladder either way.

The two halves of agora:86 US-1 are different kinds of claim, so they are tested differently.
That the **streamed** shape is right is asserted against the events themselves. That the
**non-streamed** shape did not move is asserted against a capture taken from the commit before
this module existed (``data/pre-streaming-chat-completions.json``) — "byte-identical to today's"
is not something a test can re-derive, so the bytes are recorded rather than recomputed.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_provider_router.app import app, get_router
from agora_provider_router.backends import Backend
from agora_provider_router.cost import BUDGET_HEADER
from agora_provider_router.ladder import PLACEHOLDER
from agora_provider_router.router import Router
from agora_provider_router.streaming import (
    DONE,
    SSE_MEDIA_TYPE,
    NotStreamable,
    StreamTransport,
)
from conftest import config_for, router_for

CAPTURE = Path(__file__).resolve().parent / "data" / "pre-streaming-chat-completions.json"

#: The one environment the capture was taken under: nothing configured, so the ladder falls
#: to the placeholder and the bytes are a pure function of the request.
CAPTURE_ENV = {"AGORA_ENV_FILE": "/nonexistent/agora-conformance/.env"}

MLX = "http://127.0.0.1:8080/v1"

REQUEST: dict[str, Any] = {
    "model": "placeholder-text",
    "messages": [{"role": "user", "content": "stream me"}],
    "max_tokens": 32,
}


@pytest.fixture(autouse=True)
def _clean_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def client_for(router: Router) -> TestClient:
    app.dependency_overrides[get_router] = lambda: router
    return TestClient(app)


def chunking_transport(
    chunks: list[dict[str, Any]], dialed: list[dict[str, Any]]
) -> StreamTransport:
    """A rung that streams: it records the payload it was dialed with, then yields ``chunks``."""

    async def transport(backend: Backend, payload: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        dialed.append(payload)
        for chunk in chunks:
            yield chunk

    return transport


def refusing_transport(reason: str = "no SSE here") -> StreamTransport:
    """A rung that answers whole bodies and will not stream — the fallback's whole point."""

    async def transport(backend: Backend, payload: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        raise NotStreamable(reason)
        yield {}  # pragma: no cover — unreachable, but this must be a generator

    return transport


def frames(body: bytes) -> list[str]:
    """The ``data:`` payloads of an SSE body, in order."""
    return [
        line[len("data:") :].strip()
        for line in body.decode("utf-8").splitlines()
        if line.startswith("data:")
    ]


def chunks_of(body: bytes) -> list[dict[str, Any]]:
    """Every JSON frame — the terminal ``[DONE]`` is not one."""
    return [json.loads(frame) for frame in frames(body) if frame != DONE]


# --- the surface that did not move ------------------------------------------------


def test_a_request_that_did_not_opt_in_is_byte_identical_to_the_pre_streaming_capture() -> None:
    """The non-streaming answer, compared against bytes recorded before this feature landed.

    Both spellings of "not streaming" are covered: no ``stream`` key at all, and an explicit
    ``"stream": false``. The second matters more than it looks — ``false`` stays on the body
    and is relayed, which is why the two cases have different placeholder digests.
    """
    capture = json.loads(CAPTURE.read_text())
    client = client_for(Router(config_for(**capture["_env"])))

    for case in capture["cases"]:
        response = client.post("/v1/chat/completions", json=case["request"])

        assert response.status_code == case["status"], case["name"]
        assert response.headers["content-type"] == case["content_type"], case["name"]
        assert response.content.decode("utf-8") == case["body"], case["name"]


# --- the streamed surface ---------------------------------------------------------


def test_stream_true_answers_sse_chunks_and_a_terminal_done() -> None:
    client = client_for(router_for())

    response = client.post("/v1/chat/completions", json={**REQUEST, "stream": True})

    assert response.status_code == 200
    assert response.headers["content-type"].startswith(SSE_MEDIA_TYPE)
    sent = frames(response.content)
    assert sent[-1] == DONE
    assert all(chunk["object"] == "chat.completion.chunk" for chunk in chunks_of(response.content))


def test_the_placeholder_floor_emits_its_deterministic_text_as_one_chunk() -> None:
    """The floor stays the floor: offline, free, one chunk, and the same text either way."""
    client = client_for(router_for())

    whole = client.post("/v1/chat/completions", json=REQUEST).json()
    streamed = client.post("/v1/chat/completions", json={**REQUEST, "stream": True})

    content = [
        chunk
        for chunk in chunks_of(streamed.content)
        if chunk["choices"] and chunk["choices"][0]["delta"].get("content")
    ]
    assert len(content) == 1
    # The opt-in is stripped before the ladder sees the request, so the placeholder's digest
    # — a pure function of the payload — is the one the whole-body call produced.
    assert (
        content[0]["choices"][0]["delta"]["content"] == (whole["choices"][0]["message"]["content"])
    )
    assert streamed.headers["x-agora-tier"] == PLACEHOLDER
    assert streamed.headers["x-agora-stream"] == "synthetic"


def test_the_routing_report_rides_the_last_chunk_before_done() -> None:
    """Where the report rides: a choice-less trailing chunk, plus the tier headers."""
    client = client_for(router_for())

    response = client.post("/v1/chat/completions", json={**REQUEST, "stream": True})

    trailer = chunks_of(response.content)[-1]
    assert trailer["object"] == "chat.completion.chunk"
    assert trailer["choices"] == []
    report = trailer["agora"]
    assert report["tier"] == PLACEHOLDER
    assert report["model"] == "placeholder-text"
    assert report["cost"]["actual_units"] == 0.0
    assert report["stream"] == {"requested": True, "mode": "synthetic", "chunks": 1}
    # The two that can be known before the first byte of body ride headers as they always have.
    assert response.headers["x-agora-tier"] == report["tier"]
    assert response.headers["x-agora-model"] == report["model"]


def test_a_local_rung_streams_natively_and_its_chunks_are_relayed() -> None:
    """mlx-serve and Ollama speak OpenAI SSE, so their chunks pass through as they arrive."""
    dialed: list[dict[str, Any]] = []
    upstream: list[dict[str, Any]] = [
        {"id": "c1", "model": "local", "choices": [{"index": 0, "delta": {"content": piece}}]}
        for piece in ("he", "llo")
    ]
    upstream.append(
        {
            "id": "c1",
            "model": "local",
            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5},
        }
    )
    router = Router(
        config_for(MLX_SERVE_BASE_URL=MLX, AGORA_TEXT_LADDER="mlx"),
        stream_transport=chunking_transport(upstream, dialed),
    )

    # No ``model`` on the request, so the one the rung is dialed with is the ladder's.
    asked: dict[str, Any] = {"messages": REQUEST["messages"], "max_tokens": 32, "stream": True}
    response = client_for(router).post("/v1/chat/completions", json=asked)

    assert response.headers["x-agora-tier"] == "mlx"
    assert response.headers["x-agora-stream"] == "native"
    # The rung was dialed with the opt-in put back, and with the ladder's resolved model.
    assert dialed[0]["stream"] is True
    assert dialed[0]["model"] == router.resolve("text").model
    body = chunks_of(response.content)
    assert [c["choices"][0]["delta"].get("content") for c in body[:2]] == ["he", "llo"]
    report = body[-1]["agora"]
    assert report["stream"] == {"requested": True, "mode": "native", "chunks": 3}
    # Settled against the usage the stream reported, not against the projection.
    assert report["cost"]["actual"]["quantity"] == 5.0
    assert report["cost"]["actual"]["estimate"] is False


def test_an_upstream_that_cannot_stream_is_re_emitted_as_one_chunk() -> None:
    """A rung that will not stream is not a failure — it answers whole-body, and says so."""
    whole: list[dict[str, Any]] = []

    async def transport(backend: Backend, payload: dict[str, Any]) -> dict[str, Any]:
        whole.append(payload)
        return {
            "id": "chatcmpl-whole",
            "object": "chat.completion",
            "model": "local",
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": "all at once"},
                    "finish_reason": "stop",
                }
            ],
            "usage": {"prompt_tokens": 1, "completion_tokens": 3, "total_tokens": 4},
        }

    router = Router(
        config_for(MLX_SERVE_BASE_URL=MLX, AGORA_TEXT_LADDER="mlx"),
        transport=transport,
        stream_transport=refusing_transport("mlx-serve answered application/json, not SSE"),
    )

    response = client_for(router).post("/v1/chat/completions", json={**REQUEST, "stream": True})

    assert response.headers["x-agora-tier"] == "mlx"
    assert response.headers["x-agora-stream"] == "fallback"
    # Dialed WITHOUT the opt-in: a fallback call that carried it would come back a stream.
    assert "stream" not in whole[0]
    body = chunks_of(response.content)
    assert len(body) == 2  # the re-emitted body, then the report
    assert body[0]["choices"][0]["delta"]["content"] == "all at once"
    assert body[0]["choices"][0]["finish_reason"] == "stop"
    report = body[-1]["agora"]
    assert report["stream"]["mode"] == "fallback"
    assert "not SSE" in report["stream"]["reason"]
    # The rung answered, so it counts as a successful attempt, not a fallthrough.
    assert [(a["tier"], a["ok"]) for a in report["attempts"]][-1] == ("mlx", True)
    assert report["cost"]["actual"]["quantity"] == 4.0


def test_a_rung_that_answers_neither_way_falls_through_to_the_next() -> None:
    """Neither a stream nor a body is a rung that did not answer — and the ladder continues."""

    async def transport(backend: Backend, payload: dict[str, Any]) -> dict[str, Any]:
        raise ConnectionError("nothing is listening")

    router = Router(
        config_for(MLX_SERVE_BASE_URL=MLX, AGORA_TEXT_LADDER="mlx"),
        transport=transport,
        stream_transport=refusing_transport("mlx-serve refused the stream"),
    )

    response = client_for(router).post("/v1/chat/completions", json={**REQUEST, "stream": True})

    assert response.headers["x-agora-tier"] == PLACEHOLDER
    report = chunks_of(response.content)[-1]["agora"]
    mlx = [a for a in report["attempts"] if a["tier"] == "mlx"][0]
    assert mlx["ok"] is False
    # Both halves of the refusal are named: why it would not stream, and why it would not answer.
    assert "refused the stream" in mlx["reason"]
    assert "nothing is listening" in mlx["reason"]


def test_the_spend_ceiling_still_downshifts_a_streamed_request() -> None:
    """The ladder's constraint does not become optional because the delivery shape changed."""
    dialed: list[dict[str, Any]] = []
    router = Router(
        config_for(AGORA_PROVIDER_OPENAI_API_KEY="sk-not-a-real-key"),
        stream_transport=chunking_transport([{"choices": []}], dialed),
    )

    response = client_for(router).post(
        "/v1/chat/completions",
        json={**REQUEST, "stream": True},
        headers={BUDGET_HEADER: "0"},
    )

    assert response.headers["x-agora-tier"] == PLACEHOLDER
    assert dialed == []  # the paid rung was refused on price, never contacted
    report = chunks_of(response.content)[-1]["agora"]
    paid = [a for a in report["attempts"] if a["tier"] == "paid"][0]
    assert paid["dialed"] is False


def test_only_the_text_route_streams() -> None:
    """The opt-in is a text-ladder capability; the media routes answer whole bodies as before."""
    client = client_for(router_for())

    response = client.post("/v1/images/generations", json={"prompt": "a fig", "stream": True})

    assert response.headers["content-type"] == "application/json"
    assert response.json()["agora"]["tier"] == PLACEHOLDER
