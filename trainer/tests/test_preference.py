"""The `dpo` rung — and the first job this provider runs end to end instead of refusing.

`text-generation` × `dpo` is the pair KFT's two-provider split hands to the general trainer: the
specialized local trainer implements the supervised methods and refuses the preference objective
with a graded code that names agora. This file is where that destination stops being a promise —
:class:`TestItRunsEndToEnd` drives a fixture job through the *ordinary* path (admission → the §9
ladder → the §6 stream → the §5 terminal event) with the reference engine behind ``run_source``,
and reads back weights that were computed rather than replayed.

Everything here runs offline: the corpus is a JSONL file in ``tests/data``, fetched through the same
`fetch:asset` seam a live deployment injects, and the engine is a subprocess of this interpreter.
No GPU, no network, no paid provider.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_trainer import lineage, reference_dpo
from agora_trainer.app import app, get_ladder
from agora_trainer.engine import (
    EngineAdapter,
    EngineNotConfigured,
    EngineRefusal,
    PreparedData,
    UnsupportedJob,
    select_adapter,
)
from agora_trainer.launcher import ReferenceLauncher
from agora_trainer.manifest import INVOKE_PATH
from agora_trainer.preference import (
    ENGINE_NAME,
    PreferenceAdapter,
    PreferenceDataUnavailable,
    no_records,
)
from agora_trainer.runner import LADDER as SERVED_LADDER
from agora_trainer.runner import reference_ladder, run
from conftest import PREFERENCE_ASSET, preference_job, preference_rows, records_fetch


def wired(tmp_path: Path, **kwargs: Any) -> PreferenceAdapter:
    return PreferenceAdapter(
        run_source=ReferenceLauncher(work_dir=tmp_path),
        records_fetch=kwargs.get("records_fetch", records_fetch()),
    )


class TestTheRungOnTheLadder:
    def test_it_satisfies_the_engine_adapter_protocol(self) -> None:
        assert isinstance(PreferenceAdapter(), EngineAdapter)

    def test_the_ladder_selects_it_for_the_preference_objective(self) -> None:
        rung = select_adapter("text-generation", "dpo", SERVED_LADDER)
        assert isinstance(rung, PreferenceAdapter)

    @pytest.mark.parametrize("method", ["sft", "lora", "qlora", "full"])
    def test_it_declines_the_supervised_methods(self, method: str) -> None:
        """The supervised half of the split is the other provider's; claiming it closes nothing."""
        assert not PreferenceAdapter().supports("text-generation", method)

    @pytest.mark.parametrize("modality", ["image-text-to-text", "text-to-image", "text-to-video"])
    def test_it_declines_every_other_modality(self, modality: str) -> None:
        assert not PreferenceAdapter().supports(modality, "dpo")

    def test_the_served_ladder_still_ships_unconfigured(self) -> None:
        """Shipping an engine does not mean shipping it *wired* (agora ADR-0001)."""
        assert not any(adapter.configured for adapter in SERVED_LADDER)

    def test_the_reference_ladder_wires_exactly_the_rung_agora_has_an_engine_for(self) -> None:
        configured = {a.name: a.configured for a in reference_ladder()}
        assert configured == {
            "llama-factory": False,
            "diffusers": False,
            ENGINE_NAME: True,
        }


class TestTheDataItReads:
    def test_it_pulls_the_pairs_from_the_record_slot(self) -> None:
        """KFT §4.1 puts preference pairs in ``dataset.records[]``, fetched by reference (FT-M)."""
        prepared = PreferenceAdapter(records_fetch=records_fetch()).prepare_data(preference_job())
        assert prepared.cardinality == len(preference_rows()) == 8
        assert prepared.pairs[0].chosen and prepared.pairs[0].rejected
        assert prepared.media == () and prepared.samples == ()

    def test_only_complete_pairs_are_counted(self) -> None:
        """``cardinality`` is what will train, not what the header claimed (FT-P)."""
        rows = [*preference_rows()[:3], {"prompt": "p", "chosen": "half a preference"}]
        prepared = PreferenceAdapter(records_fetch=records_fetch(rows)).prepare_data(
            preference_job()
        )
        assert prepared.cardinality == 3


