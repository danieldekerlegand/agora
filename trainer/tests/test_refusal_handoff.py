"""The KFT §9 handoff, end to end: a job **lugh refuses** followed through to this trainer.

D9 of the ecosystem register makes agora the destination lugh's graded refusals name — its
``unsupported-dataset-plane`` / ``unsupported-method`` / ``unsupported-compute-class`` reports
all end "route this to agora (the general `finetune` trainer, KFT §9)". Until this file existed
nobody had followed one across the boundary, which is how the general trainer came to answer
`invoke` with a
recorded run while a second repo documented it as somewhere to send real work (agora ADR-0001).

Two halves, and the split is the point:

* **lugh's side is replayed** from a capture (``data/lugh-refusal-handoff.json``, written by
  ``capture_lugh_refusals.py``). agora imports nothing from lugh (ADR-0001), and CI has no sibling
  checkout, so the refusal is recorded — and the recording is re-diffed against a live lugh
  wherever one is reachable, so it cannot rot into fiction.
* **agora's side is computed live.** Every assertion below about what this provider does is a real
  request against the real app. Recording *that* half is precisely the defect this tasklist closed.

What the loop shows, and what the D9 entry now says: the handoff is **coherent** — every job lugh
refuses clears this provider's own admission (§3.1/§4.1/§4.2/§7), so the boundary between the two
providers really is the engine and not the contract — and the outcome is **actionable either way**.
With no engine configured (the shipped default) each one draws a KFT §8.1 graded refusal; with an
engine wired, two of the three train to a terminal event. The third, ``dpo``, is refused even wired:
no rung of the §9 ladder serves it (``llama_factory.SERVES``), which is a *distinct* code from "no
engine is configured" and the reason both codes exist.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_trainer.app import app
from agora_trainer.engine import REFUSAL_GRADE
from capture_lugh_refusals import lugh_src_dir

client = TestClient(app)

HERE = Path(__file__).resolve().parent
CORPUS_PATH = HERE / "data" / "lugh-refusal-handoff.json"
CORPUS: dict[str, Any] = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
HANDOFFS: list[dict[str, Any]] = CORPUS["handoffs"]
CASES = [entry["case"] for entry in HANDOFFS]

#: The §8.1 problems the engine ladder can answer a handoff with — both actionable, and different
#: facts: nothing is wired behind the rung that serves this pair, versus no rung serves it at all.
ENGINE_PROBLEMS = frozenset({"engine-not-configured", "no-engine"})

#: The one handoff the **recorded** ladder cannot run: ``dpo`` is on this provider's advertised
#: §3.1 surface (``modality.MODALITIES``) and neither recorded rung implements it
#: (``llama_factory.SERVES`` / ``diffusers.SERVES``), so it reaches a wired ladder and still finds
#: no rung. That is now a statement about *this fixture's* ladder rather than about the provider:
#: agora ships a preference engine (``agora_trainer.preference``, agora:81 US-1) and
#: ``runner.reference_ladder()`` wires it. Following this handoff through to that rung — the round
#: trip end to end — is US-3's subject; the loop here stays as captured until then.
UNSERVED_BY_ANY_RUNG = frozenset({"unsupported-method"})


def handoff(case: str) -> dict[str, Any]:
    """The captured handoff for ``case`` — its job document and lugh's verbatim report."""
    return next(entry for entry in HANDOFFS if entry["case"] == case)


class TestLughNamedThisProvider:
    """The captured half: each refusal is graded, and it points here. Otherwise there is no loop."""

    def test_the_corpus_covers_every_refusal_that_routes_here(self) -> None:
        assert CASES == [
            "unsupported-dataset-plane",
            "unsupported-method",
            "unsupported-compute-class",
        ]

    @pytest.mark.parametrize("case", CASES)
    def test_the_refusal_is_graded_and_names_the_general_trainer(self, case: str) -> None:
        refusal = handoff(case)["refusal"]
        assert refusal["rejected"] is True
        assert refusal["code"] == case  # the code IS the routing signal (KFT §8.1)
        assert CORPUS["captured_from"]["general_trainer"] in refusal["message"]
        assert refusal["provider"] != CORPUS["captured_from"]["general_trainer_identity"]


