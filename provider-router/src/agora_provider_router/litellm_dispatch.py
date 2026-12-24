"""Optional dispatch through LiteLLM — its vendor adapters, and nothing else.

US-1's spike (``docs/explanation/spike-litellm-leaf.md``) asked which of this router's
behaviours are commodity. The answer was narrow. LiteLLM owns **vendor wire adapters plus a
maintained price map**; agora owns the ladder, the per-request ceiling, the placeholder
rung, the cost model and the KCB manifest — and the spike found no LiteLLM mechanism for
any of those. This module is the one borrowed piece.

**What it delegates.** Exactly the paid-tier vendors :mod:`agora_provider_router.backends`
declares with ``wire="native"`` — vendors whose HTTP surface is not OpenAI-shaped, which the
router can name and rank but has never been able to dial (they resolve to ``pending-adapter``
rather than being sent a wire format they do not speak). With the adapter on, the covered
ones become real rungs.

**What it deliberately leaves alone.** The OpenAI-wire paid vendors, mlx-serve and Ollama are
one OpenAI POST already (:func:`~agora_provider_router.router.http_transport`) and gain
nothing from a second abstraction — routing them through LiteLLM would only add a translation
that can disagree with the endpoint table in :data:`~agora_provider_router.backends.ENDPOINTS`.
For the two local tiers that is not merely a preference but a rule this module enforces
(:data:`~agora_provider_router.ladder.LOCAL_TIERS`, below): LiteLLM's ``ollama`` provider
carries an implicit ``http://localhost:11434``, and a rung dialed there would exist because
of what is listening on the box rather than because an operator configured it. A local rung
takes the direct POST, at the address the operator set and at no other.
And nothing here touches the ladder order, the pre-dial ceiling (``Attempt.dialed``), the
terminal placeholder, ``cost.py``'s ``unpriced`` rule / ``budget_units`` denomination, or the
AgentCard. A rung refused on price is refused *before* this module is reached, so turning the
adapter on cannot make a zero-budget request spend anything.

Which vendors are actually covered
----------------------------------
Coverage has to line up with the *modality agora routes each vendor for*
(:data:`~agora_provider_router.backends.PAID_PROVIDERS`), not merely with the vendor. Checked
against ``litellm==1.95.0``, the version the extra floors at:

===========  ======================  ============================================================
vendor       covered                 gap
===========  ======================  ============================================================
anthropic    text
gemini       text, image
runway       image, video
replicate    text                    image, speech, music, video: LiteLLM files it as chat only
minimax                              speech: a binary stream (below); music, video: not listed
elevenlabs                           speech: a binary stream (below)
luma                                 image, video: not a LiteLLM provider at all
===========  ======================  ============================================================

The two speech gaps are not for want of an adapter. ``litellm.aspeech`` answers with a binary
stream where this router's ``/v1/audio/speech`` relays a JSON body.

Runway has two names: agora's vendor is ``runway`` and LiteLLM's provider
prefix is ``runwayml``, which is exactly what :attr:`Adapter.provider` is for — the vendor
vocabulary ``/v1/providers`` publishes is shared with the Erlang router and does not move
because a borrowed library spells one of them differently.

Those gaps are recorded rather than forced: a vendor absent from :data:`NATIVE_ADAPTERS` keeps
resolving to ``pending-adapter``, which is an honest refusal, where guessing at a translation
would be a fake tier that fails on every real request.

Off by default
--------------
The adapter is opt-in via :data:`ENABLE_ENV` (``AGORA_LITELLM=1``) and LiteLLM is an optional
extra (``pip install 'agora-provider-router[litellm]'``), for two reasons:

* **Weight.** 86 declared dependencies, ~166 MB installed, for four new dialable vendors.
  That is a deployment's call to make, not this package's.
* **The byte-for-byte corpus.** The canonical router is Erlang (ADR-0004) and
  ``apr_conformance_SUITE`` asserts the two surfaces answer with identical *bytes*. LiteLLM is
  a Python library with no Erlang half, so the Python router's **default** surface has to stay
  exactly what it was. Keying the adapter off an ``AGORA_*`` variable — which that suite
  scrubs before every case — is what keeps the corpus a function of the fixture.
"""

