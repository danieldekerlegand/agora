"""The scale bound — what *small* means here, and a job inside it running for real.

The provider's refusal used to have one shape: nothing was wired, so ``engine-not-configured`` was
the whole answer for every job at every size. An engine **is** wired now, and it is a small one, so
the honest answer has a size in it. This file is the first half of saying so:
:data:`~agora_trainer.scale.SMALL_JOB` names the bound on every axis a job carries, and
:class:`TestAJobInsideTheBoundRuns` drives a job that fits it end to end through the ladder's one
seam — the out-of-process launcher — and reads back numbers the engine computed.

The second half is here too, and it is where the bound stops being a comment:
:class:`TestAJobOutsideTheBoundIsRefusedForScale` drives the *same* rung with a job one axis too
big and gets a refusal — ``out-of-scale``, not ``engine-not-configured``, because an engine is
wired and telling a caller to wire one would send it to fix what is already fixed. The pairing is
the assertion. A happy path alone shows a run and a refusal alone shows a refusal; only both, on
one ladder, show that the boundary MOVED rather than vanished. And
:class:`TestTheEnvelopeAdvertisesExactlyWhatRuns` closes it at the other end: the figures the
refusal quotes are the figures the capability published before the job was ever dispatched.

Offline throughout: the corpus is ``tests/data/preference-pairs.jsonl``, the engine is a subprocess
of this interpreter, and no accelerator is touched — which is the claim the bound exists to size.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

import pytest

from agora_trainer import reference_dpo
from agora_trainer.diffusers import DiffusersAdapter
from agora_trainer.engine import (
    REFUSAL_GRADE,
    EngineNotConfigured,
    OutOfScale,
    envelope,
)
from agora_trainer.launcher import ReferenceLauncher
from agora_trainer.llama_factory import LlamaFactoryAdapter, recorded_text_run
from agora_trainer.modality import METHODS
from agora_trainer.preference import PreferenceAdapter
from agora_trainer.runner import reference_ladder, run
from agora_trainer.scale import (
    DEFAULT_SEQ_LEN,
    SMALL_JOB,
    TEXTS_PER_ROW,
    ScaleBound,
    measure,
    seq_len_of,
)
from conftest import preference_job, preference_rows, records_fetch, shipped_ladder

#: The rows the fixture corpus resolves to — the figure the bound measures ``max_rows`` against.
ROWS = len(preference_rows())


def wired(tmp_path: Path) -> PreferenceAdapter:
    """The shipped rung with the real launcher behind it, writing into a scratch directory."""
    return PreferenceAdapter(
        run_source=ReferenceLauncher(work_dir=tmp_path), records_fetch=records_fetch()
    )


class TestTheBoundIsStated:
    """A bound a caller can read is the difference between a limit and a surprise."""

    def test_it_names_the_engine_and_the_method_it_covers(self) -> None:
        assert SMALL_JOB.engine == "agora-reference-dpo"
        assert SMALL_JOB.methods == ("dpo",)

    def test_every_axis_carries_a_number_rather_than_a_word(self) -> None:
        """`small` is not a bound. Each axis is a figure a job can be checked against."""
        published = SMALL_JOB.describe()
        assert published == {
            "max_parameters": SMALL_JOB.max_parameters,
            "max_steps": SMALL_JOB.max_steps,
            "max_rows": SMALL_JOB.max_rows,
            "max_seq_len": SMALL_JOB.max_seq_len,
            "tiers": ["local"],
        }
        assert all(isinstance(value, int) and value > 0 for value in list(published.values())[:4])

    def test_the_model_size_it_names_is_a_small_model_by_any_reading(self) -> None:
        """Four orders of magnitude below the 3B-class base a portable job names (KFT §3.3)."""
        assert SMALL_JOB.max_parameters == 65_536

    def test_it_is_local_compute_only(self) -> None:
        """The tier that needs no funded deployment — which is the whole of what is bound here."""
        assert SMALL_JOB.tiers == ("local",)

    def test_the_sequence_length_default_mirrors_the_engine_it_bounds(self) -> None:
        """Pinned by value because the provider never imports the engine (agora ADR-0001).

        A job that states no ``max_seq_len`` still has one — the engine's default — and the
        model-size ceiling is computed on the run that will actually happen, so the two constants
        have to agree. Nothing but this assertion keeps them agreeing.
        """
        assert DEFAULT_SEQ_LEN == reference_dpo.DEFAULT_MAX_SEQ_LEN
        assert seq_len_of({}) == reference_dpo.DEFAULT_MAX_SEQ_LEN


class TestTheBoundBelongsToTheRungThatHasAnEngine:
    """It is a statement about wired compute, so an unwired rung states none."""

    def test_the_shipped_ladder_binds_it_to_the_engine_agora_runs(self) -> None:
        bound = [rung.scale for rung in reference_ladder() if rung.scale is not None]
        assert bound == [SMALL_JOB]

    def test_the_rungs_with_no_engine_behind_them_state_no_bound(self) -> None:
        assert LlamaFactoryAdapter().scale is None
        assert DiffusersAdapter().scale is None

    def test_a_deployment_with_bigger_compute_states_its_own(self) -> None:
        """The bound is constructed into the rung, not baked into the engine module.

        That is what keeps it honest under a GPU launcher: the same engine behind more compute
        takes a bigger job, and it says so here rather than by everyone agreeing to ignore a
        constant.
        """
        bigger = ScaleBound(
            engine="agora-reference-dpo",
            methods=("dpo",),
            max_parameters=2**24,
            max_steps=10_000,
            max_rows=1_000_000,
            max_seq_len=8192,
        )
        assert PreferenceAdapter(scale=bigger).scale is bigger
        assert PreferenceAdapter(scale=None).scale is None


class TestTheCanonicalJobIsInsideIt:
    """The job the two-provider split hands over fits the bound — on every axis, not on average."""

    def test_it_fits(self) -> None:
        assert measure(SMALL_JOB, preference_job(), rows=ROWS) is None

    def test_each_axis_has_room_left(self) -> None:
        job = preference_job()
        assert job["compute"]["class"] == "local-mps"
        assert job["hyperparams"]["epochs"] <= SMALL_JOB.max_steps
        assert seq_len_of(job) <= SMALL_JOB.max_seq_len
        assert SMALL_JOB.max_rows >= ROWS
        assert ROWS * TEXTS_PER_ROW * seq_len_of(job) <= SMALL_JOB.max_parameters


class TestAJobInsideTheBoundRuns:
    """The claim the bound is attached to: inside it, a job trains here, now, on this host."""

    def test_it_completes_through_the_launcher_to_a_terminal_event(self, tmp_path: Path) -> None:
        """The ordinary path — admission, the §9 ladder, the §6 stream — with no shortcuts in it."""
        job = preference_job()
        assert measure(SMALL_JOB, job, rows=ROWS) is None
        events = list(run(job, ladder=(wired(tmp_path),)))
        steps = [event for event in events if not event.terminal]
        assert [event.step for event in steps] == list(range(1, job["hyperparams"]["epochs"] + 1))
        assert events[-1].terminal is True
        assert (events[-1].model or "").startswith("agora:model:ft-")

    def test_the_per_step_records_are_computed_rather_than_replayed(self, tmp_path: Path) -> None:
        """Every step carries the preference objective's own numbers, and they move.

        A replayed fixture would also produce a monotone stream, so the assertion that separates
        them is *which* metrics arrive: the LLaMA-Factory recording reports a supervised loss, and
        no run of it could report an implicit reward margin, because nothing computed one.
        """
        steps = [e for e in run(preference_job(), ladder=(wired(tmp_path),)) if not e.terminal]
        assert {"train_loss", "reward_margin", "reward_accuracy", "grad_norm", "lr"} <= set(
            steps[0].metrics
        )
        assert len({step.metrics["train_loss"] for step in steps}) == len(steps)
        replayed = recorded_text_run()
        assert not any("reward_margin" in record.metrics for record in replayed)
        assert [step.step for step in steps] != [record.step for record in replayed]

    def test_the_model_it_trained_is_inside_the_size_the_bound_published(
        self, tmp_path: Path
    ) -> None:
        """The model-size row checked against the file, not against the arithmetic predicting it.

        The provider bounds parameters from above — rows × three texts × ``max_seq_len`` — without
        tokenizing anything, because it does not import the engine. This is the only place the two
        meet: the weights the engine actually wrote, parsed back, and counted.
        """
        source = ReferenceLauncher(work_dir=tmp_path)
        job = preference_job()
        list(run(job, ladder=(PreferenceAdapter(source, records_fetch=records_fetch()),)))
        blob = (source.run_dir(job) / reference_dpo.WEIGHTS_FILENAME).read_bytes()
        (length,) = struct.unpack("<Q", blob[:8])
        header = json.loads(blob[8 : 8 + length])
        (parameters,) = header[reference_dpo.TENSOR_NAME]["shape"]
        assert 0 < parameters <= ROWS * TEXTS_PER_ROW * seq_len_of(job)
        assert parameters <= SMALL_JOB.max_parameters


class TestAJobOutsideTheBoundIsRefusedForScale:
    """The other half. The bound NARROWED the refusal — it did not delete it.

    ``engine-not-configured`` was the honest answer while nothing was wired, and the failure this
    guards against is the one where wiring an engine quietly turns every refusal into a run: a
    provider that took a 10,000-step job on a pure-Python CPU trainer would not have widened its
    capability, it would have replaced a legible refusal with a hang. So a job past the bound is
    still refused, still ``out-of-envelope`` (KFT §8.1 lists **scale** in that grade), and now with
    a code that says *why* — and the two codes cannot both be right about the same job, which is
    what :meth:`TestTheRefusalNarrowedRatherThanVanished` asserts directly.
    """

    def outsized(self, **hyperparams: Any) -> dict[str, Any]:
        """The canonical job with one axis pushed past the bound, and nothing else changed."""
        job = preference_job(job="orchestrator:activity:ft-run/outsized")
        job["hyperparams"] = {**job["hyperparams"], **hyperparams}
        return job

    def test_one_job_runs_and_one_refuses_on_the_same_ladder(self, tmp_path: Path) -> None:
        """Both sides, one rung, one corpus — so the difference is the size and nothing else.

        Asserted as a pair rather than in two files: a happy path on its own shows a run, and a
        refusal on its own shows a refusal, but only the pair shows a *boundary*.
        """
        rung = wired(tmp_path)
        inside = preference_job()
        assert measure(SMALL_JOB, inside, rows=ROWS) is None
        assert list(run(inside, ladder=(rung,)))[-1].terminal is True

        outside = self.outsized(epochs=SMALL_JOB.max_steps + 1)
        assert measure(SMALL_JOB, outside, rows=ROWS) is not None
        with pytest.raises(OutOfScale) as refused:
            run(outside, ladder=(rung,))
        assert refused.value.problem_code == "out-of-scale"

    def test_the_refusal_narrowed_rather_than_vanished(self, tmp_path: Path) -> None:
        """One job, two deployments, two codes — which is the whole shape of the narrowing.

        Unwired, the answer is still ``engine-not-configured``: nothing there can run anything, at
        any size, and that is what the caller must fix. Wired, that answer would be false — an
        engine IS configured — so the same job gets the code for the fact that is actually true.
        Neither deployment runs it, which is the part that must not change.
        """
        outside = self.outsized(epochs=SMALL_JOB.max_steps + 1)
        with pytest.raises(EngineNotConfigured) as unwired:
            run(outside, ladder=(PreferenceAdapter(records_fetch=records_fetch()),))
        with pytest.raises(OutOfScale) as bound:
            run(outside, ladder=(wired(tmp_path),))
        assert unwired.value.problem_code == "engine-not-configured"
        assert bound.value.problem_code == "out-of-scale"
        # Same grade, so both stay re-routable: §8.1 puts ports, modality AND scale in it.
        assert unwired.value.describe()["code"] == bound.value.describe()["code"] == REFUSAL_GRADE
        assert "no engine is configured" in str(unwired.value)
        assert "not about configuration" in str(bound.value)

    def test_it_names_the_axis_that_overran_rather_than_a_fixed_field(self, tmp_path: Path) -> None:
        """§8.1 asks for the offending field path, and "too big" has four of them here.

        A refusal fixed on ``/modality`` — which is what the selection refusals point at — would
        tell a caller its job is too big and let it guess which number to change.
        """
        rung = wired(tmp_path)
        with pytest.raises(OutOfScale) as steps:
            run(self.outsized(epochs=SMALL_JOB.max_steps + 1), ladder=(rung,))
        assert steps.value.describe()["problems"][0]["path"] == "/hyperparams/epochs"
        assert steps.value.overrun.requested == SMALL_JOB.max_steps + 1
        assert steps.value.overrun.allowed == SMALL_JOB.max_steps

        with pytest.raises(OutOfScale) as tokens:
            run(self.outsized(max_seq_len=SMALL_JOB.max_seq_len + 1), ladder=(rung,))
        assert tokens.value.describe()["problems"][0]["path"] == "/hyperparams/max_seq_len"

    def test_a_corpus_past_the_row_ceiling_is_refused_on_the_resolved_count(
        self, tmp_path: Path
    ) -> None:
        """The row axis is measured on what came back, not on what the header claimed.

        So it is the second pass — after the fetch — and the job document is untouched: the same
        manifest that runs against eight rows refuses against three hundred.
        """
        crowd = preference_rows() * 40  # 320 rows: past `max_rows`, from an unchanged job
        assert SMALL_JOB.max_rows < len(crowd)
        rung = PreferenceAdapter(
            run_source=ReferenceLauncher(work_dir=tmp_path), records_fetch=records_fetch(crowd)
        )
        with pytest.raises(OutOfScale) as refused:
            run(preference_job(), ladder=(rung,))
        assert refused.value.overrun.axis == "training rows"
        assert refused.value.overrun.requested == len(crowd)

    def test_a_model_bigger_than_the_ceiling_is_refused_before_it_is_built(
        self, tmp_path: Path
    ) -> None:
        """Rows inside `max_rows` can still describe a model past `max_parameters`.

        Sixteen rows of 2048-token responses bound the engine's vocabulary at 98,304 logits — half
        again the published ceiling — and the provider knows that without tokenizing a byte, which
        is the only way it *can* know it (it does not import the engine, agora ADR-0001).
        """
        rows = preference_rows() * 2  # 16 rows: inside `max_rows`, past `max_parameters`
        assert SMALL_JOB.max_rows >= len(rows)
        rung = PreferenceAdapter(
            run_source=ReferenceLauncher(work_dir=tmp_path), records_fetch=records_fetch(rows)
        )
        with pytest.raises(OutOfScale) as refused:
            run(preference_job(), ladder=(rung,))
        assert refused.value.overrun.axis == "model size"
        assert refused.value.overrun.requested == len(rows) * TEXTS_PER_ROW * 2048

    def test_a_placement_this_engine_has_no_compute_for_is_refused_before_the_fetch(
        self, tmp_path: Path
    ) -> None:
        """The first pass. A rented A100 is not a bigger version of this deployment's local tier.

        Refused before a byte of corpus is fetched, so a deployment whose `fetch:asset` cannot
        reach the data does not answer ``preference-pairs-unavailable`` and hide the real reason —
        repairing the fetch would leave this job exactly as un-runnable as it was.
        """
        job = preference_job(compute={"class": "single-gpu-a100-80gb", "egress": "exportable"})
        fetched: list[str] = []

        def counting_fetch(ref: str) -> list[dict[str, Any]]:
            fetched.append(ref)
            return preference_rows()

        rung = PreferenceAdapter(
            run_source=ReferenceLauncher(work_dir=tmp_path), records_fetch=counting_fetch
        )
        with pytest.raises(OutOfScale) as refused:
            run(job, ladder=(rung,))
        assert refused.value.describe()["problems"][0]["path"] == "/compute/class"
        assert refused.value.overrun.axis == "placement"
        assert fetched == []

    def test_the_engine_is_never_started_for_a_job_past_the_bound(self, tmp_path: Path) -> None:
        """The point of a bound stated up front: nothing runs, so nothing has to be killed.

        Discovering the ceiling by watching a pure-Python trainer fail to finish is the outcome
        the whole of :mod:`agora_trainer.scale` exists to replace.
        """
        source = ReferenceLauncher(work_dir=tmp_path)
        job = self.outsized(epochs=SMALL_JOB.max_steps + 1)
        rung = PreferenceAdapter(source, records_fetch=records_fetch())
        with pytest.raises(OutOfScale):
            run(job, ladder=(rung,))
        assert not source.run_dir(job).exists()

    def test_a_rung_that_states_no_bound_refuses_nothing_for_scale(self, tmp_path: Path) -> None:
        """``scale=None`` is a promise to run whatever arrives, and it is kept.

        The enforcement is generic over the ladder, so this is the one thing that keeps it from
        inventing a ceiling for a deployment that declared none — a GPU rung wired here would
        otherwise be silently held to the CPU engine's numbers.
        """
        rung = PreferenceAdapter(
            run_source=ReferenceLauncher(work_dir=tmp_path),
            records_fetch=records_fetch(),
            scale=None,
        )
        huge = self.outsized(epochs=SMALL_JOB.max_steps + 1)
        events = list(run(huge, ladder=(rung,)))
        assert len([event for event in events if not event.terminal]) == SMALL_JOB.max_steps + 1


class TestTheEnvelopeAdvertisesExactlyWhatRuns:
    """The published row carries the size, so the ceiling is readable before it is hit.

    ``runs: true`` with no figures on it is the advertise-then-refuse shape KFT §2/§8.1 exist to
    prevent — it promises a `dpo` trainer at whatever scale the caller has in mind. The row that
    runs carries :meth:`ScaleBound.describe`, and the rows that refuse carry nothing, because the
    size a refused method would have taken is not a fact.
    """

    def test_the_row_that_runs_publishes_the_bound_it_is_measured_against(self) -> None:
        rows = envelope("text-generation", METHODS, shipped_ladder())
        running = [row for row in rows if row.runs]
        assert [row.method for row in running] == ["dpo"]
        assert running[0].scale is SMALL_JOB
        assert all(row.scale is None for row in rows if not row.runs)

    def test_the_figures_published_are_the_ones_a_refusal_quotes(self, tmp_path: Path) -> None:
        """One fact, stated twice — which is the only way the two surfaces cannot drift."""
        published = next(
            row for row in envelope("text-generation", METHODS, shipped_ladder()) if row.runs
        )
        assert published.scale is not None
        job = preference_job()
        job["hyperparams"] = {**job["hyperparams"], "epochs": published.scale.max_steps + 1}
        with pytest.raises(OutOfScale) as refused:
            run(job, ladder=(wired(tmp_path),))
        assert refused.value.bound.describe() == published.scale.describe()
        assert str(published.scale.max_steps) in str(refused.value)
