"""How a caller finds out what tier sets this router will accept — the card and the doctor.

An operand nobody can discover is an operand nobody uses, and the alternative to discovering
it here is a caller holding restricted data POSTing ``accept_tiers: ["mlx"]`` at a deployment
to see whether it comes back 503. So the declaration is split the way the two questions are,
exactly as the streamed surface's is (``test_stream_discovery.py``):

* the **card** says the operand exists and how it is spelled — both spellings, every token,
  the group aliases, and that an unservable declaration is refused rather than downgraded.
  True of this router wherever it runs, so it is static.
* **``/doctor``** says which of those tokens *this host* can honour, because that is a
  function of which rungs resolved. It also says the one thing an operator can act on and a
  caller cannot see: a local rung bound off-box, which is local in tier and not in boundary.

The last tests are the ones that keep the pair honest: the set ``/doctor`` calls honourable
is the set the route then serves, and the set it calls unconfigured is the one it refuses.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_provider_router.app import TIER_REFUSED_STATUS, app, get_router
from agora_provider_router.backends import Backend
from agora_provider_router.ladder import (
    ACCEPT_TIERS_HEADER,
    ACCEPT_TIERS_KEY,
    ACCEPTABLE_TIERS,
    LOCAL_TIERS,
    MODALITIES,
    OFF_HOST_LOCAL,
    PLACEHOLDER,
    TIER_GROUPS,
)
from agora_provider_router.manifest import KCB_MANIFEST_EXTENSION_URI, capability_manifest
from agora_provider_router.router import Router
from conftest import config_for, recording_transport, router_for

MLX = "http://127.0.0.1:8080/v1"
OLLAMA = "http://127.0.0.1:11434/v1"
OFF_BOX = "http://10.1.2.3:11434/v1"

LOCAL_ONLY = "local-only"

FULL_LADDER = {
    "AGORA_PROVIDER_OPENAI_API_KEY": "sk-not-real",
    "AGORA_PROVIDER_MLX_SERVE_BASE_URL": MLX,
    "AGORA_PROVIDER_OLLAMA_BASE_URL": OLLAMA,
}

PROMPT: dict[str, Any] = {
    "model": "placeholder-text",
    "messages": [{"role": "user", "content": "a local-only fact"}],
    "max_tokens": 32,
}


@pytest.fixture(autouse=True)
def _clean_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def body_of(router: Router) -> dict[str, Any]:
    """The KCB manifest body — the one extension's ``params`` on the AgentCard."""
    card = capability_manifest(router)
    (extension,) = card["capabilities"]["extensions"]
    assert extension["uri"] == KCB_MANIFEST_EXTENSION_URI
    params: dict[str, Any] = extension["params"]
    return params


def doctor_of(router: Router) -> dict[str, Any]:
    app.dependency_overrides[get_router] = lambda: router
    with TestClient(app) as client:
        report: dict[str, Any] = client.get("/doctor").json()
    return report


def declared(router: Router, modality: str = "text") -> dict[str, Any]:
    entry: dict[str, Any] = doctor_of(router)["modalities"][modality][ACCEPT_TIERS_KEY]
    return entry


# --- the card ---------------------------------------------------------------


def test_the_card_declares_the_operand_and_both_its_spellings() -> None:
    assert body_of(router_for())[ACCEPT_TIERS_KEY] == {
        "supported": True,
        "request_key": ACCEPT_TIERS_KEY,
        "header": ACCEPT_TIERS_HEADER,
        "tiers": list(ACCEPTABLE_TIERS),
        "groups": {LOCAL_ONLY: list(LOCAL_TIERS)},
        # The one thing a caller cannot guess and the whole reason the operand is not a
        # preference: a set this host cannot serve earns a refusal, not a hosted rung.
        "unserved": "refused",
    }


def test_the_declared_vocabulary_is_the_vocabulary_the_parser_accepts() -> None:
    # A card that named a token the parser rejects would be an invitation to a 422.
    card = body_of(router_for())[ACCEPT_TIERS_KEY]
    assert card["tiers"] == list(ACCEPTABLE_TIERS)
    assert card["groups"] == {name: list(tiers) for name, tiers in TIER_GROUPS.items()}


def test_it_is_declared_once_for_the_whole_provider_not_per_capability() -> None:
    # Unlike streaming, every capability here honours it — five copies of one fact would be
    # five places for it to drift.
    body = body_of(router_for())
    for capability in body["capabilities"]:
        assert ACCEPT_TIERS_KEY not in capability


def test_the_declaration_is_the_same_wherever_the_router_runs() -> None:
    # The card's half describes the surface, not the host: a keyless router and a fully
    # laddered one declare the same operand, and only `/doctor` differs.
    assert (
        body_of(router_for())[ACCEPT_TIERS_KEY]
        == (body_of(router_for(**FULL_LADDER))[ACCEPT_TIERS_KEY])
    )


# --- the doctor -------------------------------------------------------------


def test_doctor_reports_every_configured_tier_as_honourable() -> None:
    assert declared(router_for(**FULL_LADDER)) == {
        "supported": True,
        "honoured": ["paid", "mlx", "local", PLACEHOLDER],
        "unconfigured": [],
        "groups": {
            LOCAL_ONLY: {"tiers": list(LOCAL_TIERS), "honoured": True, "ready": ["mlx", "local"]}
        },
    }


def test_a_keyless_host_can_honour_only_the_floor() -> None:
    # The zero-spend deployment: no keys, no servers. It answers everything — and can honour
    # exactly one declaration, the one that admits the stand-in.
    assert declared(router_for()) == {
        "supported": True,
        "honoured": [PLACEHOLDER],
        "unconfigured": ["paid", "mlx", "local"],
        "groups": {LOCAL_ONLY: {"tiers": list(LOCAL_TIERS), "honoured": False, "ready": []}},
    }


