"""A request declares the tiers it will accept, and is refused honestly when none fit.

The ceiling bounds what a request may *spend*. It says nothing about where the computation
happens, and a caller holding restricted data needs the second thing: "this call may not
leave the host". Before ``accept_tiers`` the only per-request lever was a zero
``budget_units``, which lands on the free placeholder — a deterministic stand-in, not a
model running here. This file holds the operand to the four things that makes it a contract
rather than a coincidence: it selects, it refuses, it composes with the ceiling, and it
shows up in the report.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from agora_provider_router.app import TIER_REFUSED_STATUS, app, get_router
from agora_provider_router.backends import Backend
from agora_provider_router.cost import BUDGET_HEADER
from agora_provider_router.ladder import (
    ACCEPT_TIERS_HEADER,
    ACCEPT_TIERS_KEY,
    ACCEPTABLE_TIERS,
    LOCAL_TIERS,
    PLACEHOLDER,
    TIERS,
    parse_accept_tiers,
    take_accept_tiers,
)
from agora_provider_router.router import Router, TierRefusal
from conftest import config_for, recording_transport, run

MLX = "http://localhost:8080/v1"
OLLAMA = "http://localhost:11434/v1"

#: Every tier configured, so a test that narrows the set is narrowing something real.
FULL_LADDER = {
    "AGORA_PROVIDER_OPENAI_API_KEY": "sk-live",
    "AGORA_PROVIDER_MLX_SERVE_BASE_URL": MLX,
    "AGORA_PROVIDER_OLLAMA_BASE_URL": OLLAMA,
}

#: A paid tier and nothing else — the host an Insimul-shaped caller must be refused by.
HOSTED_ONLY = {"AGORA_PROVIDER_OPENAI_API_KEY": "sk-live"}

PROMPT: dict[str, Any] = {"messages": [{"role": "user", "content": "a local-only fact"}]}


# --- the operand ----------------------------------------------------------------------


class TestTheDeclaration:
    def test_every_tier_token_is_nameable_including_the_placeholder(self) -> None:
        # On the env side naming the placeholder is redundant; on the request side it is the
        # whole question, because a set that omits it refuses the stand-in.
        assert list(ACCEPTABLE_TIERS) == [*TIERS, PLACEHOLDER]
        for tier in ACCEPTABLE_TIERS:
            assert parse_accept_tiers(tier) == (tier,)

    def test_a_set_is_spelled_as_a_list_or_as_a_comma_separated_string(self) -> None:
        assert parse_accept_tiers("mlx,local") == ("mlx", "local")
        assert parse_accept_tiers(" MLX , local ") == ("mlx", "local")
        assert parse_accept_tiers(["mlx", "local"]) == ("mlx", "local")

    def test_local_only_names_the_on_host_tiers_and_not_the_placeholder(self) -> None:
        assert parse_accept_tiers("local-only") == LOCAL_TIERS
        assert PLACEHOLDER not in LOCAL_TIERS

    def test_duplicates_and_overlapping_groups_collapse_in_declared_order(self) -> None:
        assert parse_accept_tiers("local,local-only") == ("local", "mlx")
        assert parse_accept_tiers("local-only,mlx") == LOCAL_TIERS

    def test_an_unknown_token_is_refused_rather_than_dropped(self) -> None:
        # Dropping it would quietly widen the set the request thought it had narrowed.
        with pytest.raises(ValueError, match="unknown tier 'gpu'"):
            parse_accept_tiers("mlx,gpu")
        with pytest.raises(ValueError, match="must name tiers as strings"):
            parse_accept_tiers(["mlx", 7])
        with pytest.raises(ValueError, match="must be a tier name"):
            parse_accept_tiers(7)

    def test_a_declaration_that_names_nothing_is_an_error_not_an_absent_one(self) -> None:
        # The fail-open reading of an empty header is the one that removes the constraint.
        for empty in ("", "   ", ",,", cast(list[str], [])):
            with pytest.raises(ValueError, match="must name at least one tier"):
                parse_accept_tiers(empty)
        assert parse_accept_tiers(None) is None

    def test_the_key_is_stripped_off_the_body_it_never_reaches_a_provider(self) -> None:
        body, declared = take_accept_tiers({"messages": [], ACCEPT_TIERS_KEY: "local-only"})
        assert declared == LOCAL_TIERS
        assert body == {"messages": []}


# --- selection ------------------------------------------------------------------------


class TestTheLadderSelectsOnlyWithinIt:
    def test_a_local_only_request_never_dials_the_configured_paid_tier(self) -> None:
        dialed: list[Backend] = []
        router = Router(config_for(**FULL_LADDER), recording_transport(dialed))

        completion = run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "local-only"}))

        assert completion.tier == "mlx"
        assert [b.tier for b in dialed] == ["mlx"]
        # Passed over undialed, with the declaration as the reason — not silently missing.
        (paid,) = [a for a in completion.attempts if a.tier == "paid"]
        assert paid.dialed is False
        assert "outside the tier set this request declared (mlx, local)" in (paid.reason or "")

    def test_the_declaration_narrows_but_does_not_reorder(self) -> None:
        # ``local`` is named first and still runs second: the ladder decides the order,
        # the declaration only decides the membership.
        dialed: list[Backend] = []
        router = Router(config_for(**FULL_LADDER), recording_transport(dialed, fail={"mlx"}))

        completion = run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "local,mlx"}))

        assert completion.tier == "local"
        assert [b.tier for b in dialed] == ["mlx", "local"]
        assert completion.accept_tiers == ("local", "mlx")

    def test_the_header_form_declares_the_same_thing_and_the_body_wins(self) -> None:
        router = Router(config_for(**FULL_LADDER), recording_transport([]))
        by_header = run(router.complete("text", dict(PROMPT), accept_tiers="local-only"))
        assert by_header.tier == "mlx"

        both = run(
            router.complete(
                "text", {**PROMPT, ACCEPT_TIERS_KEY: PLACEHOLDER}, accept_tiers="local-only"
            )
        )
        assert both.tier == PLACEHOLDER


# --- refusal --------------------------------------------------------------------------


class TestAnUnservableDeclarationIsRefused:
    def test_a_host_with_no_local_tier_refuses_rather_than_answering_hosted(self) -> None:
        dialed: list[Backend] = []
        router = Router(config_for(**HOSTED_ONLY), recording_transport(dialed))

        with pytest.raises(TierRefusal) as refused:
            run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "local-only"}))

        assert dialed == []
        assert refused.value.declared == LOCAL_TIERS
        assert refused.value.configured == ("paid", PLACEHOLDER)

    def test_the_refusal_names_the_declared_set_and_what_is_configured(self) -> None:
        router = Router(config_for(**HOSTED_ONLY), recording_transport([]))
        with pytest.raises(TierRefusal) as refused:
            run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "local-only"}))

        message = refused.value.message()
        assert "mlx, local" in message
        assert "paid (ready)" in message
        assert "mlx (unconfigured)" in message and "local (unconfigured)" in message
        assert "placeholder (ready)" in message
        # And says the thing this operand exists to say.
        assert "not a privacy control" in message

        report = refused.value.describe()
        assert report["refusal"] == ACCEPT_TIERS_KEY
        assert report["accept_tiers"] == list(LOCAL_TIERS)
        assert report["ready"] == ["paid", PLACEHOLDER]
        configured = cast(list[dict[str, Any]], report["configured"])
        assert [entry["tier"] for entry in configured] == ["paid", "mlx", "local", PLACEHOLDER]

    def test_it_is_never_quietly_answered_by_the_placeholder(self) -> None:
        # The zero-spend floor answers everything else. It does not answer this, because
        # the caller said it would not take a tier outside the set, and the floor is one.
        router = Router(config_for(), recording_transport([]))
        with pytest.raises(TierRefusal):
            run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "local-only"}))

    def test_a_declaration_that_admits_the_placeholder_is_served_by_it(self) -> None:
        router = Router(config_for(), recording_transport([]))
        completion = run(
            router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: f"local-only,{PLACEHOLDER}"})
        )
        assert completion.tier == PLACEHOLDER

    def test_a_request_declaring_nothing_still_never_raises(self) -> None:
        router = Router(config_for(), recording_transport([]))
        assert run(router.complete("text", dict(PROMPT))).tier == PLACEHOLDER


# --- composition with the ceiling -------------------------------------------------------


class TestItComposesWithTheBudgetCeiling:
    """Both are honoured and the tighter wins — one case per corner of the square."""

    def test_neither_declared_walks_the_whole_ladder(self) -> None:
        dialed: list[Backend] = []
        router = Router(config_for(**FULL_LADDER), recording_transport(dialed))
        completion = run(router.complete("text", dict(PROMPT)))
        assert completion.tier == "paid"
        assert completion.accept_tiers is None
        assert completion.cost()["budget_units"] is None

    def test_a_ceiling_alone_still_falls_through_to_the_free_floor(self) -> None:
        dialed: list[Backend] = []
        router = Router(config_for(**HOSTED_ONLY), recording_transport(dialed))
        completion = run(router.complete("text", dict(PROMPT), budget_units=0))
        # Unchanged behaviour: a zero budget lands on the placeholder, which is precisely
        # why it was never a boundary declaration.
        assert completion.tier == PLACEHOLDER
        assert dialed == []

    def test_a_tier_set_alone_ignores_price_within_the_set(self) -> None:
        dialed: list[Backend] = []
        router = Router(config_for(**FULL_LADDER), recording_transport(dialed))
        completion = run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "paid"}))
        assert completion.tier == "paid"
        assert [b.tier for b in dialed] == ["paid"]

    def test_the_ceiling_still_binds_inside_a_declared_set(self) -> None:
        # Tighter constraint wins: the set admits paid, the ceiling refuses it undialed,
        # and the walk continues to the next ACCEPTABLE rung rather than the next rung.
        dialed: list[Backend] = []
        router = Router(config_for(**FULL_LADDER), recording_transport(dialed))
        completion = run(
            router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "paid,mlx"}, budget_units=0)
        )
        assert completion.tier == "mlx"
        assert [b.tier for b in dialed] == ["mlx"]
        (paid,) = [a for a in completion.attempts if a.tier == "paid"]
        assert paid.dialed is False and "ceiling" in (paid.reason or "")

    def test_the_declaration_still_binds_under_a_ceiling_the_placeholder_would_satisfy(
        self,
    ) -> None:
        # The empty intersection: the set admits only paid, the ceiling forbids paid. The
        # free floor would satisfy the ceiling and is outside the set, so this is a refusal
        # rather than a 200 — the two constraints are honoured together or not at all.
        router = Router(config_for(**FULL_LADDER), recording_transport([]))
        with pytest.raises(TierRefusal) as refused:
            run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "paid"}, budget_units=0))
        # The report still carries WHY paid was passed over, so "no rung" is not a dead end.
        attempts = refused.value.describe()["attempts"]
        assert isinstance(attempts, list)
        assert any("ceiling" in str(a.get("reason")) for a in attempts)

    def test_a_local_only_request_is_free_so_a_zero_ceiling_changes_nothing(self) -> None:
        # The combination Insimul actually sends: no spend, and no egress.
        dialed: list[Backend] = []
        router = Router(config_for(**FULL_LADDER), recording_transport(dialed))
        completion = run(
            router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "local-only"}, budget_units=0)
        )
        assert completion.tier == "mlx"
        assert completion.actual.units == 0.0

    def test_a_budget_id_accumulates_exactly_as_it_did(self) -> None:
        router = Router(config_for(**FULL_LADDER), recording_transport([]))
        for _ in range(2):
            completion = run(
                router.complete(
                    "text",
                    {**PROMPT, ACCEPT_TIERS_KEY: "local-only"},
                    budget_units=1000,
                    budget_id="insimul-world",
                )
            )
        assert completion.budget is not None
        assert completion.budget.completed == 2
        assert completion.budget.outcome == "within"


# --- the report -------------------------------------------------------------------------


class TestTheRoutingReportNamesIt:
    def test_the_declared_set_rides_beside_the_tier_that_answered(self) -> None:
        router = Router(config_for(**FULL_LADDER), recording_transport([]))
        report = run(router.complete("text", {**PROMPT, ACCEPT_TIERS_KEY: "local-only"})).routing()
        assert report["tier"] == "mlx"
        assert report["accept_tiers"] == ["mlx", "local"]

    def test_a_request_that_declared_none_reports_none(self) -> None:
        router = Router(config_for(**FULL_LADDER), recording_transport([]))
        report = run(router.complete("text", dict(PROMPT))).routing()
        assert ACCEPT_TIERS_KEY not in report


# --- the HTTP surface ---------------------------------------------------------------------


@pytest.fixture(autouse=True)
def _clean_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def client_for(router: Router) -> TestClient:
    app.dependency_overrides[get_router] = lambda: router
    return TestClient(app)


class TestOverHttp:
    def test_the_header_declares_the_set_and_the_body_reports_it(self) -> None:
        dialed: list[Backend] = []
        client = client_for(Router(config_for(**FULL_LADDER), recording_transport(dialed)))
        answer = client.post(
            "/v1/chat/completions", json=dict(PROMPT), headers={ACCEPT_TIERS_HEADER: "local-only"}
        )
        assert answer.status_code == 200
        assert answer.headers["X-Agora-Tier"] == "mlx"
        assert answer.json()["agora"]["accept_tiers"] == ["mlx", "local"]
        assert [b.tier for b in dialed] == ["mlx"]

    def test_an_unservable_declaration_is_refused_not_downgraded(self) -> None:
        dialed: list[Backend] = []
        client = client_for(Router(config_for(**HOSTED_ONLY), recording_transport(dialed)))
        answer = client.post(
            "/v1/chat/completions", json=dict(PROMPT), headers={ACCEPT_TIERS_HEADER: "local-only"}
        )
        assert answer.status_code == TIER_REFUSED_STATUS
        detail = answer.json()["detail"]
        assert detail["accept_tiers"] == ["mlx", "local"]
        assert detail["ready"] == ["paid", PLACEHOLDER]
        assert "mlx, local" in detail["message"]
        assert dialed == []

    def test_the_body_key_works_on_every_modality_route(self) -> None:
        client = client_for(Router(config_for(**HOSTED_ONLY), recording_transport([])))
        for route in (
            "/v1/images/generations",
            "/v1/audio/speech",
            "/v1/audio/music-generations",
            "/v1/video/generations",
        ):
            answer = client.post(route, json={"prompt": "x", ACCEPT_TIERS_KEY: "local-only"})
            assert answer.status_code == TIER_REFUSED_STATUS, route

    def test_a_malformed_declaration_is_a_422_like_a_malformed_ceiling(self) -> None:
        client = client_for(Router(config_for(**FULL_LADDER), recording_transport([])))
        answer = client.post(
            "/v1/chat/completions", json=dict(PROMPT), headers={ACCEPT_TIERS_HEADER: "gpu"}
        )
        assert answer.status_code == 422
        assert "unknown tier 'gpu'" in answer.json()["detail"]

    def test_a_streamed_request_is_refused_before_the_first_byte(self) -> None:
        client = client_for(Router(config_for(**HOSTED_ONLY), recording_transport([])))
        answer = client.post(
            "/v1/chat/completions",
            json={**PROMPT, "stream": True},
            headers={ACCEPT_TIERS_HEADER: "local-only"},
        )
        assert answer.status_code == TIER_REFUSED_STATUS
        assert "text/event-stream" not in answer.headers.get("content-type", "")

    def test_a_streamed_request_within_the_set_is_still_a_stream(self) -> None:
        client = client_for(Router(config_for(**FULL_LADDER), recording_transport([])))
        answer = client.post(
            "/v1/chat/completions",
            json={**PROMPT, "stream": True},
            headers={ACCEPT_TIERS_HEADER: "local-only"},
        )
        assert answer.status_code == 200
        assert answer.headers["X-Agora-Tier"] == "mlx"

    def test_it_composes_with_the_budget_header_over_the_wire(self) -> None:
        client = client_for(Router(config_for(**FULL_LADDER), recording_transport([])))
        answer = client.post(
            "/v1/chat/completions",
            json=dict(PROMPT),
            headers={ACCEPT_TIERS_HEADER: "paid", BUDGET_HEADER: "0"},
        )
        assert answer.status_code == TIER_REFUSED_STATUS


class TestOverTheInvokeTransports:
    def test_mcp_refuses_as_a_tool_error_carrying_the_report(self) -> None:
        client = client_for(Router(config_for(**HOSTED_ONLY), recording_transport([])))
        answer = client.post(
            "/mcp",
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {
                    "name": "generate.text",
                    "arguments": {"prompt": "a local-only fact", ACCEPT_TIERS_KEY: "local-only"},
                },
            },
        )
        assert answer.status_code == 200
        outcome = answer.json()["result"]
        assert outcome["isError"] is True
        assert "mlx, local" in outcome["content"][0]["text"]
        (report,) = outcome["_meta"].values()
        assert report["accept_tiers"] == ["mlx", "local"]

    def test_mcp_reads_the_transport_header_too(self) -> None:
        client = client_for(Router(config_for(**FULL_LADDER), recording_transport([])))
        answer = client.post(
            "/mcp",
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {"name": "generate.text", "arguments": {"prompt": "hello"}},
            },
            headers={ACCEPT_TIERS_HEADER: "local-only"},
        )
        (report,) = answer.json()["result"]["_meta"].values()
        assert report["tier"] == "mlx"
        assert report["accept_tiers"] == ["mlx", "local"]

    def test_a2a_refuses_as_a_rejected_task_not_a_failed_one(self) -> None:
        client = client_for(Router(config_for(**HOSTED_ONLY), recording_transport([])))
        answer = client.post(
            "/a2a",
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "message/send",
                "params": {
                    "message": {
                        "role": "user",
                        "parts": [{"kind": "text", "text": "a local-only fact"}],
                        "messageId": "m-1",
                        "kind": "message",
                        "metadata": {ACCEPT_TIERS_HEADER: "local-only"},
                    }
                },
            },
        )
        assert answer.status_code == 200
        task = answer.json()["result"]
        assert task["status"]["state"] == "rejected"
        assert "mlx, local" in task["status"]["message"]["parts"][0]["text"]
        assert task["metadata"]["agora"]["accept_tiers"] == ["mlx", "local"]

    def test_a2a_serves_a_declaration_it_can_honour(self) -> None:
        client = client_for(Router(config_for(**FULL_LADDER), recording_transport([])))
        answer = client.post(
            "/a2a",
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "message/send",
                "params": {
                    "message": {
                        "role": "user",
                        "parts": [{"kind": "text", "text": "hello"}],
                        "messageId": "m-1",
                        "kind": "message",
                        "metadata": {ACCEPT_TIERS_KEY: ["mlx"]},
                    }
                },
            },
        )
        task = answer.json()["result"]
        assert task["status"]["state"] == "completed"
        assert task["metadata"]["agora"]["accept_tiers"] == ["mlx"]
