"""Refusing requests a web page makes.

A browser runs whatever page its user opens, and lets that page send a request to any address the
browser can reach, this trainer included. It hides the answer but not the request, so without a
check any page could start a job. Every request a page makes that is more than a read carries an
``Origin`` header. A caller that is not a page sends none.

There is no list of pages to let through, because the trainer lets no page read its answers.
"""

from __future__ import annotations

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

#: What an unwanted page may still send. Nothing here starts or changes anything on one.
READS = ("GET", "HEAD", "OPTIONS")


class RefusePages:
    """A 403 ahead of every route for a request from a web page that is not a read."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and scope["method"] not in READS
            and "origin" in Headers(scope=scope)
        ):
            refusal = JSONResponse({"detail": "the trainer does not serve web pages"}, 403)
            await refusal(scope, receive, send)
            return
        await self.app(scope, receive, send)