def test_a_hosted_only_deployment_says_local_only_is_not_honourable() -> None:
    # The Insimul-shaped question, answered before a byte of restricted context is sent.
    report = declared(router_for(AGORA_PROVIDER_OPENAI_API_KEY="sk-not-real"))
    assert report["groups"][LOCAL_ONLY]["honoured"] is False
    assert report["honoured"] == ["paid", PLACEHOLDER]
    assert report["unconfigured"] == ["mlx", "local"]


def test_a_group_is_honourable_when_any_of_its_members_resolved() -> None:
    # The declaration asks to be served *within* the set, not from all of it.
    report = declared(router_for(AGORA_PROVIDER_OLLAMA_BASE_URL=OLLAMA))
    assert report["groups"][LOCAL_ONLY] == {
        "tiers": list(LOCAL_TIERS),
        "honoured": True,
        "ready": ["local"],
    }


def test_the_honoured_set_is_read_off_the_tiers_the_same_report_publishes() -> None:
    # One body cannot contradict itself: "which tiers are configured" and "which
    # declarations can be honoured" are the same list read twice.
    for modality in MODALITIES:
        entry = doctor_of(router_for(**FULL_LADDER))["modalities"][modality]
        ready = [tier["tier"] for tier in entry["tiers"] if tier["status"] == "ready"]
        assert entry[ACCEPT_TIERS_KEY]["honoured"] == ready


def test_every_acceptable_token_is_named_as_honourable_or_as_unconfigured() -> None:
    # A token missing from both lists would be one a caller could declare and get an
    # unexplained refusal for.
    report = declared(router_for(AGORA_PROVIDER_MLX_SERVE_BASE_URL=MLX))
    assert sorted(report["honoured"] + report["unconfigured"]) == sorted(ACCEPTABLE_TIERS)


def test_a_local_rung_bound_off_box_is_caveated_rather_than_silently_counted() -> None:
    # `local-only` names a TIER, not a network. A host in this shape honours the
    # declaration in the tier sense and not in the boundary sense, and the operator who can
    # act on that is the one reading `/doctor`.
    report = declared(router_for(AGORA_PROVIDER_OLLAMA_BASE_URL=OFF_BOX))
    assert report["groups"][LOCAL_ONLY]["honoured"] is True
    assert report["bind"] == {"local": "remote"}
    assert report["caveat"] == OFF_HOST_LOCAL
    assert "local-only" in OFF_HOST_LOCAL and "network" in OFF_HOST_LOCAL


def test_a_loopback_local_rung_carries_no_caveat() -> None:
    report = declared(router_for(AGORA_PROVIDER_OLLAMA_BASE_URL=OLLAMA))
    assert "bind" not in report and "caveat" not in report


def test_the_report_is_per_modality_because_the_ladder_is() -> None:
    # A host may configure a local text rung and nothing for video; a single global answer
    # would be wrong for one of them.
    router = router_for(AGORA_TEXT_LADDER="local", AGORA_PROVIDER_OLLAMA_BASE_URL=OLLAMA)
    modalities = doctor_of(router)["modalities"]
    assert modalities["text"][ACCEPT_TIERS_KEY]["groups"][LOCAL_ONLY]["honoured"] is True
    assert modalities["video"][ACCEPT_TIERS_KEY]["groups"][LOCAL_ONLY]["honoured"] is False


# --- the pair, held together ------------------------------------------------


def answer(router: Router, tiers: str) -> tuple[int, dict[str, Any]]:
    """POST a declaration at the text route and hand back the status and the body."""
    app.dependency_overrides[get_router] = lambda: router
    with TestClient(app) as client:
        response = client.post(
            "/v1/chat/completions", json=dict(PROMPT), headers={ACCEPT_TIERS_HEADER: tiers}
        )
    body: dict[str, Any] = response.json()
    return response.status_code, body


def test_what_doctor_calls_honourable_is_what_the_route_serves() -> None:
    """A prediction nothing checks is a comment. This declares every token and compares.

    The transport is faked so that a *configured* rung answers: what is being held together
    here is the declaration and the configuration, not the router and a local server nobody
    started. An honourable token is served by the tier that was declared; an unconfigured
    one earns the refusal ``/doctor`` predicted, dialing nothing.
    """
    for env in (FULL_LADDER, {"AGORA_PROVIDER_OLLAMA_BASE_URL": OLLAMA}, {}):
        dialed: list[Backend] = []
        router = Router(config_for(**env), recording_transport(dialed))
        report = declared(router)

        for tier in ACCEPTABLE_TIERS:
            status, body = answer(router, tier)
            if tier in report["honoured"]:
                assert status == 200, (tier, body)
                assert body["agora"]["tier"] == tier
            else:
                assert status == TIER_REFUSED_STATUS, (tier, body)
                assert body["detail"]["refusal"] == ACCEPT_TIERS_KEY
                assert body["detail"]["ready"] == report["honoured"]


def test_the_refusal_a_host_predicts_is_the_refusal_it_gives() -> None:
    config = config_for(AGORA_PROVIDER_OPENAI_API_KEY="sk-not-real")
    router = Router(config, recording_transport([]))
    report = declared(router)
    assert report["groups"][LOCAL_ONLY]["honoured"] is False

    status, body = answer(router, LOCAL_ONLY)
    assert status == TIER_REFUSED_STATUS
    assert body["detail"]["ready"] == report["honoured"]
    assert body["detail"]["accept_tiers"] == list(LOCAL_TIERS)
