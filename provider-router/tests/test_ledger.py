"""The spend ledger: one ceiling, enforced across calls and across providers.

``test_budget.py`` holds the per-request gate — a ceiling forces the ladder down on *this*
request. These are the other half: the same ceiling declared against a ``budget_id`` bounds
the running total, so the fourth call cannot spend what the first three already did.

The load-bearing assertion is the same one as next door and for the same reason: ``calls``
is the list of backends the transport was actually handed. "No further paid call is made"
means *not contacted*, not "did not win" — the spend happens at the connection.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_provider_router.app import app, get_router
from agora_provider_router.backends import Backend
from agora_provider_router.budget import (
    BUDGET_ID_HEADER,
    BUDGET_ID_KEY,
    Ledger,
    parse_budget_id,
    take_budget_id,
)
from agora_provider_router.cost import BUDGET_KEY, project
from agora_provider_router.mcp import META_ROUTING_KEY
from agora_provider_router.router import Completion, Router
from conftest import config_for, recording_transport, run

#: A paid text tier, and a second paid vendor priced well under it so a budget can be walked
#: across both. ``AGORA_PRICE_TEXT_GROQ`` makes groq the cheaper text rung, which is what the
#: ranker prefers under a ceiling (KCB §3); image has no groq, so it lands on openai.
TWO_VENDORS: dict[str, str] = {
    "OPENAI_API_KEY": "sk-test",
    "GROQ_API_KEY": "gk-test",
    "AGORA_PRICE_TEXT_GROQ": "0.0001",
}

PROMPT: dict[str, Any] = {"messages": [{"role": "user", "content": "hi"}], "max_tokens": 1000}
IMAGE: dict[str, Any] = {"prompt": "a commons", "n": 1}

#: What one of each costs on the rung it will land on, so the tests state ceilings relative
#: to the price table rather than hardcoding figures that move when a rate is corrected.
TEXT_UNITS = project("text", "groq", PROMPT, TWO_VENDORS).units
IMAGE_UNITS = project("image", "openai", IMAGE).units
#: The head of the text ladder, which is where a dispatch with no ceiling to rank on lands.
OPENAI_TEXT_UNITS = project("text", "openai", PROMPT).units


def router_with(calls: list[Backend], **env: str) -> Router:
    """A router on ``env`` with its own empty ledger, recording every backend dialed."""
    return Router(config_for(**env), recording_transport(calls), ledger=Ledger())


def dispatch(
    router: Router,
    modality: str = "text",
    payload: dict[str, Any] | None = None,
    *,
    budget: str = "run-1",
    ceiling: float | None = None,
) -> Completion:
    """One dispatch under ``budget``, with the ceiling and the id in the body."""
    body = dict(payload if payload is not None else PROMPT)
    body[BUDGET_ID_KEY] = budget
    if ceiling is not None:
        body[BUDGET_KEY] = ceiling
    return run(router.complete(modality, body))


class TestTheCeilingHoldsAcrossCalls:
    def test_a_caller_driven_past_its_ceiling_makes_no_further_paid_call(self) -> None:
        """The story's assertion: five dispatches, a ceiling that affords two."""
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        ceiling = TEXT_UNITS * 2.5
        completions = [dispatch(router, ceiling=ceiling) for _ in range(5)]

        paid = [c.provider for c in calls]
        assert paid == ["groq", "groq"], "the third dispatch must not reach a paid vendor at all"
        tiers = [c.tier for c in completions]
        assert tiers == ["paid", "paid", "placeholder", "placeholder", "placeholder"]

    def test_the_same_ceiling_without_an_id_never_runs_out(self) -> None:
        """The counterfactual: drop the id and the ceiling is granted afresh every call."""
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        for _ in range(5):
            run(router.complete("text", {**PROMPT, BUDGET_KEY: TEXT_UNITS * 2.5}))
        assert [c.provider for c in calls] == ["groq"] * 5

    def test_spend_on_one_provider_bounds_a_call_to_another(self) -> None:
        """ "Across providers" is the point: the router is the only thing that sees both."""
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        ceiling = TEXT_UNITS + IMAGE_UNITS * 1.5

        text = dispatch(router, "text", PROMPT, ceiling=ceiling)
        first_image = dispatch(router, "image", IMAGE, ceiling=ceiling)
        second_image = dispatch(router, "image", IMAGE, ceiling=ceiling)

        assert (text.backend.provider, first_image.backend.provider) == ("groq", "openai")
        assert [c.provider for c in calls] == ["groq", "openai"]
        assert second_image.tier == "placeholder"
        # The text call is why: without it the second image would still have fitted.
        assert second_image.budget is not None
        assert second_image.budget.spent_units == pytest.approx(TEXT_UNITS + IMAGE_UNITS)

    def test_a_second_budget_is_a_second_ceiling(self) -> None:
        """Ids are separate ledgers; exhausting one does not touch another."""
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        ceiling = TEXT_UNITS * 1.5
        dispatch(router, budget="run-a", ceiling=ceiling)
        dispatch(router, budget="run-a", ceiling=ceiling)
        fresh = dispatch(router, budget="run-b", ceiling=ceiling)
        assert fresh.tier == "paid"
        assert [c.provider for c in calls] == ["groq", "groq"]

    def test_a_ceiling_cannot_be_widened_by_declaring_a_bigger_one(self) -> None:
        """KFT §7's rule: an already-declared ceiling is not raised by the next request."""
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        dispatch(router, ceiling=TEXT_UNITS * 1.5)
        widened = dispatch(router, ceiling=TEXT_UNITS * 100)
        assert widened.tier == "placeholder", "the tightest ceiling ever declared still binds"
        assert [c.provider for c in calls] == ["groq"]

    def test_an_id_with_no_ceiling_constrains_nothing(self) -> None:
        """A label on its own is somewhere to accumulate, not a limit.

        With no ceiling the ladder's declared order is the whole story — nothing is ranked
        on price — so this lands on the head of the paid tier rather than on the cheapest
        rung the other tests steer it to.
        """
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        for _ in range(3):
            dispatch(router)
        assert [c.provider for c in calls] == ["openai"] * 3
        outcome = dispatch(router).budget
        assert outcome is not None
        assert (outcome.ceiling, outcome.exhausted) == (None, False)
        assert outcome.spent_units == pytest.approx(OPENAI_TEXT_UNITS * 4)


