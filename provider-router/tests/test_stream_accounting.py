"""The two things a stream changes about accounting: cancellation, and the running ceiling.

A whole-body call is atomic — it either happened and is charged, or it did not. A stream is
neither: the caller can leave halfway, and the upstream can keep generating long after the
request's own size said it would stop. So this file asserts the two claims that only a stream
can break.

**Cancellation is asserted at the upstream**, not at the router. "The client disconnected and
the router stopped reading" is not the claim — a rung that is still generating is still
billing, whoever is reading. So the fake upstream here records its *own* teardown, in its own
``finally``, and the assertion is that the teardown ran. A test that only checked the router
had stopped reading would pass against a leak.

The disconnect itself is driven over ASGI rather than through ``TestClient``, which buffers a
response whole and so cannot hang up in the middle of one. The scope below is the one a real
server sends (uvicorn's ``spec_version`` is ``2.3``), and the ``receive`` channel answers
``http.disconnect`` exactly the way a server does when the socket closes.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncGenerator, AsyncIterator, Iterator, MutableMapping
from typing import Any

import pytest

from agora_provider_router.app import app, get_router
from agora_provider_router.backends import MLX_PROVIDER, Backend
from agora_provider_router.budget import BUDGET_ID_HEADER
from agora_provider_router.cost import BUDGET_HEADER, measure, price_env_var
from agora_provider_router.ladder import PLACEHOLDER
from agora_provider_router.router import Router
from agora_provider_router.streaming import BUDGET_EXHAUSTED, CLIENT_GONE, DONE
from conftest import config_for, run

MLX = "http://127.0.0.1:8080/v1"
#: One budget unit per token, so a delivered character is 1/3.5 of a unit and the arithmetic
#: in each test is the cost model's own, not a second copy of it.
PRICED = {price_env_var("text", MLX_PROVIDER): "1.0"}
#: A configuration whose first rung is mlx-serve and whose floor is the placeholder.
LADDER = {"MLX_SERVE_BASE_URL": MLX, "AGORA_TEXT_LADDER": "mlx"}

PROMPT = [{"role": "user", "content": "hi"}]


@pytest.fixture(autouse=True)
def _clean_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def chunk(text: str) -> dict[str, Any]:
    return {"id": "c1", "model": "local", "choices": [{"index": 0, "delta": {"content": text}}]}


class Upstream:
    """A rung that streams ``pieces``, optionally pausing forever partway, and records its end.

    ``hold_after`` is what makes a cancellation test deterministic. Nothing here awaits
    between chunks, so a generator that simply ran out would have put every chunk on the wire
    before the event loop could deliver a disconnect; one that *pauses* mid-answer is a rung
    still generating, which is the state a hanging-up client has to be able to stop. The
    pieces past the pause are the proof: they never reach the wire.

    ``cancelled`` is set in this generator's own ``finally``, which runs when — and only when —
    something actually closed it. A router that merely stopped reading would leave it false.
    """

    def __init__(self, pieces: list[str], hold_after: int | None = None) -> None:
        self.pieces = pieces
        self.hold_after = hold_after
        self.dialed: list[dict[str, Any]] = []
        self.emitted: list[str] = []
        self.cancelled = False
        #: :attr:`cancelled` as it stood the moment the server finished with the response.
        #: Sampled there rather than read at the end of the test because ``asyncio.run``
        #: finalises every abandoned async generator on its way out — so a leak that the
        #: server never closed still looks closed once the loop is gone.
        self.closed_when_served = False
        self.holding = False
        self.exhausted = False

    async def transport(
        self, backend: Backend, payload: dict[str, Any]
    ) -> AsyncIterator[dict[str, Any]]:
        self.dialed.append(payload)
        try:
            for index, piece in enumerate(self.pieces):
                if index == self.hold_after:
                    self.holding = True
                    await asyncio.Event().wait()  # never set: the rung is mid-answer
                self.emitted.append(piece)
                yield chunk(piece)
            self.exhausted = True
        finally:
            self.cancelled = True


def scope_for(path: str, headers: dict[str, str]) -> dict[str, Any]:
    """The ASGI scope a real server sends for one POST. ``spec_version`` is uvicorn's."""
    raw = [(b"host", b"testserver"), (b"content-type", b"application/json")]
    raw += [(name.lower().encode(), value.encode()) for name, value in headers.items()]
    return {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "root_path": "",
        "headers": raw,
        "client": ("127.0.0.1", 51234),
        "server": ("testserver", 80),
        "state": {},
    }


