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
from agora_trainer.scale import SMALL_JOB
from conftest import preference_job, shipped_ladder, valid_text_job

client = TestClient(app)

#: The modality the shipped ladder is partial on: it runs the preference objective and refuses the
#: four supervised methods, each for its own reason.
MODALITY = "text-generation"

#: Nothing in a refusal may read as a completed run — the failure shape agora ADR-0001 is about.
RUN_MARKERS = ("terminal", "train_loss", "agora:model:ft-")

#: The published size axes that are figures rather than a tier list — each one a number a caller
#: can measure its own job against without dispatching it.
SIZE_AXES = ("max_parameters", "max_steps", "max_rows", "max_seq_len")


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

    def test_the_method_that_runs_says_how_big_a_job_it_takes(self, shipped: None) -> None:
        """`runs: true` on its own is an over-promise once the wired engine is a small one.

        The engine agora ships is pure Python on one CPU. A row saying only that `dpo` runs here
        advertises a `dpo` trainer at whatever size the caller has in mind, and the first thing
        that caller would learn otherwise is a job that never finishes — which is the
        advertise-then-refuse failure KFT §2/§8.1 make the envelope carry figures to prevent.
        """
        rows = envelope_for()
        running = [row for row in rows if row["runs"]]
        assert [row["method"] for row in running] == ["dpo"]
        assert running[0]["scale"] == SMALL_JOB.describe()
        assert all(isinstance(running[0]["scale"][axis], int) for axis in SIZE_AXES)
        # And nowhere else: the size a refused method would have taken is not a fact.
        assert all("scale" not in row for row in rows if not row["runs"])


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


