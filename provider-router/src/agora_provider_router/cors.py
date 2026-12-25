"""Which web pages may use this router: none, until the operator lists an origin.

A browser runs whatever page its user opens, and lets that page send a request to any address the
browser can reach, this router included. The browser hides the answer but not the request, so
without a check any page could spend the router's keys. Every request a page makes that is more than
a read carries an ``Origin`` header, so one from an unlisted origin is refused here, before it
reaches a route. A caller that is not a page sends no ``Origin`` and is not affected.

:data:`ALLOWED_ORIGINS_ENV` lists the origins to serve, comma-separated and exact, with no wildcard.
A listed page can do whatever any other caller can, spending included, and may read the answers.

Like ``AGORA_HOST`` the setting comes from the process environment and not the env file, so no
request reads a file for it. ``apr_cors.erl`` is the same rule in the Erlang router, and the
conformance corpus holds the two together.
"""

from __future__ import annotations

import os

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

ALLOWED_ORIGINS_ENV = "AGORA_ALLOWED_ORIGINS"

#: The methods an unlisted page may still send. None of them spends, and the answer is unreadable.
READS = ("GET", "HEAD", "OPTIONS")

REFUSAL = f"this router does not serve pages from this origin; list it in {ALLOWED_ORIGINS_ENV}"


def allowed_origins() -> frozenset[str]:
    """The listed origins. A trailing slash is dropped, since no browser sends one."""
    listed = os.environ.get(ALLOWED_ORIGINS_ENV, "").split(",")
    return frozenset(filter(None, (item.strip().rstrip("/") for item in listed)))


class CorsMiddleware:
    """Refuses an unlisted page, and lets a listed one read. A body passes through untouched."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request = Headers(scope=scope)
        origin = _header(request, "origin")
        origins = allowed_origins()
        # Even a refusal varies, so a cache never gives a listed page one that lacks permission.
        extra = {"vary": "Origin"} if origins else {}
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
        elif "origin" in request and scope["method"] not in READS:
            refusal = JSONResponse({"detail": REFUSAL}, status_code=403, headers=extra)
            await refusal(scope, receive, send)
            return

        async def send_with_extra(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).update(extra)
            await send(message)

        await self.app(scope, receive, send_with_extra)


def _header(request: Headers, name: str) -> str:
    """A header's value, with repeats joined the way HTTP defines and cowboy does it."""
    return ", ".join(request.getlist(name))
