"""Letting a page on another origin read this router's answers, when the operator lists it.

A browser keeps a page from reading another origin's answers unless the server agrees. By default
this router agrees to nothing. :data:`ALLOWED_ORIGINS_ENV` lists the origins that may,
comma-separated and exact, with no wildcard. A listed page can do whatever any other caller can,
spending included.

This is not a guard on the router's keys. A page that is not listed still cannot read an answer, but
a browser will send some requests without asking first, and the router serves them.

Like ``AGORA_HOST`` the setting comes from the process environment and not the env file, so no
request reads a file for it. ``apr_cors.erl`` is the same rule in the Erlang router, and the
``browser`` environment of the conformance corpus holds the two together.
"""

from __future__ import annotations

import os

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

ALLOWED_ORIGINS_ENV = "AGORA_ALLOWED_ORIGINS"


def allowed_origins() -> frozenset[str]:
    """The listed origins. A trailing slash is dropped, since no browser sends one."""
    listed = os.environ.get(ALLOWED_ORIGINS_ENV, "").split(",")
    return frozenset(filter(None, (item.strip().rstrip("/") for item in listed)))


class CorsMiddleware:
    """Plain ASGI rather than Starlette's helper base class, which would buffer a stream."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        origins = allowed_origins() if scope["type"] == "http" else frozenset()
        if not origins:
            await self.app(scope, receive, send)
            return

        request = Headers(scope=scope)
        origin = _header(request, "origin")
        # Every answer varies, so a cache never gives a listed page one that lacks permission.
        extra = {"vary": "Origin"}
        if origin in origins:
            # The second one covers the X-Agora-* headers.
            extra["access-control-allow-origin"] = origin
            extra["access-control-expose-headers"] = "*"
            if scope["method"] == "OPTIONS" and "access-control-request-method" in request:
                extra["access-control-allow-methods"] = "GET, POST"
                asked = _header(request, "access-control-request-headers")
                if asked:
                    extra["access-control-allow-headers"] = asked
                await Response(status_code=204, headers=extra)(scope, receive, send)
                return

        async def send_with_extra(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).update(extra)
            await send(message)

        await self.app(scope, receive, send_with_extra)


def _header(request: Headers, name: str) -> str:
    """A header's value, with repeats joined the way HTTP defines and cowboy does it."""
    return ", ".join(request.getlist(name))