class TestAJobPastTheBoundIsRefusedForScaleNotForWiring:
    """The narrowing, at the HTTP surface a caller actually meets.

    The whole risk of binding an engine is that a refusal disappears without the capability
    arriving: `dpo` starts answering 200 for every job, and a caller that sends a real-world corpus
    gets a stream that never terminates instead of a report it can route on. So the boundary is
    asserted from both sides through one deployment — the job the envelope's figures cover runs,
    the job one axis past them is refused — and the refusal carries the code for the fact that is
    true *here*: an engine is wired, and this job is too big for it.
    """

    def oversized(self) -> dict[str, Any]:
        """The `dpo` job that runs, with its step count one past the published ceiling."""
        job = job_for("dpo")
        job["job"] = "orchestrator:activity:ft-run/oversized"
        job["hyperparams"] = {**job["hyperparams"], "epochs": SMALL_JOB.max_steps + 1}
        return job

    def test_the_same_deployment_runs_the_job_inside_the_bound(self, shipped: None) -> None:
        """The control, and half of the pair: one axis is the only difference below."""
        response = client.post(INVOKE_PATH, json=job_for("dpo"))
        assert response.status_code == 200, response.text
        assert json.loads(response.text.splitlines()[-1])["terminal"] is True

    def test_a_job_past_the_bound_is_refused_with_the_code_for_scale(self, shipped: None) -> None:
        response = client.post(INVOKE_PATH, json=self.oversized())
        assert response.status_code == 501, response.text
        body = response.json()
        assert body["code"] == REFUSAL_GRADE  # re-routable: §8.1 lists scale in this grade
        problem = body["problems"][0]
        assert problem["code"] == "out-of-scale"
        assert problem["path"] == "/hyperparams/epochs"  # the axis, not a fixed field

    def test_it_is_not_the_answer_a_deployment_with_no_engine_gives(self, shipped: None) -> None:
        """`engine-not-configured` stays the honest answer for the state it describes, and only it.

        Same job, two deployments. Unwired: nothing runs here at any size, wire an engine. Wired:
        an engine runs this pair and this job is too big for it, so "configure one" would send the
        caller to fix what is already fixed. Neither runs it — the refusal narrowed, it did not go.
        """
        wired = client.post(INVOKE_PATH, json=self.oversized()).json()["problems"][0]
        app.dependency_overrides[get_ladder] = lambda: (PreferenceAdapter(),)
        try:
            unwired = client.post(INVOKE_PATH, json=self.oversized()).json()["problems"][0]
        finally:
            app.dependency_overrides[get_ladder] = shipped_ladder
        assert wired["code"] == "out-of-scale"
        assert unwired["code"] == "engine-not-configured"
        assert "not about configuration" in wired["message"]
        assert "run_source" in unwired["message"]  # what to wire — the repair that fits its fact

    def test_the_refusal_quotes_the_figures_the_envelope_published(self, shipped: None) -> None:
        """Manifest and dispatch, one fact stated twice — the cross-gate this file is about."""
        advertised = next(row for row in envelope_for() if row["method"] == "dpo")["scale"]
        message = client.post(INVOKE_PATH, json=self.oversized()).json()["problems"][0]["message"]
        assert str(advertised["max_steps"]) in message
        assert str(SMALL_JOB.max_steps + 1) in message  # and what the job asked for

    def test_it_is_never_degraded_into_a_run_that_would_not_finish(self, shipped: None) -> None:
        """The failure this whole class guards, as a negative: no stream, no model, no exports."""
        response = client.post(INVOKE_PATH, json=self.oversized())
        assert not response.headers["content-type"].startswith("application/x-ndjson")
        assert not any(marker in json.dumps(response.json()) for marker in RUN_MARKERS)
        exports = client.get(EXPORTS_PATH, params={"job": self.oversized()["job"]})
        assert exports.json()["ok"] is False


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

    @pytest.mark.parametrize("method", ["lora", "qlora"])
    def test_the_audio_understanding_row_is_re_routable_per_method(self, method: str) -> None:
        """KFT 0.8.0's `audio-text-to-text`, and the wrong answer declaring it avoids (AUD-5).

        This provider runs no audio rung and never claims to. The question §8.1 settles is which
        refusal a conformant audio-understanding job earns, and the two answers are not
        interchangeable: an UNKNOWN token is refused `invalid` at the schema gate — terminal, no
        `route_to[]`, and a lie about a coherent job — while a known-but-unserved one is refused
        `unsupported-modality` with the `out-of-envelope` grade, which a caller can re-route to a
        provider that does serve it. Omitting the token collapses the second into the first and
        blocks the whole audio-understanding arm, which is koine's AUD-5 finding.

        So the assertion is per `modality × method`: BOTH methods §3.1 pairs with this modality
        reach admission and are refused re-routably, rather than one pair standing in for a row.
        """
        app.dependency_overrides[get_ladder] = lambda: (PreferenceAdapter(),)
        try:
            job = valid_text_job(
                modality="audio-text-to-text",
                method=method,
                # Both planes, because §3.1 pairs this row with `knowledge + media (KMI audio)` —
                # so the refusal is demonstrably about the engine, not a malformed corpus.
                dataset={
                    "knowledge": ["kgp:pack:sha256-7b1e0f3c9a2d"],
                    "media": ["analyzer:asset:blake3-aa"],
                },
            )
            response = client.post(INVOKE_PATH, json=job)
        finally:
            app.dependency_overrides.pop(get_ladder, None)
        assert response.status_code == 501, response.text
        problem = response.json()["problems"][0]
        assert problem["code"] == "unsupported-modality"
        assert problem["path"] == "/modality"
        # Not the terminal answer a stale enum would have given.
        assert problem["code"] != "unknown-modality"


