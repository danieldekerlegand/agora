"""Which pages may call the router. The listed-origin bytes are pinned by the corpus's
``browser`` environment; these are the answers it leaves out."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from agora_provider_router.app import app, get_router
from agora_provider_router.cors import ALLOWED_ORIGINS_ENV, allowed_origins
from conftest import router_for

PAGE = "http://localhost:5173"
PREFLIGHT = {"Origin": PAGE, "Access-Control-Request-Method": "POST"}


@pytest.fixture(autouse=True)
def _clean_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def client(listed: str | None) -> TestClient:
    env = {} if listed is None else {ALLOWED_ORIGINS_ENV: listed}
    app.dependency_overrides[get_router] = lambda: router_for(**env)
    return TestClient(app)


@pytest.mark.parametrize("listed", [None, "", "*", "http://localhost", "https://localhost:5173"])
def test_an_origin_that_is_not_listed_exactly_gets_no_permission(listed: str | None) -> None:
    router = client(listed)
    preflight = router.options("/a2a", headers=PREFLIGHT)
    assert preflight.status_code == 405
    for response in (preflight, router.get("/health", headers={"Origin": PAGE})):
        assert not [name for name in response.headers if name.startswith("access-control-")]


def test_a_stream_reaches_a_listed_page() -> None:
    body = {"messages": [{"role": "user", "content": "hi"}], "stream": True}
    with client(PAGE).stream(
        "POST", "/v1/chat/completions", json=body, headers={"Origin": PAGE}
    ) as response:
        assert response.headers["access-control-allow-origin"] == PAGE
        assert list(response.iter_lines())[-2:] == ["data: [DONE]", ""]


def test_the_list_is_split_and_trimmed() -> None:
    assert allowed_origins({ALLOWED_ORIGINS_ENV: f" {PAGE}/ ,, https://a.example"}) == {
        PAGE,
        "https://a.example",
    }