async def hang_up_after(
    upstream: Upstream,
    payload: dict[str, Any],
    frames: int,
    headers: dict[str, str] | None = None,
    linger: bool = False,
) -> list[bytes]:
    """Drive the app over ASGI and close the connection after ``frames`` body chunks.

    Returns the body chunks that reached the client before it left — which is the point: a
    disconnect is not "the response was shorter", it is "the reader is gone and the rest was
    never sent".

    ``linger`` chooses **where the router is standing** when the disconnect lands, and the two
    places are not the same bug. Without it the send returns at once, so the cancellation
    arrives while the router is awaiting the upstream's next chunk — and lands inside the body
    generator, whose ``finally`` closes the rung. With it the send yields to the loop first, so
    the cancellation arrives while the router is *writing*: the body generator is left suspended
    at a ``yield`` and simply abandoned, its ``finally`` deferred to whenever the loop next
    finalises it. That second case is the one the response's background task exists for, and a
    slow reader is the commonest way to reach it.
    """
    gone = asyncio.Event()
    read: list[bytes] = []
    asked = False

    async def receive() -> dict[str, Any]:
        nonlocal asked
        if not asked:
            asked = True
            body = json.dumps(payload).encode()
            return {"type": "http.request", "body": body, "more_body": False}
        await gone.wait()
        return {"type": "http.disconnect"}

    async def send(message: MutableMapping[str, Any]) -> None:
        if message["type"] == "http.response.body" and message.get("body"):
            read.append(message["body"])
            if len(read) >= frames and not gone.is_set():
                gone.set()
                if linger:
                    await asyncio.sleep(0)

    await asyncio.wait_for(app(scope_for("/v1/chat/completions", headers or {}), receive, send), 5)
    upstream.closed_when_served = upstream.cancelled
    return read


def router_with(upstream: Upstream, **env: str) -> Router:
    router = Router(config_for(**LADDER, **PRICED, **env), stream_transport=upstream.transport)
    app.dependency_overrides[get_router] = lambda: router
    return router


# --- (a) a client that hangs up -----------------------------------------------------


def test_a_client_that_hangs_up_mid_stream_cancels_the_upstream_call() -> None:
    """The claim is about the *upstream*: a rung still generating is a rung still billing."""
    upstream = Upstream(["he", "llo", " there"], hold_after=2)
    router_with(upstream)

    read = run(
        hang_up_after(upstream, {"messages": PROMPT, "max_tokens": 64, "stream": True}, frames=2)
    )

    assert len(read) == 2  # the reader left after two frames; the rest never went out
    assert upstream.holding is True  # it had more to give — this is a live call, cut off
    assert upstream.emitted == ["he", "llo"]
    # Asserted in the upstream's own `finally`: it was closed, not merely stopped being read.
    assert upstream.closed_when_served is True


def test_a_reader_that_leaves_while_the_router_is_writing_still_closes_the_upstream() -> None:
    """The other disconnect: the body generator is abandoned at a ``yield``, never resumed.

    Nothing inside the router runs again on this path — its ``finally`` is owed to the event
    loop's async-generator finaliser, which is a promise about *eventually*, not about the
    upstream having stopped generating. The response's background task is what makes it now.
    """
    upstream = Upstream(["he", "llo", " there"], hold_after=2)
    router_with(upstream)

    read = run(
        hang_up_after(
            upstream, {"messages": PROMPT, "max_tokens": 64, "stream": True}, 2, linger=True
        )
    )

    assert len(read) == 2
    assert upstream.closed_when_served is True


def test_a_cancelled_stream_charges_the_ledger_for_what_was_delivered() -> None:
    """Not for what the request asked for: the caller received two chunks and paid for two."""
    upstream = Upstream(["hello", "world", "again"], hold_after=2)
    router = router_with(upstream)

    run(
        hang_up_after(
            upstream,
            {"messages": PROMPT, "max_tokens": 64, "stream": True},
            frames=2,
            headers={BUDGET_HEADER: "1000", BUDGET_ID_HEADER: "b-cancel"},
        )
    )

    spent = router.ledger.outcome("b-cancel").spent_units
    # Two chunks of five characters each, over the prompt the request carried.
    assert spent == pytest.approx((_prompt_units() + 10) / 3.5)
    # And emphatically not the 64 tokens the request declared, which is what a whole-body
    # settlement with no reported usage would have fallen back to.
    assert spent < measure("text", {"messages": PROMPT, "max_tokens": 64})