class TestExhaustionIsAnOutcome:
    def test_the_exhausted_dispatch_completes_rather_than_failing(self) -> None:
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        dispatch(router, ceiling=TEXT_UNITS)
        spent = dispatch(router, ceiling=TEXT_UNITS)
        assert spent.response, "an exhausted budget still answers — on the free tier"
        assert spent.tier == "placeholder"

    def test_the_report_names_what_was_spent_and_what_completed(self) -> None:
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        dispatch(router, ceiling=TEXT_UNITS)
        report = dispatch(router, ceiling=TEXT_UNITS).routing()["budget"]
        assert isinstance(report, dict)
        assert report["outcome"] == "exhausted"
        assert report["exhausted"] is True
        assert report["budget_id"] == "run-1"
        assert report["spent_units"] == pytest.approx(TEXT_UNITS)
        assert report["remaining_units"] == pytest.approx(0.0)
        assert report["completed"] == 2
        # cuneiform/361's fifth criterion: the figure is IN the sentence.
        message = report["message"]
        assert isinstance(message, str)
        assert f"{TEXT_UNITS:g}" in message and "of" in message
        assert "2 completed dispatches" in message

    def test_a_budget_still_within_its_ceiling_reports_what_is_left(self) -> None:
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        outcome = dispatch(router, ceiling=TEXT_UNITS * 10).budget
        assert outcome is not None
        assert outcome.outcome == "within"
        assert outcome.remaining_units == pytest.approx(TEXT_UNITS * 9)
        assert "remaining" in outcome.message()

    def test_the_refusal_names_the_budget_rather_than_a_bare_zero(self) -> None:
        calls: list[Backend] = []
        router = router_with(calls, **TWO_VENDORS)
        dispatch(router, ceiling=TEXT_UNITS)
        exhausted = dispatch(router, ceiling=TEXT_UNITS)
        refused = [a for a in exhausted.attempts if not a.ok and not a.dialed and a.projected]
        assert refused, "the paid rung was refused, undialed"
        assert "budget 'run-1'" in (refused[0].reason or "")
        assert "remaining" in (refused[0].reason or "")

    def test_a_request_with_no_budget_id_reports_no_budget_block(self) -> None:
        """The unbudgeted surface is exactly what it was before the ledger existed."""
        router = router_with([], **TWO_VENDORS)
        routing = run(router.complete("text", dict(PROMPT))).routing()
        assert "budget" not in routing