from __future__ import annotations

import asyncio
import contextlib
import importlib
import os
from collections.abc import Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from .ladder import LOCAL_TIERS
from .litellm_prices import LOCAL_MAP_ENV

if TYPE_CHECKING:  # pragma: no cover — imported for types only, so there is no import cycle
    from .backends import Backend
    from .router import Transport

#: Turns the adapter on. Part of the ``AGORA_*`` block :class:`RouterConfig` already keeps, so
#: it needs no separate plumbing — and so the Erlang conformance suite scrubs it.
ENABLE_ENV = "AGORA_LITELLM"

_TRUTHY = frozenset({"1", "true", "yes", "on"})


@dataclass(frozen=True)
class Adapter:
    """A native-wire vendor LiteLLM can dial on agora's behalf.

    ``provider`` is LiteLLM's provider prefix (the ``anthropic`` of
    ``anthropic/claude-sonnet-4-5``); ``modalities`` is the subset of agora's modalities the
    adapter is claimed for, and every entry must be a key of :data:`CALLS`.
    """

    provider: str
    modalities: tuple[str, ...]


#: agora vendor name → its LiteLLM adapter. Only the vendor/modality pairs verified against
#: the library are listed; see the module docstring for the ones that are not, and why.
NATIVE_ADAPTERS: dict[str, Adapter] = {
    "anthropic": Adapter("anthropic", ("text",)),
    "gemini": Adapter("gemini", ("text", "image")),
    "replicate": Adapter("replicate", ("text",)),
    # LiteLLM spells this vendor ``runwayml``; agora spells it ``runway``. The prefix is the
    # library's business and the vendor name is the router's, so they meet only here.
    "runway": Adapter("runwayml", ("image", "video")),
}

#: The pairs LiteLLM sends to the vendor's own address whatever it is told: Replicate always, a
#: Runway image when polling for the result. A configured address is refused for these rather than
#: ignored, because the prompt and the key would go to a host the operator chose to replace.
FIXED_ADDRESS: frozenset[tuple[str, str]] = frozenset({("replicate", "text"), ("runway", "image")})

#: Keeps LiteLLM's Anthropic beta headers those of the installed version.
LOCAL_BETA_HEADERS_ENV = "LITELLM_LOCAL_ANTHROPIC_BETA_HEADERS"

#: Where LiteLLM keeps the clock it polls a Runway image on.
RUNWAY_IMAGES = "litellm.llms.runwayml.image_generation.transformation"

#: agora modality → the LiteLLM coroutine that serves it. ``speech`` is absent because
#: ``litellm.aspeech`` answers with a binary stream rather than the JSON body this router
#: relays — LiteLLM *does* carry ElevenLabs and MiniMax text-to-speech, so that gap is a
#: response-shape one and not a missing-vendor one — and ``music`` because LiteLLM has no
#: music-generation surface at all (spike exp 9): ``/v1/audio/music-generations`` is agora's
#: own route over its own vendors.
CALLS: dict[str, str] = {
    "text": "acompletion",
    "image": "aimage_generation",
    "video": "avideo_generation",
}

#: agora modality → the request fields handed to LiteLLM. An allow-list, because LiteLLM takes its
#: own controls as arguments beside the vendor's: passing a caller's body whole would let the caller
#: send the operator's key to another host (``api_base``), switch to a model the ceiling never
#: priced (``fallbacks``) or fake a paid answer (``mock_response``). For text, ``n`` and
#: ``reasoning_effort`` are left out as well: both buy output the ceiling did not count, and the
#: canonical router's codec sends neither.
REQUEST_FIELDS: dict[str, frozenset[str]] = {
    "text": frozenset(
        {
            "frequency_penalty",
            "logit_bias",
            "logprobs",
            "messages",
            "parallel_tool_calls",
            "presence_penalty",
            "response_format",
            "seed",
            "stop",
            "temperature",
            "tool_choice",
            "tools",
            "top_logprobs",
            "top_p",
            "user",
        }
    ),
    "image": frozenset({"n", "prompt", "quality", "response_format", "size", "style", "user"}),
    "video": frozenset({"input_reference", "prompt", "seconds", "size", "user"}),
}