def test_a_cancelled_stream_names_the_disconnect_in_its_own_report() -> None:
    """Nobody is left to read it, but the ledger's side of the story must still say why."""
    upstream = Upstream(["hello", "world"], hold_after=1)
    router = router_with(upstream)
    session = run(router.open_stream("text", {"messages": PROMPT, "stream": True}))
    events: AsyncGenerator[bytes, None] = session.events()

    async def take_one_and_leave() -> None:
        await anext(events)
        await events.aclose()

    run(take_one_and_leave())

    assert upstream.cancelled is True
    assert session.stop == CLIENT_GONE
    assert session.completion is not None
    assert session.completion.routing()["stream"] == {
        "requested": True,
        "mode": "native",
        "chunks": 1,
        "stop": CLIENT_GONE,
    }


def test_closing_a_session_twice_settles_the_ledger_once() -> None:
    """Two callers race for the close — the generator's ``finally`` and the response's task."""
    upstream = Upstream(["hello"])
    router = router_with(upstream)
    session = run(router.open_stream("text", {"messages": PROMPT, "budget_id": "b-twice"}))

    run(_drain(session.events()))
    spent = router.ledger.outcome("b-twice").spent_units
    run(session.aclose())

    assert router.ledger.outcome("b-twice").spent_units == spent


# --- (b) the ceiling, mid-stream ----------------------------------------------------


def test_a_stream_that_crosses_its_ceiling_ends_with_a_named_event() -> None:
    """Not truncated: the last content event says why the text stopped, and ``[DONE]`` follows."""
    upstream = Upstream(["aaaaa", "bbbbb", "ccccc", "ddddd"])
    router_with(upstream)
    # Admitted at exactly its projection, so the rung is dialed and the crossing happens on
    # the wire: 4 declared tokens buy 14 delivered characters, which the third chunk exceeds.
    ceiling = measure("text", {"messages": PROMPT, "max_tokens": 4})

    read = run(
        hang_up_after(
            upstream,
            {"messages": PROMPT, "max_tokens": 4, "stream": True},
            frames=99,
            headers={BUDGET_HEADER: repr(ceiling)},
        )
    )

    body = b"".join(read).decode()
    assert "ccccc" not in body  # the chunk that would have crossed was never delivered
    assert f"event: {BUDGET_EXHAUSTED}" in body
    stop = [c for c in _chunks(body) if c.get("agora", {}).get("stop")][0]
    assert stop["choices"][0]["finish_reason"] == BUDGET_EXHAUSTED
    assert "exceeds the" in stop["agora"]["detail"]
    # The stream ends properly — the report still rides, and so does the terminal frame.
    report = _chunks(body)[-1]["agora"]
    assert report["stream"]["stop"] == BUDGET_EXHAUSTED
    assert report["stream"]["chunks"] == 2
    assert body.rstrip().endswith(DONE)


def test_a_stream_within_its_ceiling_is_not_stopped() -> None:
    """The control: the same ladder, the same ceiling, a stream that fits runs to its end."""
    upstream = Upstream(["aaaaa", "bbbbb"])
    router_with(upstream)
    ceiling = measure("text", {"messages": PROMPT, "max_tokens": 64})

    read = run(
        hang_up_after(
            upstream,
            {"messages": PROMPT, "max_tokens": 64, "stream": True},
            frames=99,
            headers={BUDGET_HEADER: repr(ceiling)},
        )
    )

    body = b"".join(read).decode()
    assert BUDGET_EXHAUSTED not in body
    assert _chunks(body)[-1]["agora"]["stream"] == {
        "requested": True,
        "mode": "native",
        "chunks": 2,
    }


def test_the_tightest_ceiling_ever_declared_still_binds_a_streamed_request() -> None:
    """A stream does not get a fresh grant: the budget's own history is the constraint."""
    upstream = Upstream(["hello"])
    router = router_with(upstream, AGORA_PROVIDER_OPENAI_API_KEY="sk-not-a-real-key")

    # The budget is declared at zero by a whole-body call...
    run(router.complete("text", {"messages": PROMPT}, budget_units=0, budget_id="b-tight"))
    # ...and a streamed one asking for a thousand is still bound by it.
    session = run(
        router.open_stream(
            "text", {"messages": PROMPT, "stream": True}, budget_units=1000, budget_id="b-tight"
        )
    )

    assert session.backend.tier == PLACEHOLDER
    assert upstream.dialed == []


# --- helpers ------------------------------------------------------------------------


def _prompt_units() -> float:
    """The prompt's own character count, as the cost model reads it off the request."""
    return measure("text", {"messages": PROMPT, "max_tokens": 0}) * 3.5


async def _drain(events: AsyncIterator[bytes]) -> None:
    async for _frame in events:
        pass


def _chunks(body: str) -> list[dict[str, Any]]:
    return [
        json.loads(line[len("data:") :].strip())
        for line in body.splitlines()
        if line.startswith("data:") and line[len("data:") :].strip() != DONE
    ]