class TestTheHandoffIsCoherent:
    """The job another provider refused is a job THIS one can read — the boundary is the engine.

    A 422 here would mean the two providers disagree about the contract, not about the envelope,
    and D9's routing hint would be sending callers somewhere that cannot parse what arrives.
    """

    @pytest.mark.parametrize("case", CASES)
    def test_admission_never_rejects_a_handed_off_job(self, case: str) -> None:
        response = client.post("/invoke", json=handoff(case)["job"])
        assert response.status_code != 422, response.text

    @pytest.mark.parametrize("case", CASES)
    def test_admission_never_rejects_it_unconfigured_either(
        self, case: str, unwired_engines: None
    ) -> None:
        """Same job against the shipped default: still admitted, then refused at the ladder."""
        response = client.post("/invoke", json=handoff(case)["job"])
        assert response.status_code == 501, response.text


class TestUnconfiguredTheLoopEndsInARefusal:
    """The shipped default (agora ADR-0001): the destination refuses, in the KFT vocabulary."""

    @pytest.mark.parametrize("case", CASES)
    def test_the_refusal_is_graded_and_actionable(self, case: str, unwired_engines: None) -> None:
        body = client.post("/invoke", json=handoff(case)["job"]).json()
        assert body["ok"] is False
        assert body["code"] == REFUSAL_GRADE  # out-of-envelope — re-routable, not a failed run
        assert {problem["code"] for problem in body["problems"]} <= ENGINE_PROBLEMS
        assert body["route_to"] == []  # §8.1: an empty route is truthful; a wrong one is worse

    @pytest.mark.parametrize("case", CASES)
    def test_nothing_in_it_can_be_read_as_a_completed_run(
        self, case: str, unwired_engines: None
    ) -> None:
        """The failure shape that started this: a caller must not mistake the answer for success."""
        response = client.post("/invoke", json=handoff(case)["job"])
        assert not response.headers["content-type"].startswith("application/x-ndjson")
        body = json.dumps(response.json())
        assert not any(marker in body for marker in ("terminal", "train_loss", "agora:model:ft-"))


class TestConfiguredTheLoopEndsInARun:
    """With an engine wired, the destination honours what lugh sent it — or says why it cannot."""

    @pytest.mark.parametrize("case", [c for c in CASES if c not in UNSERVED_BY_ANY_RUNG])
    def test_a_handed_off_job_trains_to_a_terminal_event(self, case: str) -> None:
        response = client.post("/invoke", json=handoff(case)["job"])
        assert response.status_code == 200, response.text
        events = [json.loads(line) for line in response.text.splitlines() if line]
        assert events[-1]["terminal"] is True
        assert events[-1]["model"].startswith("agora:model:ft-")
        assert events[-1]["weights"]

    @pytest.mark.parametrize("case", sorted(UNSERVED_BY_ANY_RUNG))
    def test_the_one_handoff_no_rung_serves_is_refused_distinctly(self, case: str) -> None:
        """`dpo` reaches a wired ladder and still finds no rung — ``no-engine``, not a bad request.

        Recorded rather than repaired: the §9 ladder's coverage is engine work (agora ADR-0001),
        and the two codes staying distinct is what lets a caller tell "wire an engine" apart from
        "this provider will never run this".
        """
        response = client.post("/invoke", json=handoff(case)["job"])
        assert response.status_code == 501, response.text
        assert [p["code"] for p in response.json()["problems"]] == ["no-engine"]


LUGH_SRC = lugh_src_dir()


@pytest.mark.skipif(
    LUGH_SRC is None,
    reason="standalone checkout: the lugh sibling (../lugh/src/lugh/kft.py) is absent",
)
def test_the_captured_refusals_still_match_lugh() -> None:
    """Re-run the capture against the live sibling and diff the bytes — the corpus cannot rot.

    A capture is a claim about another repo's behaviour, and a stale one is the same failure mode
    in a new place. Red here means lugh's envelope or its refusal grammar moved: re-capture, and
    re-read what the loop now does before flipping this green (the command is in the message).
    """
    captured = subprocess.run(
        [sys.executable, str(HERE / "capture_lugh_refusals.py")],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    assert captured == CORPUS_PATH.read_text(encoding="utf-8"), (
        "the captured lugh refusals have drifted from the live sibling; re-capture with:\n"
        "  uv --project trainer run python trainer/tests/capture_lugh_refusals.py \\\n"
        "    > trainer/tests/data/lugh-refusal-handoff.json"
    )
