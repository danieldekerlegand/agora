"""SSE for the text ladder: the same completion, delivered a chunk at a time.

Every consumer of this router used to fake a stream, because the router had none: it
answered whole JSON bodies on all five generation routes and the MCP ``GET`` stream is
refused ``405`` by design. A chat surface is tokens arriving, so downstream seams
implemented a streaming interface that yielded exactly one chunk. The alternative to
streaming *here* is a second model client downstream holding vendor keys — which is the
expensive mistake ADR-0001 exists to prevent. The stream belongs at the router, once.

**What the opt-in is.** OpenAI's own: ``"stream": true`` on the request body. Only a literal
``true`` opts in — ``false`` and absent are the same request they have always been, relayed
byte for byte as before (``tests/test_streaming.py`` pins that against a capture taken before
this module existed). The flag itself is stripped from the body the ladder carries and
re-added per rung by :func:`http_stream_transport`, so a rung dialed *without* a stream (the
whole-body fallback below) is never sent an opt-in it would honour.

**What rides on the stream.** OpenAI ``chat.completion.chunk`` events, one ``data:`` frame
each, terminated by ``data: [DONE]``. Immediately before ``[DONE]`` the router emits one more
chunk — a well-formed one with an empty ``choices`` array (the shape OpenAI itself uses for a
usage-only trailer) carrying the ``agora`` routing report as an extension key, exactly as the
whole-body shape carries it. That is where the tier, the model and the cost are delivered: a
streamed call is as auditable as a whole-body one, because the ladder's report is not optional
when streaming is on. See ``docs/reference/router-streaming.md``.

**Three ways a stream is produced**, all of them reported in that block:

* ``native`` — the rung spoke SSE and its chunks are relayed.
* ``fallback`` — the rung could not stream (no SSE content type, a native-wire vendor dialed
  through a borrowed adapter, an outright refusal of the flag), so the router took the
  *whole-body* call on that same rung and re-emitted it as a single chunk. Not a failure and
  not a fallthrough: the rung still answered, and the report names why it could not stream.
* ``synthetic`` — the placeholder floor, which is offline and deterministic, emitting its
  stand-in text as one chunk. The floor stays the floor.

**How a stream ends early**, since the two ways it can are the two things streaming changes
about accounting. A client that hangs up has its upstream *closed* rather than left running —
a rung still generating is a rung still billing — and the ledger is settled for what had
actually been delivered at that moment (:class:`Delivered`,
:func:`~agora_provider_router.cost.meter`). A stream that would cross its ceiling mid-answer
is ended with a **named** event (:func:`stop_chunk`) rather than simply ceasing to produce
text, because silence is indistinguishable from a finished answer. Both name themselves in the
report's ``stream.stop``; neither skips the report or ``[DONE]``.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

import httpx

from .backends import PAID_VENDORS, Backend, dispatch_headers, dispatch_url
from .ladder import PLACEHOLDER

#: The request key that opts a call into SSE. OpenAI's spelling, deliberately: a stock client
#: already sets it, and a caller should not have to learn an agora-specific one.
STREAM_KEY = "stream"

#: The modalities an opt-in can be honoured on. Only chat completions stream: the other four
#: routes answer a whole artifact — an image, a wav — and half of one is not a delivery.
STREAMING_MODALITIES: tuple[str, ...] = ("text",)

#: What ``/doctor`` says about the four that do not, rather than leaving a reader to infer it
#: from an absent key.
UNSTREAMED_MODALITY = "only chat completions stream"

#: The envelope every streamed event wears — including the routing-report trailer, which is a
#: chunk with no choices rather than an object an OpenAI SDK would fail to construct.
CHUNK_OBJECT = "chat.completion.chunk"

#: The terminal frame's payload. Not JSON: the SSE contract spells the end of an OpenAI stream
#: as this literal, and a client that stops at it must find it here.
DONE = "[DONE]"

#: The media type an opted-in response is served as, and the one an upstream must answer with
#: before the router will believe it is streaming.
SSE_MEDIA_TYPE = "text/event-stream"

_DATA_PREFIX = "data:"

#: The name a stream that ran out of budget ends under — on the SSE ``event:`` field and as the
#: terminal chunk's ``finish_reason``. The same word the KCB bus closes an over-ceiling
#: subscription with (``apr_subscriber.erl``), because it is the same event: a grant bounds the
#: whole stream, and crossing it ends the stream rather than quietly stopping the text.
BUDGET_EXHAUSTED = "budget_exhausted"

#: The name a stream ends under when the reader went away. Never reaches a client — there is
#: nobody left to send it to — but it is what the routing report and the log line say, so an
#: operator reading the ledger can tell a stream that was abandoned from one that finished.
CLIENT_GONE = "client_disconnected"

#: Seconds one *read* on an open stream gets. Unlike the whole-body transport's timeout this
#: does not bound the request: a long generation is many short reads, and a stream that stops
#: producing for this long is a stalled rung rather than a slow one.
DEFAULT_STREAM_TIMEOUT = 30.0

#: How a stream was produced — see the module docstring.
StreamMode = Literal["native", "fallback", "synthetic"]

#: An injected streaming transport: dial ``backend`` and yield decoded OpenAI chunk objects.
#: Raising *before the first chunk* is how it reports "this rung will not stream" — the router
#: then takes the whole-body call on the same rung. Once a chunk is out the response has begun
#: and there is nothing to fall back to, which is why the router pulls the first one itself.
StreamTransport = Callable[[Backend, dict[str, Any]], AsyncIterator[dict[str, Any]]]


class NotStreamable(RuntimeError):
    """A rung that cannot be dialed for a stream, said so before anything was sent.

    Raised rather than dialed-and-hoped: to the router this is "the whole body, then", which
    is an answer, not a failure (:data:`StreamTransport`).
    """


@dataclass(frozen=True)
class StreamOutcome:
    """The streaming half of the routing report: how the chunks were produced, and how many.

    Present only on a streamed completion, so a whole-body response's report is byte-identical
    to the one it carried before this module existed.
    """

    mode: StreamMode
    reason: str | None = None
    chunks: int = 0
    #: Why the stream ended early, when it did — :data:`BUDGET_EXHAUSTED`, or the client
    #: hanging up. ``None`` for a stream that ran to its own end, which is every stream that
    #: was not cut short, so their reports are unchanged.
    stop: str | None = None

    def describe(self) -> dict[str, object]:
        entry: dict[str, object] = {"requested": True, "mode": self.mode, "chunks": self.chunks}
        if self.reason:
            entry["reason"] = self.reason
        if self.stop:
            entry["stop"] = self.stop
        return entry


def wants_stream(payload: Mapping[str, Any]) -> bool:
    """Whether the caller opted into SSE.

    Only a literal ``true``. ``"stream": false`` is a key an OpenAI client sets explicitly and
    an upstream understands, so it stays on the body and is relayed exactly as before — which
    is also what makes the non-streaming surface provably unchanged.
    """
    return payload.get(STREAM_KEY) is True


def without_stream(payload: Mapping[str, Any]) -> dict[str, Any]:
    """A copy of ``payload`` with the opt-in removed.

    The ladder carries the request without it and each rung is dialed with the flag the *way
    that rung is being used*: ``true`` for a native stream, absent for the whole-body fallback.
    A fallback call that still carried ``"stream": true`` would come back as a stream nobody is
    reading.
    """
    body = dict(payload)
    body.pop(STREAM_KEY, None)
    return body


def streamable(backend: Backend) -> bool:
    """Whether this rung's wire is one :func:`http_stream_transport` can speak.

    The native-wire vendors are dialable only through a borrowed adapter, and an adapter's
    streaming surface is not this router's to assume — so they are refused *here*, before a
    socket is opened, and answer through the whole-body fallback instead. A local rung or the
    placeholder is in no vendor table and is streamable by default; mlx-serve and Ollama both
    serve OpenAI SSE at ``/v1/chat/completions``.
    """
    vendor = PAID_VENDORS.get(backend.provider)
    return vendor is None or vendor.wire == "openai"


def tier_mode(backend: Backend) -> StreamMode:
    """How a stream on this rung *would* be produced, answered before one is opened.

    The same three names :class:`StreamOutcome` reports after the fact, decided by the same two
    questions: the placeholder floor is offline and deterministic (``synthetic``), a rung whose
    wire is OpenAI's has its chunks relayed (``native``), and a native-wire vendor — dialable
    only through a borrowed adapter, which :func:`streamable` refuses before a socket opens —
    answers through the whole-body fallback. This is what ``/doctor`` reports per tier, so an
    operator can see which rung on *this* host streams without dialing one.
    """
    if backend.tier == PLACEHOLDER:
        return "synthetic"
    return "native" if streamable(backend) else "fallback"


def availability(modality: str, backends: Sequence[Backend]) -> dict[str, object]:
    """The ``/doctor`` streaming report for one modality: per ready tier, how it would stream.

    Only the tiers that actually resolved are named — a rung with no backend is unconfigured,
    and "would it stream" is not a question a router can answer about a rung that is not there.
    """
    if modality not in STREAMING_MODALITIES:
        return {"supported": False, "reason": UNSTREAMED_MODALITY}
    return {"supported": True, "tiers": {b.tier: tier_mode(b) for b in backends}}


def declaration() -> dict[str, object]:
    """What the capability manifest declares about the streamed surface (KCB §2).

    A capability nobody can discover is a capability nobody uses, and the alternative to
    discovering it here is a caller trying ``"stream": true`` to find out. Every key is a fact
    a client needs *before* it dials: the flag, the media type it will be answered in, the
    envelope each event wears, the literal the stream ends on, and where the routing report
    rides — which is the one thing an OpenAI-shaped stream would not otherwise tell it.

    Declared on ``generate.text`` alone, because that is the one capability that streams
    (:data:`STREAMING_MODALITIES`), and manifest.py's rule is that nothing is advertised that
    is not served.
    """
    return {
        "supported": True,
        "request_key": STREAM_KEY,
        "media_type": SSE_MEDIA_TYPE,
        "event_object": CHUNK_OBJECT,
        "terminator": DONE,
        "report": "trailing-chunk",
    }


def frame(data: str) -> bytes:
    """One SSE frame. The blank line is the terminator, not decoration."""
    return f"{_DATA_PREFIX} {data}\n\n".encode()


def event(chunk: Mapping[str, Any]) -> bytes:
    """One JSON chunk as an SSE frame — the same separators a JSON response body uses."""
    return frame(json.dumps(chunk, separators=(",", ":")))


def done() -> bytes:
    """The terminal frame."""
    return frame(DONE)


def named_event(name: str, chunk: Mapping[str, Any]) -> bytes:
    """One JSON chunk as an SSE frame carrying an ``event:`` name.

    Used only for the events that are not ordinary content — today, the stop
    (:func:`stop_chunk`). The name is SSE's own field, so a client that dispatches on event
    names hears it, and a stock OpenAI client, which reads ``data:`` and ignores every other
    field, still reads the chunk underneath. Neither is left guessing why the text stopped.
    """
    return f"event: {name}\n".encode() + event(chunk)


def delta_text(chunk: Mapping[str, Any]) -> str:
    """The assistant text this chunk delivers — what a running meter counts."""
    choices = chunk.get("choices")
    if not isinstance(choices, list):
        return ""
    pieces: list[str] = []
    for entry in choices:
        if not isinstance(entry, Mapping):
            continue
        delta = entry.get("delta")
        if isinstance(delta, Mapping) and isinstance(delta.get("content"), str):
            pieces.append(delta["content"])
    return "".join(pieces)


def chunk_usage(chunk: Mapping[str, Any]) -> dict[str, Any] | None:
    """The provider's own token count, where this chunk carried one.

    Most providers send it once, on the last chunk; some never do. A cost metered from it is
    measured rather than estimated, which is the same rule the whole-body settlement follows.
    """
    usage = chunk.get("usage")
    return dict(usage) if isinstance(usage, Mapping) else None


def finish_reason(chunk: Mapping[str, Any]) -> str | None:
    """The finish reason this chunk declared, if any."""
    choices = chunk.get("choices")
    if not isinstance(choices, list):
        return None
    for entry in choices:
        if isinstance(entry, Mapping) and isinstance(entry.get("finish_reason"), str):
            reason: str = entry["finish_reason"]
            return reason
    return None


@dataclass
class Delivered:
    """What a stream has actually put on the wire — the thing the ledger is charged for.

    Accumulated as each chunk goes out rather than reassembled once at the end, because a
    stream that is abandoned mid-flight never reaches an end: a client that hangs up leaves
    this holding exactly what it received, and that is what is settled. It is also what the
    running ceiling check is measured against, one chunk at a time.
    """

    chunks: list[dict[str, Any]] = field(default_factory=list)
    #: Characters of assistant text delivered. The quantity a text stream is metered by where
    #: the provider has not reported its own token count.
    chars: float = 0.0
    usage: dict[str, Any] | None = None

    def add(self, chunk: Mapping[str, Any]) -> None:
        self.chunks.append(dict(chunk))
        self.chars, self.usage = self.with_(chunk)

    def with_(self, chunk: Mapping[str, Any]) -> tuple[float, dict[str, Any] | None]:
        """What :attr:`chars` and :attr:`usage` *would* be if ``chunk`` were delivered.

        Asked before a chunk goes out, so a ceiling is checked against the cost of delivering
        it rather than against the cost of having delivered it.
        """
        reported = chunk_usage(chunk)
        return self.chars + len(delta_text(chunk)), reported if reported is not None else self.usage

    def body(self, model: str) -> dict[str, Any]:
        """The whole body these chunks add up to."""
        return aggregate(self.chunks, model)


def single_chunk(body: Mapping[str, Any], model: str) -> dict[str, Any]:
    """A whole completion re-emitted as one chunk — the fallback and the floor.

    Everything a chunk consumer reads is carried across: the id, the assistant text as a
    ``delta``, the finish reason, and ``usage`` where the upstream reported it, so a re-emitted
    body settles on measured tokens rather than on a projection.
    """
    choice = _first_choice(body)
    message = choice.get("message") if choice else None
    content = message.get("content") if isinstance(message, Mapping) else None
    finish = choice.get("finish_reason") if choice else None
    delta = {"role": "assistant", "content": content if isinstance(content, str) else ""}
    chunk: dict[str, Any] = {
        "id": body.get("id", ""),
        "object": CHUNK_OBJECT,
        "created": body.get("created", 0),
        "model": body.get("model", model),
        "choices": [
            {
                "index": 0,
                "delta": delta,
                "finish_reason": finish if isinstance(finish, str) else "stop",
            }
        ],
    }
    usage = body.get("usage")
    if isinstance(usage, Mapping):
        chunk["usage"] = dict(usage)
    return chunk


def aggregate(chunks: Sequence[Mapping[str, Any]], model: str) -> dict[str, Any]:
    """Reassemble delivered chunks into the whole body they add up to.

    This is what the cost model settles against (:func:`~agora_provider_router.cost.settle`):
    the ledger is charged for what was actually delivered, which on a stream is the text that
    reached the client. Where the upstream sent a ``usage`` trailer that is carried over and the
    settlement is measured; where it did not, ``settle`` falls back to the projection and marks
    itself an estimate, which is the honest reading rather than a fabricated token count.
    """
    text: list[str] = []
    identifier = ""
    created: Any = 0
    served = model
    finish: str | None = None
    usage: dict[str, Any] | None = None
    for chunk in chunks:
        if not identifier and isinstance(chunk.get("id"), str):
            identifier = chunk["id"]
        if not created and chunk.get("created") is not None:
            created = chunk["created"]
        if isinstance(chunk.get("model"), str):
            served = chunk["model"]
        reported = chunk_usage(chunk)
        if reported is not None:
            usage = reported
        text.append(delta_text(chunk))
        reason = finish_reason(chunk)
        if reason is not None:
            finish = reason
    body: dict[str, Any] = {
        "id": identifier,
        "object": "chat.completion",
        "created": created,
        "model": served,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": "".join(text)},
                "finish_reason": finish or "stop",
            }
        ],
    }
    if usage is not None:
        body["usage"] = usage
    return body


def report_chunk(
    body: Mapping[str, Any], model: str, routing: Mapping[str, object]
) -> dict[str, Any]:
    """The trailer: a well-formed chunk with no choices, carrying the routing report.

    An OpenAI client already tolerates a choice-less chunk (that is how usage trailers arrive)
    and ignores the extra ``agora`` key, exactly as it ignores it on a whole body.
    """
    return {
        "id": body.get("id", ""),
        "object": CHUNK_OBJECT,
        "created": body.get("created", 0),
        "model": body.get("model", model),
        "choices": [],
        "agora": dict(routing),
    }


def stop_chunk(body: Mapping[str, Any], model: str, stop: str, detail: str) -> dict[str, Any]:
    """The named terminal event: a chunk whose ``finish_reason`` is *why* the stream ended.

    A stream cut short is the one case where silence and success look identical on the wire —
    the text simply stops. So it is never silent: the last content event a cut-short stream
    sends is this one, naming the stop both in OpenAI's own vocabulary (a ``finish_reason`` a
    stock client already branches on) and in the ``agora`` block, which carries the sentence
    the ladder would have refused a whole-body request with. The routing report still follows,
    and so does ``[DONE]`` — the stream ends properly, it is not truncated.
    """
    return {
        "id": body.get("id", ""),
        "object": CHUNK_OBJECT,
        "created": body.get("created", 0),
        "model": body.get("model", model),
        "choices": [{"index": 0, "delta": {}, "finish_reason": stop}],
        "agora": {"stop": stop, "detail": detail},
    }


async def close_stream(source: AsyncIterator[dict[str, Any]]) -> None:
    """Shut an upstream stream down rather than leaving it to a collector.

    Called on every path that abandons one — a rung that opened and sent nothing, and the end
    of a delivery, whether the client read it all or hung up.
    """
    aclose = getattr(source, "aclose", None)
    if aclose is not None:
        await aclose()


async def http_stream_transport(
    backend: Backend, payload: dict[str, Any]
) -> AsyncIterator[dict[str, Any]]:
    """The real streaming transport: POST with the opt-in, relay the frames.

    Address and headers come from the same two functions the whole-body transport uses, so a
    local rung without an operator-configured base URL raises here too and a credential is
    carried where one was configured and fabricated where it was not.

    The upstream has to *say* it is streaming: anything but a ``text/event-stream`` content
    type is a whole body wearing a stream's request, and believing it would strand the caller
    waiting for frames that never come. That is a :class:`NotStreamable`, and the router's
    answer to one is the whole-body call on this same rung.
    """
    if not streamable(backend):
        raise NotStreamable(
            f"{backend.provider} does not speak the OpenAI streaming wire; "
            "it is dialed whole-body through an adapter"
        )
    url = dispatch_url(backend)
    headers = {**dispatch_headers(backend), "accept": SSE_MEDIA_TYPE}
    timeout = httpx.Timeout(DEFAULT_STREAM_TIMEOUT)
    async with (
        httpx.AsyncClient(timeout=timeout) as client,
        client.stream("POST", url, json=payload, headers=headers) as response,
    ):
        if response.status_code >= 400:
            await response.aread()
            response.raise_for_status()
        content_type = response.headers.get("content-type", "")
        if SSE_MEDIA_TYPE not in content_type:
            raise NotStreamable(
                f"{backend.provider} answered {content_type or 'no content type'}, "
                f"not {SSE_MEDIA_TYPE}"
            )
        async for line in response.aiter_lines():
            chunk = _decode(line)
            if chunk is None:
                continue
            if chunk is _END:
                return
            yield chunk


#: What :func:`_decode` returns for the terminal frame — distinguishable from "nothing here".
_END: dict[str, Any] = {}


def _decode(line: str) -> dict[str, Any] | None:
    """One SSE line → a chunk, :data:`_END`, or ``None`` for anything that is not data.

    Comments (``:`` keepalives), ``event:``/``id:`` fields and blank separators are skipped —
    they are SSE framing, not content. So is a data frame that is not a JSON object: a rung
    that answers with something the ladder cannot read has not answered, and if *every* frame
    is unreadable the stream ends having produced nothing, which the router reports as such.
    """
    text = line.strip()
    if not text or not text.startswith(_DATA_PREFIX):
        return None
    data = text[len(_DATA_PREFIX) :].strip()
    if data == DONE:
        return _END
    try:
        decoded = json.loads(data)
    except json.JSONDecodeError:
        return None
    return decoded if isinstance(decoded, dict) else None


def _first_choice(body: Mapping[str, Any]) -> Mapping[str, Any] | None:
    choices = body.get("choices")
    if isinstance(choices, list) and choices and isinstance(choices[0], Mapping):
        first: Mapping[str, Any] = choices[0]
        return first
    return None