#: What to tell a deployer that set :data:`ENABLE_ENV` without installing the extra. It
#: surfaces as the rung's failure reason, and the walk continues to the next rung — an
#: uninstalled optional dependency degrades the ladder, it never denies service.
MISSING_MESSAGE = (
    f"{ENABLE_ENV} is set but litellm is not installed — "
    "install the extra: pip install 'agora-provider-router[litellm]'"
)


def enabled(env: Mapping[str, str]) -> bool:
    """Whether the LiteLLM dispatch adapter is switched on for this configuration."""
    return str(env.get(ENABLE_ENV) or "").strip().lower() in _TRUTHY


def dialable(provider: str, modality: str) -> bool:
    """Whether a native-wire ``provider`` can be dialed for ``modality`` through LiteLLM.

    Consulted by :func:`~agora_provider_router.backends.resolve_tier` *before* a backend
    exists: an uncovered pair must stay ``pending-adapter`` rather than resolve into a rung
    that would then fall back onto an OpenAI POST the vendor does not speak.
    """
    adapter = NATIVE_ADAPTERS.get(provider)
    return adapter is not None and modality in adapter.modalities


def model_id(backend: Backend) -> str:
    """``Backend`` → the provider-qualified model string LiteLLM routes on."""
    adapter = NATIVE_ADAPTERS[backend.provider]
    return f"{adapter.provider}/{backend.model}"


def transport(fallback: Transport, *, timeout: float) -> Transport:
    """Wrap ``fallback`` so native-wire backends go through LiteLLM and the rest do not.

    Returned as a :data:`~agora_provider_router.router.Transport`, so the router's dispatch
    loop is unchanged: this is one more way for a rung to answer or to raise, and raising is
    still just "the next rung, please".
    """

    async def dispatch(backend: Backend, payload: dict[str, Any]) -> dict[str, Any]:
        # The tier is checked before the table, not after it: a local rung stays on the
        # direct POST — whose address is the operator's, or nothing — even if some future
        # edit gave one of its providers an entry in `NATIVE_ADAPTERS`. What the library
        # would default the address to is never a question agora asks.
        if backend.tier in LOCAL_TIERS or backend.provider not in NATIVE_ADAPTERS:
            return await fallback(backend, payload)
        return await _via_litellm(backend, payload, timeout=timeout)

    return dispatch


async def _via_litellm(
    backend: Backend, payload: dict[str, Any], *, timeout: float
) -> dict[str, Any]:
    """Call LiteLLM for one native-wire backend and return the decoded OpenAI-shaped body."""
    call = CALLS.get(backend.modality)
    if call is None:  # pragma: no cover — `dialable` keeps such a rung out of the ladder
        raise ValueError(f"no litellm surface for {backend.modality}")
    base_url, moved = _address(backend)
    if moved and (backend.provider, backend.modality) in FIXED_ADDRESS:
        raise RuntimeError(
            f"{backend.provider} is configured at {backend.base_url}, but its borrowed "
            f"{backend.modality} adapter only dials the vendor's own address"
        )
    litellm = _load()
    if backend.provider == "replicate":
        # `_request_fields` wrote the whole prompt. Without this entry LiteLLM would wrap it in a
        # chat template, fetched from Hugging Face for a model it does not know.
        litellm.custom_prompt_dict[backend.model] = {}
    if (backend.provider, backend.modality) == ("runway", "image"):
        _bound_runway_polling(timeout)
    # The model is taken from the *backend*, never from the body: the ladder chose this rung,
    # and LiteLLM routes on a provider-qualified id a caller's `model` field cannot spell.
    request: dict[str, Any] = {
        **_request_fields(backend, payload),
        "model": model_id(backend),
        "timeout": timeout,
        # Always stated, so that LiteLLM's own variables (``ANTHROPIC_API_BASE`` and its kin)
        # cannot move a rung somewhere `/doctor` does not show.
        "api_base": base_url,
    }
    if backend.api_key is not None:
        request["api_key"] = backend.api_key.get_secret_value()
    # Bounded here because ``timeout`` above reaches one HTTP call at most. A vendor that answers
    # with a task to poll (Runway, Replicate) is polled on LiteLLM's own clock, up to ten minutes.
    try:
        response = await asyncio.wait_for(getattr(litellm, call)(**request), timeout)
    except Exception as exc:
        # LiteLLM's messages can quote the caller's own, and this one reaches the log.
        status = getattr(exc, "status_code", None)
        detail = type(exc).__name__ if status is None else f"{type(exc).__name__} (HTTP {status})"
        raise RuntimeError(f"litellm: {detail}") from None
    return _as_dict(response)


