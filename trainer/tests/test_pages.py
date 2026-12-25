"""A web page can send the trainer a request without asking, so every one but a read is refused."""

from __future__ import annotations

import json
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from agora_trainer.app import BRIDGE_PATH, app, get_runs
from agora_trainer.journal import RunRegistry
from agora_trainer.manifest import AGENT_CARD_PATH, INVOKE_PATH, REGISTER_PATH
from conftest import valid_text_job


@pytest.fixture
def runs() -> Iterator[RunRegistry]:
    registry = RunRegistry()
    app.dependency_overrides[get_runs] = lambda: registry
    yield registry
    app.dependency_overrides.pop(get_runs, None)


@pytest.mark.parametrize("origin", ["http://localhost:5173", "null", ""])
@pytest.mark.parametrize("path", [INVOKE_PATH, REGISTER_PATH, BRIDGE_PATH])
def test_a_page_cannot_start_or_register_anything(
    runs: RunRegistry, path: str, origin: str
) -> None:
    """The request a browser sends without asking first: a simple content type, and an Origin."""
    job = valid_text_job()
    response = TestClient(app).post(
        path, content=json.dumps(job), headers={"Origin": origin, "Content-Type": "text/plain"}
    )
    assert response.status_code == 403
    assert response.json() == {"detail": "the trainer does not serve web pages"}
    assert runs.get(job["job"]) is None


def test_the_same_request_from_anything_else_is_served(runs: RunRegistry) -> None:
    job = valid_text_job()
    assert TestClient(app).post(INVOKE_PATH, json=job).status_code == 200
    assert runs.get(job["job"]) is not None


def test_a_page_may_still_read() -> None:
    response = TestClient(app).get(AGENT_CARD_PATH, headers={"Origin": "http://localhost:5173"})
    assert response.status_code == 200