class TestTheRefusalsStayDistinct:
    """Three different facts, three different codes — each one repaired differently."""

    def test_an_unwired_rung_refuses_with_engine_not_configured(self) -> None:
        with pytest.raises(EngineNotConfigured) as caught:
            list(run(preference_job()))
        assert caught.value.describe()["problems"][0]["code"] == "engine-not-configured"

    def test_a_wired_rung_with_no_pairs_refuses_with_its_own_code(self, tmp_path: Path) -> None:
        """An engine is behind the rung and the pair is served — the *data* is what is missing."""
        ladder = (wired(tmp_path, records_fetch=no_records),)
        with pytest.raises(PreferenceDataUnavailable) as caught:
            list(run(preference_job(), ladder=ladder))
        report = caught.value.describe()
        assert report["code"] == "out-of-envelope"
        assert report["problems"][0]["code"] == "preference-pairs-unavailable"
        assert report["problems"][0]["path"] == "/dataset/records"
        assert PREFERENCE_ASSET in report["problems"][0]["message"]

    def test_it_is_refused_eagerly_rather_than_part_way_through_a_stream(
        self, tmp_path: Path
    ) -> None:
        """The whole point of preparing data eagerly: a caller learns this at dispatch."""
        ladder = (wired(tmp_path, records_fetch=no_records),)
        with pytest.raises(PreferenceDataUnavailable):
            run(preference_job(), ladder=ladder)  # not iterated — the refusal is at call time

    def test_a_preference_run_is_never_degraded_into_a_supervised_one(self, tmp_path: Path) -> None:
        """The refusal exists so that "no pairs" can never quietly become "train on `chosen`"."""
        rows = [{"prompt": "p", "chosen": "only the preferred side"} for _ in range(20)]
        ladder = (wired(tmp_path, records_fetch=records_fetch(rows)),)
        with pytest.raises(PreferenceDataUnavailable):
            run(preference_job(), ladder=ladder)

    def test_every_refusal_here_is_a_graded_out_of_envelope_one(self) -> None:
        assert issubclass(PreferenceDataUnavailable, EngineRefusal)
        assert PreferenceDataUnavailable("x").describe()["code"] == "out-of-envelope"
        assert PreferenceDataUnavailable("x").describe()["route_to"] == []

    def test_a_pair_no_rung_serves_is_still_a_different_refusal(self) -> None:
        with pytest.raises(UnsupportedJob):
            select_adapter("text-to-image", "dpo", SERVED_LADDER)


class TestItRunsEndToEnd:
    """The round trip: an admitted job, a real optimization, a §6 stream, and weights on disk."""

    def test_a_dpo_job_trains_to_a_terminal_event(self, tmp_path: Path) -> None:
        events = list(run(preference_job(), ladder=(wired(tmp_path),)))
        steps = [event for event in events if not event.terminal]
        terminal = events[-1]
        assert [event.step for event in steps] == list(range(1, 13))
        assert terminal.terminal is True and terminal.step == 13
        assert terminal.model == lineage.mint_model_id(preference_job())
        assert terminal.weights and terminal.artifacts is not None

    def test_the_telemetry_is_a_preference_curve_the_engine_computed(self, tmp_path: Path) -> None:
        """Not a fixture: the loss falls and the implicit reward margin grows, step by step."""
        events = [e for e in run(preference_job(), ladder=(wired(tmp_path),)) if not e.terminal]
        losses = [event.metrics["train_loss"] for event in events]
        margins = [event.metrics["reward_margin"] for event in events]
        assert losses == sorted(losses, reverse=True) and losses[-1] < losses[0]
        assert margins == sorted(margins) and margins[-1] > 1.0
        assert all("reward_accuracy" in event.metrics for event in events)

    def test_it_leaves_a_real_weights_file_behind(self, tmp_path: Path) -> None:
        """The artifact this tasklist is about — parsed back, with the trained numbers in it."""
        source = ReferenceLauncher(work_dir=tmp_path)
        adapter = PreferenceAdapter(run_source=source, records_fetch=records_fetch())
        job = preference_job()
        events = list(run(job, ladder=(adapter,)))
        weights = source.run_dir(job) / reference_dpo.WEIGHTS_FILENAME
        assert weights.is_file()
        blob = weights.read_bytes()
        (length,) = struct.unpack("<Q", blob[:8])
        header = json.loads(blob[8 : 8 + length])
        vocab = json.loads(header["__metadata__"]["vocab"])
        assert header[reference_dpo.TENSOR_NAME]["shape"] == [len(vocab)]
        assert len(vocab) > 50  # the corpus's tokens, not a placeholder
        assert events[-1].step == 13

    def test_the_engine_ran_out_of_process_on_the_job_it_was_given(self, tmp_path: Path) -> None:
        """The run config on disk is the evidence: this job's pairs, this job's knobs (ADR-0001)."""
        source = ReferenceLauncher(work_dir=tmp_path)
        job = preference_job()
        adapter = PreferenceAdapter(run_source=source, records_fetch=records_fetch())
        list(run(job, ladder=(adapter,)))
        config = json.loads((source.run_dir(job) / "run-config.json").read_text(encoding="utf-8"))
        assert len(config["pairs"]) == 8
        assert config["run"] == lineage.mint_model_id(job)
        assert config["seed"] == job["seed"]

    def test_the_same_job_mints_the_same_model_and_a_re_run_a_different_one(
        self, tmp_path: Path
    ) -> None:
        """KFT §5.2/FT-C is engine-independent: which rung ran the job never changes its ids."""
        first = list(run(preference_job(), ladder=(wired(tmp_path),)))[-1]
        again = list(run(preference_job(), ladder=(wired(tmp_path),)))[-1]
        rerun = preference_job(job="orchestrator:activity:ft-run/pref02")
        retrain = list(run(rerun, ladder=(wired(tmp_path),)))[-1]
        assert first.model == again.model
        assert retrain.model != first.model

    def test_the_terminal_event_carries_the_five_three_export_matrix(self, tmp_path: Path) -> None:
        """A preference run's outputs are the ordinary §5.3 ones — no rung-specific special case."""
        terminal = list(run(preference_job(), ladder=(wired(tmp_path),)))[-1]
        bundle = terminal.artifacts
        assert bundle is not None
        assert [asset.role for asset in bundle.weights] == ["adapter"]
        assert bundle.weights[0].media_type == "application/vnd.koine.model+safetensors"
        assert all(asset.lineage for asset in bundle.weights)