def _request_fields(backend: Backend, payload: Mapping[str, Any]) -> dict[str, Any]:
    """The caller's fields LiteLLM may see, saying the same length the ceiling was priced on.

    A length or size is stated even when the caller gave none, because LiteLLM's own default can
    cost more than was priced: the model's maximum length for Anthropic, 1080p for a Runway image.
    """
    from .cost import completion_tokens, measure  # imported late: `cost` imports `backends`

    allowed = REQUEST_FIELDS[backend.modality]
    fields = {key: value for key, value in payload.items() if key in allowed}
    if backend.modality == "video":
        fields["seconds"] = int(measure("video", {**payload, "n": 1}))
    if (backend.provider, backend.modality) == ("runway", "image"):
        fields["ratio"] = _ratio_720p(fields.pop("size", None))
    if backend.modality == "text":
        fields["max_tokens"] = int(completion_tokens(payload))
        fields.update(_function_tools(fields.pop("tools", None)))
        if "tools" not in fields:
            fields.pop("tool_choice", None)
            fields.pop("parallel_tool_calls", None)
        if "messages" not in fields and isinstance(payload.get("prompt"), str):
            fields["messages"] = [{"role": "user", "content": payload["prompt"]}]
        if backend.provider == "replicate":
            prompt = _plain_prompt(fields.get("messages"))
            fields["messages"] = [{"role": "user", "content": prompt}]
        if backend.provider == "gemini":
            # LiteLLM would create a cached prompt first, at an address it builds wrongly.
            fields["messages"] = _without(fields.get("messages"), "cache_control")
    return fields


def _ratio_720p(size: Any) -> str:
    """The 720p Runway ratio nearest an OpenAI ``size``. 720p is what the rate sheet prices; Runway
    charges more for 1080p."""
    width, _, height = str(size).partition("x")
    if width.isdecimal() and height.isdecimal():
        if int(width) < int(height):
            return "720:1280"
        if int(width) == int(height):
            return "720:720"
    return "1280:720"


def _plain_prompt(messages: Any) -> str:
    """A conversation as the one string a Replicate model takes: the text alone when there is one
    message, else each turn under its role."""
    turns: list[tuple[str, str]] = []
    for message in messages if isinstance(messages, list) else []:
        if not isinstance(message, Mapping):
            continue
        content = message.get("content")
        parts = content if isinstance(content, list) else [{"text": content}]
        texts = [part.get("text") for part in parts if isinstance(part, Mapping)]
        text = "".join(text for text in texts if isinstance(text, str))
        turns.append((str(message.get("role") or "user"), text))
    if len(turns) == 1:
        return turns[0][1]
    return "\n\n".join([*(f"{role}: {text}" for role, text in turns), "assistant:"])


def _function_tools(tools: Any) -> dict[str, Any]:
    """The caller's own function tools. A vendor's tools, such as web search, are billed apart
    from tokens, so no ceiling here would have counted them."""
    kept = [
        {"type": "function", "function": tool["function"]}
        for tool in (tools if isinstance(tools, list) else [])
        if isinstance(tool, Mapping) and "function" in tool
    ]
    return {"tools": kept} if kept else {}


