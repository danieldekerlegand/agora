"""Which pages may use the router. A listed page's answers are pinned to exact bytes by the
corpus's ``browser`` environment; these are the cases it leaves out."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from agora_provider_router.app import app, get_router
from agora_provider_router.cors import ALLOWED_ORIGINS_ENV, allowed_origins
from agora_provider_router.router import Router
from conftest import router_for

PAGE = "http://localhost:5173"
PREFLIGHT = {"Origin": PAGE, "Access-Control-Request-Method": "POST"}


@pytest.fixture
def client() -> Iterator[TestClient]:
    app.dependency_overrides[get_router] = lambda: router_for()
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.mark.parametrize("listed", ["", "*", "http://localhost", "https://localhost:5173"])
def test_an_origin_that_is_not_listed_exactly_gets_no_permission(
    listed: str, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(ALLOWED_ORIGINS_ENV, listed)
    preflight = client.options("/a2a", headers=PREFLIGHT)
    assert preflight.status_code == 405
    for response in (preflight, client.get("/health", headers={"Origin": PAGE})):
        assert not [name for name in response.headers if name.startswith("access-control-")]
        assert ("vary" in response.headers) == bool(listed)


@pytest.mark.parametrize("path", ["/a2a", "/mcp", "/v1/chat/completions", "/v1/video/generations"])
def test_an_unlisted_page_cannot_make_a_configured_router_dial(
    path: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The request a browser sends without asking first: a simple content type, and an Origin."""
    monkeypatch.delenv(ALLOWED_ORIGINS_ENV, raising=False)

    def no_router() -> Router:
        raise AssertionError("the request reached a route")

    app.dependency_overrides[get_router] = no_router
    try:
        response = TestClient(app).post(
            path, content="{}", headers={"Origin": PAGE, "Content-Type": "text/plain"}
        )
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 403
    assert ALLOWED_ORIGINS_ENV in response.json()["detail"]


def test_a_repeated_origin_is_not_the_listed_one(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(ALLOWED_ORIGINS_ENV, PAGE)
    twice = [("Origin", PAGE), ("Origin", "https://other.example")]
    assert "access-control-allow-origin" not in client.get("/health", headers=twice).headers


def test_repeated_requested_headers_are_all_allowed(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(ALLOWED_ORIGINS_ENV, PAGE)
    asked = [("Access-Control-Request-Headers", name) for name in ("a", "b")]
    preflight = client.options("/a2a", headers=[*PREFLIGHT.items(), *asked])
    assert preflight.headers["access-control-allow-headers"] == "a, b"


def test_a_stream_reaches_a_listed_page(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(ALLOWED_ORIGINS_ENV, PAGE)
    body = {"messages": [{"role": "user", "content": "hi"}], "stream": True}
    with client.stream(
        "POST", "/v1/chat/completions", json=body, headers={"Origin": PAGE}
    ) as response:
        assert response.headers["access-control-allow-origin"] == PAGE
        assert list(response.iter_lines())[-2:] == ["data: [DONE]", ""]


def test_the_list_is_split_and_trimmed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ALLOWED_ORIGINS_ENV, f" {PAGE}/ ,, https://a.example")
    assert allowed_origins() == {PAGE, "https://a.example"}