class TestTheOfflineStandIn:
    def test_the_built_in_records_fetch_fetches_nothing(self) -> None:
        """A build with no fabric to dial does not invent rows (see :func:`no_records`)."""
        assert no_records(PREFERENCE_ASSET) == ()

    def test_a_job_pointing_elsewhere_resolves_to_nothing(self) -> None:
        """The stand-in serves one id; a different corpus is not silently substituted for it."""
        job = preference_job(dataset={"records": ["other:asset:blake3-zz"]})
        with pytest.raises(PreferenceDataUnavailable):
            PreferenceAdapter(records_fetch=records_fetch()).prepare_data(job)

    def test_prepared_data_carries_no_pairs_for_the_supervised_rungs(self) -> None:
        """The preference join is the `dpo` rung's alone — every other rung leaves it empty."""
        assert PreparedData().pairs == ()


class TestOverTheServedSurface:
    """The same run over HTTP — `invoke` streams §6 NDJSON, not a 501 (KCB §4, KFT §6).

    Wired through ``app.dependency_overrides[get_ladder]``, which is the seam a deployment
    configures. The **shipped** default ladder now wires this engine too
    (:func:`~agora_trainer.runner.reference_ladder`) — what it does not have is a deployment's
    `fetch:asset` path, so the served build refuses a `dpo` job over its *data* rather than over
    the provider being hollow. This test overrides only to point the fetch at the offline corpus;
    nothing about the run is test-only except which records the fetch could reach.
    """

    def test_invoke_streams_a_real_preference_run(self, tmp_path: Path) -> None:
        client = TestClient(app)
        app.dependency_overrides[get_ladder] = lambda: (wired(tmp_path),)
        try:
            response = client.post(INVOKE_PATH, json=preference_job())
        finally:
            app.dependency_overrides.pop(get_ladder, None)
        assert response.status_code == 200, response.text
        events = [json.loads(line) for line in response.text.splitlines() if line]
        assert [event["step"] for event in events] == list(range(1, 14))
        assert events[-1]["terminal"] is True
        assert events[-1]["model"].startswith("agora:model:ft-")
        losses = [e["metrics"]["train_loss"] for e in events if not e.get("terminal")]
        assert losses == sorted(losses, reverse=True)

    def test_the_shipped_default_refuses_over_the_data_not_over_the_provider(self) -> None:
        """The served default has the engine and not the corpus — and says exactly that.

        The distinction this whole tasklist is about: ``engine-not-configured`` is a statement
        about the *provider* (there is nothing here that trains), ``preference-pairs-unavailable``
        is a statement about the *job* (nothing behind its `dataset.records[]` resolved). A stock
        deployment now gives the second, which is a refusal a producer can act on.
        """
        client = TestClient(app)
        app.dependency_overrides.pop(get_ladder, None)
        response = client.post(INVOKE_PATH, json=preference_job())
        assert response.status_code == 501
        problem = response.json()["problems"][0]
        assert problem["code"] == "preference-pairs-unavailable"
        assert problem["path"] == "/dataset/records"
        assert PREFERENCE_ASSET in problem["message"]  # which ref was read, and came back empty