class TestTheLedger:
    def test_the_tightest_declared_ceiling_binds(self) -> None:
        ledger = Ledger()
        assert ledger.declare("b", 100.0) == 100.0
        assert ledger.declare("b", 500.0) == 100.0
        assert ledger.declare("b", 10.0) == 10.0

    def test_a_reservation_is_visible_to_a_concurrent_dispatch(self) -> None:
        """The window the reservation closes: read-spend, dial, write-spend."""
        ledger = Ledger()
        ledger.declare("b", 100.0)
        held = ledger.reserve("b", 80.0)
        assert ledger.remaining("b") == pytest.approx(20.0)
        ledger.release("b", held)
        assert ledger.remaining("b") == pytest.approx(100.0)

    def test_settling_replaces_the_reservation_with_the_actual_cost(self) -> None:
        ledger = Ledger()
        ledger.declare("b", 100.0)
        ledger.settle("b", ledger.reserve("b", 80.0), 42.0)
        outcome = ledger.outcome("b")
        assert (outcome.spent_units, outcome.completed) == (42.0, 1)
        assert outcome.remaining_units == pytest.approx(58.0)

    def test_a_dialed_rung_that_did_not_answer_is_charged_but_not_counted(self) -> None:
        """It was contacted, so it may well have billed — and it did not complete."""
        ledger = Ledger()
        ledger.declare("b", 100.0)
        ledger.charge("b", ledger.reserve("b", 30.0), 30.0)
        outcome = ledger.outcome("b")
        assert (outcome.spent_units, outcome.completed) == (30.0, 0)

    def test_an_untracked_budget_may_not_spend(self) -> None:
        """Fail-closed at capacity: a budget the ledger cannot keep, it cannot bound."""
        ledger = Ledger(capacity=1)
        ledger.declare("first", 100.0)
        assert ledger.declare("second", 100.0) == 0.0
        assert ledger.tracked("second") is False
        assert ledger.remaining("second") == 0.0
        outcome = ledger.outcome("second")
        assert (outcome.untracked, outcome.exhausted) == (True, True)
        assert "not tracked" in outcome.message()

    def test_a_full_ledger_costs_the_caller_nothing(self) -> None:
        """The fail-closed case is free, which is what makes filling the table pointless."""
        calls: list[Backend] = []
        router = Router(config_for(**TWO_VENDORS), recording_transport(calls), ledger=Ledger(0))
        completion = dispatch(router, ceiling=TEXT_UNITS * 100)
        assert (completion.tier, calls) == ("placeholder", [])

    def test_forgetting_a_budget_starts_it_over(self) -> None:
        ledger = Ledger()
        ledger.declare("b", 100.0)
        ledger.settle("b", 0.0, 100.0)
        assert ledger.outcome("b").exhausted is True
        ledger.forget("b")
        assert ledger.declare("b", 100.0) == 100.0
        assert ledger.outcome("b").spent_units == 0.0


class TestTheOperand:
    def test_the_id_is_split_off_the_body(self) -> None:
        body, budget = take_budget_id({"model": "m", BUDGET_ID_KEY: "run-9"})
        assert (body, budget) == ({"model": "m"}, "run-9")

    def test_a_body_with_no_id_is_unchanged(self) -> None:
        body, budget = take_budget_id({"model": "m"})
        assert (body, budget) == ({"model": "m"}, None)

    @pytest.mark.parametrize("raw", [7, {"id": "x"}, ["x"], True])
    def test_an_unreadable_id_is_refused_rather_than_ignored(self, raw: Any) -> None:
        with pytest.raises(ValueError, match=BUDGET_ID_KEY):
            parse_budget_id(raw)

    def test_an_over_long_id_is_refused(self) -> None:
        with pytest.raises(ValueError, match="at most"):
            parse_budget_id("x" * 129)

    @pytest.mark.parametrize("raw", [None, "", "   "])
    def test_an_absent_id_reads_as_no_budget(self, raw: str | None) -> None:
        assert parse_budget_id(raw) is None