def _without(value: Any, key: str) -> Any:
    """``value`` with every ``key`` removed, at any depth."""
    if isinstance(value, Mapping):
        return {k: _without(v, key) for k, v in value.items() if k != key}
    if isinstance(value, list):
        return [_without(item, key) for item in value]
    return value


def _address(backend: Backend) -> tuple[str, bool]:
    """The ``api_base`` that makes LiteLLM dial this rung's address, and whether it was moved.

    A base URL means the same here as in the Erlang router: the vendor's path is appended to it
    as it stands. LiteLLM adds ``/v1`` of its own for some vendors, which is undone here.
    """
    from .backends import PAID_VENDORS  # imported late: `backends` imports this module

    own = (PAID_VENDORS[backend.provider].base_url or "").rstrip("/")
    base = (backend.base_url or own).rstrip("/")
    if backend.provider == "anthropic":
        return f"{base}/messages", base != own
    if (backend.provider, backend.modality) == ("runway", "image"):
        return base.removesuffix("/v1"), base != own
    return base, base != own


def _bound_runway_polling(timeout: float) -> None:
    """Stop LiteLLM polling for a Runway image when agora stops waiting for one.

    It polls in a thread, which cancelling the call does not stop, for ten minutes by default. The
    environment variable for that is read once at import, and the price source may have imported
    the library already, so the value is set where it is used. It is checked between polls: one
    poll that hangs is bounded only by LiteLLM's own client, at ten minutes.
    """
    with contextlib.suppress(ImportError):
        importlib.import_module(RUNWAY_IMAGES).RUNWAYML_POLLING_TIMEOUT = timeout  # type: ignore[attr-defined]


def _load() -> Any:
    """Import litellm lazily, with an actionable message when the extra is not installed.

    Lazy on purpose: the import costs seconds and ~166 MB of dependency, and a router that
    never enables the adapter must pay neither.

    Enabling a vendor adapter is not leave to dial a host nobody configured, and LiteLLM dials
    others on its own: GitHub at import, for a fresher price map, GitHub again for the beta headers
    an Anthropic request may need, and Hugging Face to count a Replicate answer's tokens. Each has
    an offline copy, which is what it is told to use. `_via_litellm` stops the last one, Hugging
    Face again for a Replicate chat template.
    """
    os.environ.setdefault(LOCAL_MAP_ENV, "True")
    os.environ.setdefault(LOCAL_BETA_HEADERS_ENV, "True")
    # On, this makes every call an OpenAI-shaped one, which no vendor here speaks.
    os.environ["USE_LITELLM_PROXY"] = "False"
    try:
        litellm: Any = importlib.import_module("litellm")
    except ImportError as exc:
        raise RuntimeError(MISSING_MESSAGE) from exc
    litellm.disable_hf_tokenizer_download = True
    # An OpenAI-shaped body may carry parameters a vendor has no equivalent for; dropping them
    # beats failing the rung over a `logit_bias`. Set here because the video call forwards the
    # per-request form to the vendor.
    litellm.drop_params = True
    # Gemini and Anthropic images given as a URL are fetched from here, not by the vendor. This is
    # LiteLLM's guard against one that points inside the operator's network.
    litellm.user_url_validation = True
    # `_address` states Anthropic's whole URL.
    os.environ["LITELLM_ANTHROPIC_DISABLE_URL_SUFFIX"] = "True"
    return litellm


def _as_dict(response: Any) -> dict[str, Any]:
    """LiteLLM's response object → the plain body the router reports and prices.

    ``settle`` reads ``usage.total_tokens`` off this, so the pydantic model has to be dumped
    rather than returned: a caller — and the cost report — sees the same JSON either transport
    produced. Anything undumpable raises, which costs the rung and not the request.
    """
    if isinstance(response, Mapping):
        return dict(response)
    dump = getattr(response, "model_dump", None)
    if callable(dump):
        dumped: dict[str, Any] = dump()
        return dumped
    raise TypeError(f"litellm returned an undecodable {type(response).__name__}")
