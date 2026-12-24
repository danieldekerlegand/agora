"""Letting a page on another origin call this router, when the operator lists that origin.

A browser keeps a page from reading another origin's answers unless the server agrees. This router
agrees to nothing by default: it may hold vendor keys, and a page that can reach it can spend them.
:data:`ALLOWED_ORIGINS_ENV` lists the origins to trust, comma-separated and exact. There is no
wildcard. With it unset, every answer is what it was before this module existed.

``apr_cors.erl`` is the same rule in the Erlang router, and the ``browser`` environment of the
conformance corpus holds the two together.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

ALLOWED_ORIGINS_ENV = "AGORA_ALLOWED_ORIGINS"


def allowed_origins(env: Mapping[str, str]) -> frozenset[str]:
    """The origins ``env`` lists. A trailing slash is dropped, since no browser sends one."""
    listed = (item.strip().rstrip("/") for item in env.get(ALLOWED_ORIGINS_ENV, "").split(","))
    return frozenset(item for item in listed if item)


class CorsMiddleware:
    """Plain ASGI rather than Starlette's helper base class, which would buffer a stream."""

    def __init__(self, app: ASGIApp, env: Callable[[], Mapping[str, str]]) -> None:
        self.app = app
        self.env = env

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        request = Headers(scope=scope) if scope["type"] == "http" else Headers()
        origin = request.get("origin")
        if origin is None or origin not in allowed_origins(self.env()):
            await self.app(scope, receive, send)
            return

        if scope["method"] == "OPTIONS" and "access-control-request-method" in request:
            preflight = {"access-control-allow-methods": "GET, POST"}
            asked = request.get("access-control-request-headers")
            if asked is not None:
                preflight["access-control-allow-headers"] = asked
            response = Response(status_code=204, headers={**grant(origin), **preflight})
            await response(scope, receive, send)
            return

        async def send_granted(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).update(grant(origin))
            await send(message)

        await self.app(scope, receive, send_granted)


def grant(origin: str) -> dict[str, str]:
    """The headers that let ``origin`` read an answer, the ``X-Agora-*`` ones included."""
    return {
        "access-control-allow-origin": origin,
        "access-control-expose-headers": "*",
        "vary": "Origin",
    }
