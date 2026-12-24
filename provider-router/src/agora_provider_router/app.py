"""The router's HTTP surface — OpenAI-compatible, plus ``/doctor``.

The generation routes are the OpenAI shapes one per modality, each a thin call into
:meth:`~agora_provider_router.router.Router.complete`. They return the upstream response
body verbatim with one addition: an ``agora`` key (mirrored into ``X-Agora-*`` headers)
carrying the resolved tier, provider, model, the rungs that were tried, and the projected
and actual cost. An OpenAI client ignores the extra key; the conformance console (US-AG5)
reads it to show which tier served a request and what it cost, without having to trust a
header surviving CORS.

``/v1/chat/completions`` also answers **SSE** when a caller sets OpenAI's ``"stream": true``
(:mod:`agora_provider_router.streaming`). Only that route, and only on a literal ``true`` — every
other request is the whole-body answer it has always been, byte for byte. A streamed response
carries the same routing report, as a trailing ``chat.completion.chunk`` before ``[DONE]`` rather
than as a body key, because the cost is not known until the last chunk lands; see
``docs/reference/router-streaming.md``.

A request may also declare which tiers it will be served from: ``accept_tiers`` in the body
or the ``X-Agora-Accept-Tiers`` header, a comma-separated set (``local-only`` names the
on-host tiers). It narrows the ladder rather than reordering it, composes with the ceiling by
intersection, and when this host has no rung inside the declared set the request is refused
with a ``503`` naming the set and every tier's configured status — never downgraded to a
hosted rung, and never answered by the placeholder, which is a deterministic stand-in and not
a privacy control.

A request's spend ceiling (KCB §5) rides in the body as ``budget_units`` or in the
``X-Agora-Budget-Units`` header — the header exists because a stock OpenAI SDK will not let
a caller add an unknown body key. The body wins when both are present. A ``budget_id`` (body
key or ``X-Agora-Budget-Id``) travels the same two ways and names the running total the
ceiling bounds, so one declared ceiling holds across calls and across providers rather than
being granted afresh every request (:mod:`agora_provider_router.budget`).

Two more transports carry the KCB §4 ``invoke`` verb: an MCP tool call at
:data:`~agora_provider_router.mcp.MCP_PATH` and an A2A ``message/send`` at
:data:`~agora_provider_router.a2a.A2A_PATH`. Both are JSON-RPC over one POST and both end in
the same :meth:`~agora_provider_router.router.Router.complete` these OpenAI routes call, so
a peer gets the same ladder and the same ceiling whichever way it dials — and it dials *this*
router directly, which is the whole point (ADR-0001 decision 3). Their bodies are read and
their errors are spelled here rather than by the framework: a JSON-RPC caller must get a
JSON-RPC refusal, not a validation shape that belongs to whichever server is hosting.

The router's A2A AgentCard — carrying the KCB capability manifest as its one extension
(capability-bus.md §2/§6) — is served at
:data:`~agora_provider_router.manifest.MANIFEST_PATH` for the registry to crawl or the
router to push (KCB §3). The pre-0.3.0 standalone
:data:`~agora_provider_router.manifest.LEGACY_MANIFEST_PATH` permanently redirects to it.

The router is built once from the process environment and cached. Tests that need a
different configuration build their own :class:`Router` and override the :func:`get_router`
dependency, so no test mutates global state.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from functools import lru_cache
from typing import Annotated, Any

from fastapi import Body, Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse, StreamingResponse
from starlette.background import BackgroundTask

from . import KCB_VERSION, ROUTER_IDENTITY, __version__
from . import a2a as a2a_surface
from . import mcp as mcp_surface
from .a2a import A2A_PATH
from .backends import LOCAL_PROVIDER, MLX_PROVIDER, PAID_PROVIDERS, PAID_VENDORS
from .budget import BUDGET_ID_HEADER
from .config import RouterConfig
from .cors import CorsMiddleware
from .cost import BUDGET_HEADER
from .invoke import INVALID_REQUEST, METHOD_NOT_FOUND, PARSE_ERROR
from .invoke import error as jsonrpc_error
from .ladder import ACCEPT_TIERS_HEADER, MODALITIES, resolve_all
from .manifest import LEGACY_MANIFEST_PATH, MANIFEST_PATH, capability_manifest
from .mcp import MCP_PATH
from .router import Router, TierRefusal
from .streaming import SSE_MEDIA_TYPE, wants_stream

app = FastAPI(title="agora provider-router", version=__version__)


@lru_cache(maxsize=1)
def get_router() -> Router:
    """The process-wide router. Cached: the configuration is an environment snapshot."""
    return Router(RouterConfig.from_env())


def _env() -> dict[str, str]:
    """The serving router's environment, honouring a test's override as every route does."""
    router: Router = app.dependency_overrides.get(get_router, get_router)()
    return router.config.env


app.add_middleware(CorsMiddleware, env=_env)


#: The two things every route needs, as annotated types. Annotated rather than a default
#: argument because a call in a default is both a lint error and a shared-mutable trap;
#: ``Depends(get_router)`` by name is also what makes ``dependency_overrides`` work in tests.
RouterDep = Annotated[Router, Depends(get_router)]
Payload = Annotated[dict[str, Any], Body(...)]
#: The header form of the spend ceiling. A non-numeric value is rejected by FastAPI with a
#: 422 rather than being ignored — an unreadable ceiling must never read as "no ceiling".
BudgetHeader = Annotated[float | None, Header(alias=BUDGET_HEADER)]
#: The header form of the budget the ceiling accumulates against
#: (:mod:`agora_provider_router.budget`). Same reason it is a header as well as a body key:
#: a stock OpenAI SDK will not let a caller add an unknown body key.
BudgetIdHeader = Annotated[str | None, Header(alias=BUDGET_ID_HEADER)]
#: The header form of the tier set a request will accept
#: (:func:`~agora_provider_router.ladder.parse_accept_tiers`) — a comma-separated list. Left
#: a raw string rather than parsed by the framework so the refusal a bad one earns is the
#: router's own sentence, naming the valid tokens, rather than a validation shape.
AcceptTiersHeader = Annotated[str | None, Header(alias=ACCEPT_TIERS_HEADER)]

#: What a request gets when it declared a tier set this host has no rung in. A 503 rather
#: than a 4xx: the request is well formed and would be served by a host that configured one
#: of the tiers it named, so what is wrong is this deployment's configuration — which
#: ``/doctor`` reports and an operator can change.
TIER_REFUSED_STATUS = 503


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness + identity. Never reports secrets or resolved credentials."""
    return {
        "status": "ok",
        "identity": ROUTER_IDENTITY,
        "version": __version__,
        "kcb_version": KCB_VERSION,
    }


