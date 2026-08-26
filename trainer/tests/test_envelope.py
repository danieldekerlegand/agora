"""What this provider cannot do is **declared** — and refused in the code it declared.

The gap this closes: the KFT contract describes two providers that each refuse legibly, and only
the specialized one did. lugh answers an out-of-envelope job with a code that names the field
(`unsupported-method`) and routes it here; agora answered every one of them with an
undifferentiated "no engine", which tells a caller nothing about whether to repair the job or take
it elsewhere.

So there are two claims here, and they are one claim:

* the capability surface publishes a **per-method** envelope (``manifest.availability``), so a
  caller knows before dispatching whether ITS job runs — not merely whether some job does;
* `invoke` refuses an out-of-envelope job with **exactly** the code that envelope advertised, and
  never with a run.

Both are computed from the same §9 ladder, which is what makes them impossible to drift apart —
and the tests below assert the *pairing*, not each side separately, because two surfaces that agree
by coincidence are the failure this is guarding.

Everything runs offline: the shipped ladder's engine is a subprocess of this interpreter and its
corpus is a JSONL file in ``tests/data``.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_trainer.app import app, get_ladder
from agora_trainer.engine import REFUSAL_GRADE
from agora_trainer.manifest import EXPORTS_PATH, INVOKE_PATH, MANIFEST_PATH, STATE_PARTIAL
from agora_trainer.preference import PreferenceAdapter
from conftest import preference_job, shipped_ladder, valid_text_job

client = TestClient(app)

#: The modality the shipped ladder is partial on: it runs the preference objective and refuses the
#: four supervised methods, each for its own reason.
MODALITY = "text-generation"

#: Nothing in a refusal may read as a completed run — the failure shape agora ADR-0001 is about.
RUN_MARKERS = ("terminal", "train_loss", "agora:model:ft-")


@pytest.fixture
def shipped() -> Iterator[None]:
    """The ladder a real deployment serves, with its `fetch:asset` path wired to the corpus."""
    app.dependency_overrides[get_ladder] = shipped_ladder
    yield
    app.dependency_overrides.pop(get_ladder, None)


def envelope_for(modality: str = MODALITY) -> list[dict[str, Any]]:
    """The published per-method envelope, read the way a caller reads it: off the manifest."""
    manifest = client.get(MANIFEST_PATH).json()
    entry = next(c for c in manifest["capabilities"] if c["modality"] == modality)
    rows: list[dict[str, Any]] = entry["envelope"]
    return rows


def job_for(method: str) -> dict[str, Any]:
    """A schema-valid, FT-F-compatible job of this method — the same job but for `method`.

    One dataset for all five: `text-generation` accepts every method in the §3.1 table, so the
    only thing varying across these dispatches is the field the envelope is indexed by.
    """
    return preference_job(method=method, job=f"orchestrator:activity:ft-run/env-{method}")


class TestTheEnvelopeIsPublishedPerMethod:
    def test_the_shipped_deployment_declares_which_methods_run(self, shipped: None) -> None:
        rows = envelope_for()
        assert [row["method"] for row in rows] == ["sft", "lora", "qlora", "full", "dpo"]
        assert [row["method"] for row in rows if row["runs"]] == ["dpo"]

    def test_it_is_partial_rather_than_available_or_unavailable(self, shipped: None) -> None:
        """Neither summary would be true: one method runs and four refuse (KFT §2)."""
        manifest = client.get(MANIFEST_PATH).json()
        entry = next(c for c in manifest["capabilities"] if c["modality"] == MODALITY)
        assert entry["state"] == STATE_PARTIAL
        assert entry["unavailable"]["methods"] == ["sft", "lora", "qlora", "full"]

    def test_every_refused_method_publishes_the_grade_and_the_reason(self, shipped: None) -> None:
        for row in envelope_for():
            if row["runs"]:
                assert "reason" not in row and row["engine"] == "agora-reference-dpo"
            else:
                # `out-of-envelope` — coherent job, not this provider, so it is re-routable.
                assert row["code"] == REFUSAL_GRADE
                assert row["reason"] in {"engine-not-configured", "unsupported-method"}


class TestDispatchAnswersWithWhatWasAdvertised:
    """The pairing. A published envelope nothing enforces is a second story, not a declaration."""

    @pytest.mark.parametrize("method", ["sft", "lora", "qlora", "full"])
    def test_a_refused_method_is_refused_with_its_own_published_code(
        self, shipped: None, method: str
    ) -> None:
        advertised = next(row for row in envelope_for() if row["method"] == method)
        response = client.post(INVOKE_PATH, json=job_for(method))
        assert response.status_code == 501, response.text
        body = response.json()
        assert body["code"] == advertised["code"] == REFUSAL_GRADE
        assert body["problems"][0]["code"] == advertised["reason"]

    def test_the_method_that_runs_runs(self, shipped: None) -> None:
        """The other half of the cross-gate — the row that says `runs` streams a real §6 run."""
        response = client.post(INVOKE_PATH, json=job_for("dpo"))
        assert response.status_code == 200, response.text
        events = [json.loads(line) for line in response.text.splitlines() if line]
        assert events[-1]["terminal"] is True
        assert events[-1]["model"].startswith("agora:model:ft-")

    @pytest.mark.parametrize("method", ["sft", "lora", "qlora", "full"])
    def test_a_refused_job_is_never_quietly_run_as_a_different_one(
        self, shipped: None, method: str
    ) -> None:
        """The engine behind this rung optimizes ONE objective; four of these are not it.

        A provider with a preference engine and a supervised request has exactly one dishonest
        move available — run the preference objective and call it what was asked for. The refusal
        is what makes that impossible, so this asserts the negative directly: no stream, no
        terminal event, no minted model, and nothing registered for the job id afterwards.
        """
        response = client.post(INVOKE_PATH, json=job_for(method))
        assert not response.headers["content-type"].startswith("application/x-ndjson")
        assert not any(marker in json.dumps(response.json()) for marker in RUN_MARKERS)
        job_id = job_for(method)["job"]
        exports = client.get(EXPORTS_PATH, params={"job": job_id})
        assert exports.json()["ok"] is False  # no run happened, so there is nothing to export


class TestTheTwoRefusalsAreRepairedDifferently:
    """`engine-not-configured` says *wire something*; `unsupported-method` says *go elsewhere*."""

    def test_a_method_with_a_rung_but_no_engine_names_the_wiring(self, shipped: None) -> None:
        message = client.post(INVOKE_PATH, json=job_for("qlora")).json()["problems"][0]
        assert message["code"] == "engine-not-configured"
        assert message["path"] == "/modality"
        assert "run_source" in message["message"]  # what to wire, named

    def test_a_method_no_rung_serves_names_the_field_and_the_alternatives(
        self, shipped: None
    ) -> None:
        """The same code, naming the same field, that lugh refuses a `dpo` job with (KFT §8.1)."""
        problem = client.post(INVOKE_PATH, json=job_for("full")).json()["problems"][0]
        assert problem["code"] == "unsupported-method"
        assert problem["path"] == "/method"
        assert "'dpo'" in problem["message"]  # what this provider DOES run for the modality

    def test_a_modality_no_rung_serves_at_all_is_a_third_answer(self) -> None:
        """A deployment carrying only the preference rung cannot be *wired* into video."""
        app.dependency_overrides[get_ladder] = lambda: (PreferenceAdapter(),)
        try:
            job = valid_text_job(
                modality="text-to-video",
                method="lora",
                dataset={"media": ["analyzer:asset:blake3-aa"]},
            )
            response = client.post(INVOKE_PATH, json=job)
        finally:
            app.dependency_overrides.pop(get_ladder, None)
        assert response.status_code == 501, response.text
        problem = response.json()["problems"][0]
        assert problem["code"] == "unsupported-modality"
        assert problem["path"] == "/modality"
