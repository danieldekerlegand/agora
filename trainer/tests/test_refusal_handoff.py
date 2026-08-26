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
With no engine configured each one draws a KFT §8.1 graded refusal; with the recorded ladder wired,
two of the three train to a terminal event. The third, ``dpo``, finds no rung on *that* ladder and
is refused ``unsupported-method`` — the same code, naming the same field, that lugh refused it with,
which is the symmetry KFT §8.1 asks of both halves of the split. agora's **shipped** ladder does
serve that pair (``runner.reference_ladder``); following the handoff through to a run there is
US-3's subject.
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

#: The §8.1 problems the engine ladder can answer a handoff with — each actionable, and each a
#: different fact: nothing is wired behind the rung that serves this pair, versus no rung serves
#: this method, versus no rung serves this modality at all.
ENGINE_PROBLEMS = frozenset(
    {"engine-not-configured", "unsupported-method", "unsupported-modality", "no-engine"}
)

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
        """Same job against a deployment with no engine: still admitted, refused at the ladder."""
        response = client.post("/invoke", json=handoff(case)["job"])
        assert response.status_code == 501, response.text


class TestUnconfiguredTheLoopEndsInARefusal:
    """A deployment with no engine (agora ADR-0001): it refuses, in the KFT vocabulary."""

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
    def test_the_one_handoff_this_fixtures_ladder_lacks_answers_in_lughs_own_vocabulary(
        self, case: str
    ) -> None:
        """`dpo` reaches THIS fixture's ladder and finds no rung — and the code is the symmetry.

        lugh refuses this same job ``unsupported-method``. So does agora, when its ladder has no
        preference rung: the same field is named, from the other side, and the message says which
        methods *are* in the envelope. A provider that answered every out-of-envelope job with one
        undifferentiated code would leave a caller unable to tell "repair the method" from "take
        the whole job elsewhere" — which is the discipline KFT §8.1 asks of both halves of the
        split, and until now only one half kept.

        The shipped ladder does serve this pair (``runner.reference_ladder``); this fixture's does
        not, which is what makes it the right place to pin the refusal's shape.
        """
        response = client.post("/invoke", json=handoff(case)["job"])
        assert response.status_code == 501, response.text
        problem = response.json()["problems"][0]
        assert problem["code"] == handoff(case)["refusal"]["code"] == "unsupported-method"
        assert problem["path"] == "/method"  # the field to repair, named (KFT §8.1)
        # What IS in the envelope, so the refusal is repairable rather than merely correct.
        assert "'sft'" in problem["message"] and "'qlora'" in problem["message"]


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