@app.get("/doctor")
def doctor(router: RouterDep) -> dict[str, Any]:
    """The resolved ladder per modality, plus how it was configured.

    Diagnostics only — it dials nothing, so it is cheap to poll and honest about
    *configuration* rather than guessing at liveness.
    """
    return {
        "identity": ROUTER_IDENTITY,
        "version": __version__,
        "modalities": router.doctor(),
        "ladders": resolve_all(router.config.env),
        "config": router.config.describe(),
    }


@app.get("/v1/models")
def models(router: RouterDep) -> dict[str, Any]:
    """OpenAI's model list: every model the ladder can currently resolve to."""
    data = [
        {
            "id": backend.model,
            "object": "model",
            "created": 0,
            "owned_by": backend.provider,
            "agora": {"modality": modality, "tier": backend.tier},
        }
        for modality in MODALITIES
        for backend in router.candidates(modality)
    ]
    return {"object": "list", "data": data}


@app.get("/v1/providers")
def providers() -> dict[str, Any]:
    """The vendor vocabulary: what each modality prefers and which wire each speaks.

    A static declaration — no configuration, no secrets. This is what a console renders a
    provider picker from.
    """
    return {
        "modalities": {m: list(PAID_PROVIDERS.get(m, ())) for m in MODALITIES},
        "vendors": [
            {"name": v.name, "wire": v.wire, "base_url": v.base_url}
            for v in sorted(PAID_VENDORS.values(), key=lambda vendor: vendor.name)
        ],
        "keyless": [MLX_PROVIDER, LOCAL_PROVIDER],
    }


@app.get(MANIFEST_PATH)
def agent_card(router: RouterDep) -> dict[str, Any]:
    """The router's A2A AgentCard, carrying the KCB manifest extension (§2/§6).

    What the registry indexes: it reads the ``capabilities.extensions[]`` entry whose ``uri``
    is the KCB manifest extension URI and takes that entry's ``params`` as the manifest.
    """
    return capability_manifest(router)


@app.get(LEGACY_MANIFEST_PATH)
def legacy_kcb_manifest() -> RedirectResponse:
    """Point a pre-0.3.0 crawler at the AgentCard — the manifest folded onto it (§6)."""
    return RedirectResponse(MANIFEST_PATH, status_code=308)