class TestTheHttpSurface:
    def setup_method(self) -> None:
        self.calls: list[Backend] = []
        self.router = router_with(self.calls, **TWO_VENDORS)
        app.dependency_overrides[get_router] = lambda: self.router
        self.client = TestClient(app)

    def teardown_method(self) -> None:
        app.dependency_overrides.clear()

    #: Room for exactly two paid text calls, so the first is within and the second spends
    #: the budget to the unit.
    CEILING = TEXT_UNITS * 2

    def _post(self) -> dict[str, Any]:
        response = self.client.post(
            "/v1/chat/completions",
            json=PROMPT,
            headers={
                BUDGET_ID_HEADER: "run-http",
                "X-Agora-Budget-Units": f"{self.CEILING:.10g}",
            },
        )
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body

    def test_the_header_carries_the_budget_and_the_ceiling_accumulates(self) -> None:
        first = self._post()
        assert first["agora"]["budget"]["outcome"] == "within"
        second = self._post()
        assert second["agora"]["budget"]["outcome"] == "exhausted"
        third = self._post()
        assert third["agora"]["tier"] == "placeholder"
        assert [c.provider for c in self.calls] == ["groq", "groq"]

    def test_an_exhausted_budget_is_a_200_and_not_an_error(self) -> None:
        for _ in range(3):
            answered = self._post()
        assert answered["agora"]["budget"]["exhausted"] is True
        assert answered["agora"]["tier"] == "placeholder"
        assert "error" not in answered

    def test_an_unreadable_body_id_is_a_422(self) -> None:
        response = self.client.post("/v1/chat/completions", json={**PROMPT, BUDGET_ID_KEY: 17})
        assert response.status_code == 422

    def test_the_a2a_surface_reads_the_budget_from_message_metadata(self) -> None:
        def send() -> dict[str, Any]:
            answer = self.client.post(
                "/a2a",
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "message/send",
                    "params": {
                        "message": {
                            "role": "user",
                            "parts": [{"kind": "text", "text": "hi"}],
                            "metadata": {
                                BUDGET_ID_HEADER: "run-a2a",
                                "budget_units": TEXT_UNITS,
                            },
                        }
                    },
                },
            )
            assert answer.status_code == 200, answer.text
            body: dict[str, Any] = answer.json()
            report: dict[str, Any] = body["result"]["metadata"]["agora"]
            return report

        assert send()["budget"]["budget_id"] == "run-a2a"
        assert send()["budget"]["completed"] == 2, "the second message spends the same budget"

    def test_the_mcp_surface_reads_the_budget_from_a_tool_argument(self) -> None:
        def call() -> dict[str, Any]:
            answer = self.client.post(
                "/mcp",
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "tools/call",
                    "params": {
                        "name": "generate.text",
                        "arguments": {
                            "prompt": "hi",
                            BUDGET_KEY: TEXT_UNITS,
                            BUDGET_ID_KEY: "run-mcp",
                        },
                    },
                },
            )
            assert answer.status_code == 200, answer.text
            body: dict[str, Any] = answer.json()
            report: dict[str, Any] = body["result"]["_meta"][META_ROUTING_KEY]
            return report

        assert call()["budget"]["budget_id"] == "run-mcp"
        assert call()["budget"]["completed"] == 2, "the second tool call spends the same budget"

    def test_the_card_declares_that_this_router_accumulates(self) -> None:
        card = self.client.get("/.well-known/agent-card.json").json()
        extensions = card["capabilities"]["extensions"]
        manifest = next(e["params"] for e in extensions if "kcb" in e["uri"])
        declared = manifest["auth"]["budget_units"]
        assert declared["accumulates"] is True
        assert declared["id_header"] == BUDGET_ID_HEADER
        assert declared["id_request_key"] == BUDGET_ID_KEY
