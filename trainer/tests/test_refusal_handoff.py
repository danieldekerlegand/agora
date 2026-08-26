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
which is the symmetry KFT §8.1 asks of both halves of the split. agora's **shipped**
ladder does serve that pair (``runner.reference_ladder``), and the last class here follows the
handoff all the way through to a run on it — the round trip KFT §9 describes and nothing had ever
exercised. What that round trip revealed about the *contract* is reported in
``docs/reference/kft-findings-for-koine.md`` rather than patched here: koine specifies, agora
implements (agora ADR-0001).
"""

from __future__ import annotations

import json
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

import agora_trainer
from agora_trainer.app import app, get_ladder
from agora_trainer.engine import REFUSAL_GRADE
from agora_trainer.manifest import INVOKE_PATH, MANIFEST_PATH
from capture_lugh_refusals import lugh_src_dir
from conftest import PREFERENCE_ASSET, preference_header, shipped_ladder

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
#: no rung. That is a statement about *this fixture's* ladder rather than about the provider: agora
#: ships a preference engine (``agora_trainer.preference``) and ``runner.reference_ladder()`` wires
#: it, so on the **shipped** ladder this same handoff runs — which is what
#: :class:`TestTheSplitSurvivesContactWithARealEngine` follows through. Both legs are real postures
#: and both are kept: a deployment that wires no preference rung must still refuse legibly.
UNSERVED_BY_ANY_RUNG = frozenset({"unsupported-method"})

#: The handoff the round trip follows: `dpo` is the one pair whose refusal is *structural* on both
#: sides — lugh's SLM pipeline does not implement the method, and agora ships the engine that does.
ROUND_TRIP = "unsupported-method"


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


@pytest.fixture
def shipped() -> Iterator[None]:
    """The ladder a real deployment serves, with the `fetch:asset` path a live one supplies."""
    app.dependency_overrides[get_ladder] = shipped_ladder
    yield
    app.dependency_overrides.pop(get_ladder, None)


def repaired_handoff() -> dict[str, Any]:
    """lugh's refused job with its preference pairs made reachable — and **nothing else** changed.

    KFT §4.1 carries preference pairs in ``dataset.records[]``; the job lugh refused carries a KGP
    pack, because it was authored against the provider that trains on the knowledge plane. So the
    producer mints its pairs as a record-file asset and names it. One field is added, the pack it
    already named stays, and every other field lugh sent rides through untouched — which is what
    makes the run below a run of *that* job rather than of a new one.
    """
    job: dict[str, Any] = json.loads(json.dumps(handoff(ROUND_TRIP)["job"]))
    job["dataset"]["records"] = [PREFERENCE_ASSET]
    job["dataset"]["header"] = [preference_header()]
    return job


class TestTheSplitSurvivesContactWithARealEngine:
    """The round trip, end to end: the job the specialized provider refuses **runs here**.

    KFT §9 describes a division of labour, and until now only its refusing half had ever been
    exercised — the destination lugh names answered every job that arrived with a statement about
    itself. This is the other half: one job, refused there, run here, with the two providers' codes
    read off the same contract.

    Nothing about it needs lugh to be present (see
    :func:`test_the_round_trip_needs_no_lugh_checkout`): lugh's half is the committed capture, which
    is what a stub standing in for another repo's behaviour ought to be, and agora's half is
    computed live against the real app.
    """

    def test_the_destination_declares_it_runs_this_pair_before_anything_is_dispatched(
        self, shipped: None
    ) -> None:
        """A routing hint a caller can check. Following it blind is how the loop stayed unclosed.

        lugh's refusal names a provider; the provider's own manifest says, per method, whether a
        job of this shape runs there (KCB §2/KFT §2). So the caller reads the envelope for the
        method it was refused on and learns the route is live *before* sending anything.
        """
        job = handoff(ROUND_TRIP)["job"]
        manifest = client.get(MANIFEST_PATH).json()
        entry = next(c for c in manifest["capabilities"] if c["modality"] == job["modality"])
        row = next(r for r in entry["envelope"] if r["method"] == job["method"])
        assert row["runs"] is True
        assert row["engine"] == "agora-reference-dpo"

    def test_as_handed_over_it_is_refused_about_its_own_data(self, shipped: None) -> None:
        """The first thing the round trip found, and it is a *job* refusal, not a provider one.

        `dpo` needs two responses to one prompt. The job lugh refused names a KGP pack, because it
        was written for a provider that trains on the knowledge plane — so it arrives here method-
        compatible and data-incomplete. The refusal names the field to repair
        (``/dataset/records``), and it is emphatically not one of the two answers that would mean
        the destination is hollow.
        """
        response = client.post(INVOKE_PATH, json=handoff(ROUND_TRIP)["job"])
        assert response.status_code == 501, response.text
        problem = response.json()["problems"][0]
        assert problem["code"] == "preference-pairs-unavailable"
        assert problem["path"] == "/dataset/records"
        assert problem["code"] not in {"engine-not-configured", "unsupported-method"}

    def test_the_repair_is_one_field_and_it_is_the_field_the_refusal_named(self) -> None:
        """The job that runs below is the job lugh refused — asserted, not asserted-about."""
        handed, repaired = handoff(ROUND_TRIP)["job"], repaired_handoff()
        assert {k: v for k, v in repaired.items() if k != "dataset"} == {
            k: v for k, v in handed.items() if k != "dataset"
        }
        assert repaired["dataset"]["knowledge"] == handed["dataset"]["knowledge"]
        assert "records" not in handed["dataset"]
        assert repaired["dataset"]["records"] == [PREFERENCE_ASSET]

    def test_the_job_the_specialized_provider_refused_trains_here(self, shipped: None) -> None:
        """The round trip closes: a real §6 stream, a terminal event, a minted §5.1 model.

        This is the assertion the whole tasklist exists for. It is the *shipped* ladder — the one a
        stock ``python -m agora_trainer`` serves — running a real preference optimization in a
        separate process, on rows pulled through the rung's `fetch:asset` seam.
        """
        response = client.post(INVOKE_PATH, json=repaired_handoff())
        assert response.status_code == 200, response.text
        assert response.headers["content-type"].startswith("application/x-ndjson")
        events = [json.loads(line) for line in response.text.splitlines() if line]
        steps = events[:-1]
        assert [event["step"] for event in steps] == list(range(1, len(steps) + 1))
        assert all("train_loss" in event["metrics"] for event in steps)
        assert events[-1]["terminal"] is True
        assert events[-1]["model"].startswith("agora:model:ft-")
        assert events[-1]["weights"]
        # The run is attributed to the job lugh refused — same §5.2 activity id, not a new one.
        assert {event["job"] for event in events} == {handoff(ROUND_TRIP)["job"]["job"]}

    def test_the_two_providers_still_disagree_about_it_and_that_is_the_split(
        self, shipped: None
    ) -> None:
        """One job, two envelopes: refused there for its method, run here for the same method.

        Without this pairing the round trip would only show that agora can run *a* `dpo` job. What
        makes it the KFT §9 split is that the very job carrying lugh's ``unsupported-method`` report
        is the one that trains here.
        """
        refusal = handoff(ROUND_TRIP)["refusal"]
        assert refusal["rejected"] is True and refusal["code"] == "unsupported-method"
        assert CORPUS["captured_from"]["general_trainer"] in refusal["message"]
        response = client.post(INVOKE_PATH, json=repaired_handoff())
        assert response.status_code == 200, response.text
        assert json.loads(response.text.splitlines()[-1])["terminal"] is True

    def test_it_trains_to_a_terminal_event_and_learns_almost_nothing(self, shipped: None) -> None:
        """Run verbatim, lugh's job **succeeds and barely moves** — and KFT cannot say so.

        Its ``lr`` is `2e-4`, authored for a 3B transformer; this engine's policy is a softmax over
        a few hundred token logits. The engine honours the stated value rather than rescaling it
        (the honest choice — see ``docs/reference/reference-dpo-engine-gap.md`` gap 4), so the run
        is real, terminal, and moves the objective by ~1e-6. Restate the same job's ``lr`` for this
        engine's scale and it drops by more than a fifth over the same four steps.

        Both are successful §6 runs and the contract has no vocabulary that tells them apart. That
        is not repaired here: it is reported to koine as finding K-2
        (``docs/reference/kft-findings-for-koine.md``), because a provider inventing a convergence
        signal on its own is agora re-specifying koine (agora ADR-0001).
        """

        def losses(job: dict[str, Any]) -> list[float]:
            response = client.post(INVOKE_PATH, json=job)
            assert response.status_code == 200, response.text
            events = [json.loads(line) for line in response.text.splitlines() if line]
            return [event["metrics"]["train_loss"] for event in events[:-1]]

        as_authored = losses(repaired_handoff())
        assert as_authored[0] - as_authored[-1] < 1e-5  # a successful run that learned nothing

        rescaled = repaired_handoff()
        rescaled["hyperparams"]["lr"] = 50
        moved = losses(rescaled)
        assert moved[0] - moved[-1] > 0.1
        assert len(moved) == len(as_authored)  # same job, same steps — only the effect differs

    def test_the_lora_block_rides_through_and_changes_nothing_observable(
        self, shipped: None
    ) -> None:
        """KFT §11.6's open question, met by a real engine — and it is worse than academic.

        §11.6 records that `dpo` + LoRA is expressible only through the *presence* of a
        ``hyperparams.lora`` block, and lugh's refused job carries one. This engine trains full
        parameters (it has ~a few hundred), so it cannot honour that block — and the contract gives
        it nowhere to say so: §6's stream and §8.1's refusal both have a slot for "I will not run
        this job" and none for "I ran it, but not that part of it".

        Asserted here as the negative it is: with the block and without it, the run is identical
        down to the minted model id. Reported as finding K-3 rather than repaired — refusing a job
        for a permissive §3 key this provider does not read would be agora adding a normative rule
        koine has not written.
        """
        with_lora = repaired_handoff()
        assert with_lora["hyperparams"]["lora"]["r"] == 16
        without_lora = repaired_handoff()
        without_lora["hyperparams"].pop("lora")

        def run(job: dict[str, Any]) -> list[dict[str, Any]]:
            response = client.post(INVOKE_PATH, json=job)
            assert response.status_code == 200, response.text
            return [json.loads(line) for line in response.text.splitlines() if line]

        asked, unasked = run(with_lora), run(without_lora)
        assert [event["metrics"] for event in asked] == [event["metrics"] for event in unasked]
        assert asked[-1]["model"] == unasked[-1]["model"]
        assert asked[-1]["weights"] == unasked[-1]["weights"]

    def test_the_round_trip_needs_no_lugh_checkout(self, shipped: None) -> None:
        """agora must not gain a dependency on a sibling repo to prove its own provider works.

        Two halves of the same rule (agora ADR-0001): nothing under ``src/agora_trainer/`` names the
        other provider — no import, no branch, not even a string — and the round trip above runs
        with no module of it loaded in this interpreter. The capture is the stub, and a stub is the
        correct standing-in for another repo's behaviour; the drift check below is what keeps the
        stub from becoming fiction.
        """
        source = Path(agora_trainer.__file__).resolve().parent
        named_in = sorted(
            path.relative_to(source).as_posix()
            for path in source.rglob("*.py")
            if "lugh" in path.read_text(encoding="utf-8").lower()
        )
        assert named_in == []
        assert not [name for name in sys.modules if name == "lugh" or name.startswith("lugh.")]
        assert CORPUS_PATH.is_file()  # the captured half is committed data, not a live sibling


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