@app.post(MCP_PATH)
async def mcp_endpoint(
    request: Request,
    router: RouterDep,
    budget_units: BudgetHeader = None,
    budget_id: BudgetIdHeader = None,
    accept_tiers: AcceptTiersHeader = None,
) -> Response:
    """One MCP JSON-RPC exchange (KCB §4 ``invoke``, as a tool call)."""
    return await _jsonrpc(
        mcp_surface.handle, request, router, budget_units, budget_id, accept_tiers
    )


@app.get(MCP_PATH)
def mcp_stream() -> Response:
    """No server→client stream is offered, which the transport spec spells ``405``."""
    return JSONResponse(
        status_code=405,
        content=jsonrpc_error(
            None, METHOD_NOT_FOUND, f"{MCP_PATH} is a stateless POST surface; it opens no stream"
        ),
    )


@app.post(A2A_PATH)
async def a2a_endpoint(
    request: Request,
    router: RouterDep,
    budget_units: BudgetHeader = None,
    budget_id: BudgetIdHeader = None,
    accept_tiers: AcceptTiersHeader = None,
) -> Response:
    """One A2A JSON-RPC exchange (KCB §4 ``invoke``, as a task)."""
    return await _jsonrpc(
        a2a_surface.handle, request, router, budget_units, budget_id, accept_tiers
    )


async def _jsonrpc(
    handler: Callable[
        [Router, Any, float | None, str | None, str | None], Awaitable[dict[str, Any] | None]
    ],
    request: Request,
    router: Router,
    budget_units: float | None,
    budget_id: str | None,
    accept_tiers: str | None,
) -> Response:
    """The shape both transports share: parse, hand to the surface, answer.

    A body that is not JSON is a JSON-RPC parse error with the HTTP 400 the transport
    expects — spelled here rather than left to the framework, so a JSON-RPC client is
    refused in the protocol it is speaking. A handler answering ``None`` means the request
    was a notification, which JSON-RPC answers with no body at all.
    """
    raw = await request.body()
    try:
        call = json.loads(raw) if raw else None
    except json.JSONDecodeError as exc:
        return JSONResponse(
            status_code=400, content=jsonrpc_error(None, PARSE_ERROR, f"invalid JSON: {exc}")
        )
    answer = await handler(router, call, budget_units, budget_id, accept_tiers)
    if answer is None:
        return Response(status_code=202)
    status = 400 if _is_malformed(answer) else 200
    return JSONResponse(status_code=status, content=answer)


def _is_malformed(answer: dict[str, Any]) -> bool:
    """Whether a JSON-RPC answer reports a *transport*-level fault, which HTTP reports too.

    A method-level refusal (unknown method, bad params) rides a 200 the way JSON-RPC
    intends; a request that was never a request does not.
    """
    fault = answer.get("error")
    return isinstance(fault, dict) and fault.get("code") in (PARSE_ERROR, INVALID_REQUEST)