class TestAContinuationLegIsRefusedRatherThanQuietlyRunCold:
    """KFT §3.4 (0.6.0): `resume` is a **gating input**, so it cannot be ignored.

    The tempting failure is not a crash. It is that a provider with no resumption support drops
    an unrecognised optional field, runs the job from step zero, and hands back a model whose
    §5.2 lineage claims a chain it never walked — a *different* training returned as the one that
    was asked for. Every test below asserts the field was read: refused, in a graded code, with
    the reason declared on the capability before the dispatch.

    Three grades, and the split is the point. §3.4's two universal slot rules are `invalid` — no
    other provider can take those jobs either — while "this deployment cannot continue a leg" is
    `out-of-envelope`, which §8.1 makes re-routable.
    """

    def resume_job(self, **overrides: Any) -> dict[str, Any]:
        """A `dpo` job — the one pair this ladder runs — carrying a §3.4 continuation ref."""
        job = job_for("dpo")
        job["job"] = "orchestrator:activity:ft-run/leg2"
        job["resume"] = {
            "checkpoint": "analyzer:asset:blake3-ckpt0042",
            "of_job": "orchestrator:activity:ft-run/leg1",
            "at_step": 42,
        }
        job.update(overrides)
        return job

    def test_the_capability_declares_it_before_a_caller_dispatches(self, shipped: None) -> None:
        """`resumes` rides the row that RUNS: the refusal is about the leg, not about the pair."""
        rows = envelope_for()
        assert [row["method"] for row in rows if row["runs"]] == ["dpo"]
        assert all(row["resumes"] is False for row in rows if row["runs"])
        # And it is not stated on rows that already refuse — one dispatch, one refusal.
        assert all("resumes" not in row for row in rows if not row["runs"])

    def test_the_same_job_without_resume_runs(self, shipped: None) -> None:
        """The control. Without the field this is exactly the job the ladder takes, so a refusal
        below is attributable to `resume` and to nothing else about the job."""
        cold = self.resume_job(job="orchestrator:activity:ft-run/leg2-cold")
        cold.pop("resume")
        response = client.post(INVOKE_PATH, json=cold)
        assert response.status_code == 200, response.text
        assert json.loads(response.text.splitlines()[-1])["terminal"] is True

    def test_a_continuation_leg_is_refused_out_of_envelope(self, shipped: None) -> None:
        response = client.post(INVOKE_PATH, json=self.resume_job())
        assert response.status_code == 501, response.text
        body = response.json()
        assert body["code"] == REFUSAL_GRADE  # re-routable: another provider may resume it
        problem = body["problems"][0]
        assert problem["code"] == "resumption-unsupported"
        assert problem["path"] == "/resume"

    def test_it_is_never_degraded_into_a_cold_run(self, shipped: None) -> None:
        """The failure mode this whole class exists for, asserted as a negative."""
        response = client.post(INVOKE_PATH, json=self.resume_job())
        assert not response.headers["content-type"].startswith("application/x-ndjson")
        assert not any(marker in json.dumps(response.json()) for marker in RUN_MARKERS)
        exports = client.get(EXPORTS_PATH, params={"job": self.resume_job()["job"]})
        assert exports.json()["ok"] is False  # nothing ran, so there is nothing to export

    def test_a_checkpoint_smuggled_through_hyperparams_is_invalid_not_out_of_envelope(
        self, shipped: None
    ) -> None:
        """§3.4's bypass clause: `hyperparams` is read by no normative clause, so a ref there
        would reach the engine without the §4.2 egress gate or the §4.3 union ever seeing it."""
        job = job_for("dpo")
        job["hyperparams"] = {**job["hyperparams"], "resume_from": "analyzer:asset:blake3-ckpt42"}
        response = client.post(INVOKE_PATH, json=job)
        # 422: the admission verdict is INVALID, the same status any malformed job gets — not
        # the 501 an out-of-envelope refusal carries. The transport grades it too.
        assert response.status_code == 422, response.text
        problem = response.json()["problems"][0]
        assert problem["code"] == "resume-out-of-slot"
        assert problem["path"] == "/hyperparams/resume_from"

    def test_a_hyperparameter_that_merely_shares_a_name_still_runs(self, shipped: None) -> None:
        """The narrowing that keeps the rule above from eating ordinary engine knobs: a value
        that is not a KINP ref is not a smuggled checkpoint (KFT §3 keeps `hyperparams` open)."""
        job = job_for("dpo")
        job["job"] = "orchestrator:activity:ft-run/knob"
        job["hyperparams"] = {**job["hyperparams"], "checkpoint_every": 500}
        assert client.post(INVOKE_PATH, json=job).status_code == 200

    def test_a_checkpoint_also_named_as_corpus_is_invalid(self, shipped: None) -> None:
        """§3.4: a checkpoint **gates** without being **counted** — it is not data to learn from."""
        job = self.resume_job()
        job["resume"]["checkpoint"] = job["dataset"]["records"][0]
        response = client.post(INVOKE_PATH, json=job)
        assert response.status_code == 422, response.text
        problem = response.json()["problems"][0]
        assert problem["code"] == "checkpoint-as-corpus"
        assert problem["path"] == "/resume/checkpoint"