async def _generate(
    router: Router,
    modality: str,
    payload: dict[str, Any],
    budget_units: float | None,
    budget_id: str | None = None,
    accept_tiers: str | None = None,
) -> Response:
    """One response shape for every modality: the upstream body plus the routing report.

    A malformed ``budget_units`` is a 422, not a silently-unbudgeted request — the whole
    point of the ceiling is that a caller who states one is not billed as if they had not.
    A malformed ``accept_tiers`` is a 422 for the same reason, one operand over.

    A *well-formed* tier set this host cannot serve is the other answer: a
    :data:`TIER_REFUSED_STATUS`, carrying the set that was declared and every tier's
    configured status, so the caller learns why without a second call to ``/doctor``.
    """
    try:
        completion = await router.complete(
            modality,
            payload,
            budget_units=budget_units,
            budget_id=budget_id,
            accept_tiers=accept_tiers,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except TierRefusal as refused:
        raise HTTPException(status_code=TIER_REFUSED_STATUS, detail=refused.describe()) from refused
    return JSONResponse(
        content={**completion.response, "agora": completion.routing()},
        headers={
            "X-Agora-Tier": completion.backend.tier,
            "X-Agora-Provider": completion.backend.provider,
            "X-Agora-Model": completion.backend.model,
            "X-Agora-Cost-Units": f"{completion.actual.units:g}",
        },
    )


async def _stream(
    router: Router,
    modality: str,
    payload: dict[str, Any],
    budget_units: float | None,
    budget_id: str | None = None,
    accept_tiers: str | None = None,
) -> Response:
    """The same ladder, delivered as OpenAI SSE.

    The ladder is walked to completion *before* the response begins — :meth:`Router.open_stream`
    returns only once a rung has produced something — because status and headers go out ahead
    of the first byte of body, and a 200 already sent cannot fall through to a cheaper rung.

    The tier, provider and model therefore ride headers as they always have. The **cost** does
    not: it is not known until the last chunk lands. So the whole routing report is delivered
    on the stream, as a trailing ``chat.completion.chunk`` carrying the same ``agora`` key the
    whole-body shape carries, emitted immediately before ``data: [DONE]``. A streamed call is
    as auditable as a whole-body one — see ``docs/reference/router-streaming.md``.

    The background task is the disconnect hook. When a client hangs up mid-stream the ASGI
    server stops the response; the body generator is then abandoned, and an abandoned async
    generator runs its ``finally`` whenever the loop next finalises it — which is not a
    guarantee that the *upstream* provider stopped generating. Starlette runs the background
    task on that path, so :meth:`~agora_provider_router.router.StreamSession.aclose` closes the
    upstream and settles the ledger for what was actually delivered at the moment the reader
    left. It is idempotent, so the generator's own ``finally`` racing it is harmless.
    """
    try:
        session = await router.open_stream(
            modality,
            payload,
            budget_units=budget_units,
            budget_id=budget_id,
            accept_tiers=accept_tiers,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except TierRefusal as refused:
        # Refusable because nothing has been sent yet — ``open_stream`` settles the ladder
        # before the first byte, which is the whole reason it hands back an opened session.
        raise HTTPException(status_code=TIER_REFUSED_STATUS, detail=refused.describe()) from refused
    return StreamingResponse(
        session.events(),
        media_type=SSE_MEDIA_TYPE,
        background=BackgroundTask(session.aclose),
        headers={
            "X-Agora-Tier": session.backend.tier,
            "X-Agora-Provider": session.backend.provider,
            "X-Agora-Model": session.backend.model,
            # How the chunks are being produced: relayed from the rung, re-emitted from a
            # whole body it would not stream, or the placeholder floor's stand-in text.
            "X-Agora-Stream": session.mode,
            "cache-control": "no-cache",
        },
    )


@app.post("/v1/chat/completions")
async def chat_completions(
    payload: Payload,
    router: RouterDep,
    budget_units: BudgetHeader = None,
    budget_id: BudgetIdHeader = None,
    accept_tiers: AcceptTiersHeader = None,
) -> Response:
    """OpenAI chat completions, served by the first text rung that answers within budget.

    ``"stream": true`` opts into SSE; anything else — ``false``, or no key at all — is the
    whole-body answer this route has always given, relayed unchanged.
    """
    if wants_stream(payload):
        return await _stream(router, "text", payload, budget_units, budget_id, accept_tiers)
    return await _generate(router, "text", payload, budget_units, budget_id, accept_tiers)


@app.post("/v1/images/generations")
async def image_generations(
    payload: Payload,
    router: RouterDep,
    budget_units: BudgetHeader = None,
    budget_id: BudgetIdHeader = None,
    accept_tiers: AcceptTiersHeader = None,
) -> Response:
    return await _generate(router, "image", payload, budget_units, budget_id, accept_tiers)


@app.post("/v1/audio/speech")
async def audio_speech(
    payload: Payload,
    router: RouterDep,
    budget_units: BudgetHeader = None,
    budget_id: BudgetIdHeader = None,
    accept_tiers: AcceptTiersHeader = None,
) -> Response:
    return await _generate(router, "speech", payload, budget_units, budget_id, accept_tiers)


@app.post("/v1/audio/music-generations")
async def audio_music(
    payload: Payload,
    router: RouterDep,
    budget_units: BudgetHeader = None,
    budget_id: BudgetIdHeader = None,
    accept_tiers: AcceptTiersHeader = None,
) -> Response:
    return await _generate(router, "music", payload, budget_units, budget_id, accept_tiers)


@app.post("/v1/video/generations")
async def video_generations(
    payload: Payload,
    router: RouterDep,
    budget_units: BudgetHeader = None,
    budget_id: BudgetIdHeader = None,
    accept_tiers: AcceptTiersHeader = None,
) -> Response:
    return await _generate(router, "video", payload, budget_units, budget_id, accept_tiers)
