"""The scale bound — what *small* means here, and a job inside it running for real.

The provider's refusal used to have one shape: nothing was wired, so ``engine-not-configured`` was
the whole answer for every job at every size. An engine **is** wired now, and it is a small one, so
the honest answer has a size in it. This file is the first half of saying so:
:data:`~agora_trainer.scale.SMALL_JOB` names the bound on every axis a job carries, and
:class:`TestAJobInsideTheBoundRuns` drives a job that fits it end to end through the ladder's one
seam — the out-of-process launcher — and reads back numbers the engine computed.

The second half (a job *outside* the bound, refused for scale rather than for configuration) is the
story after this one; a bound nothing is measured against is a comment, and this file is written so
that adding the refusal adds assertions rather than rewriting these.

Offline throughout: the corpus is ``tests/data/preference-pairs.jsonl``, the engine is a subprocess
of this interpreter, and no accelerator is touched — which is the claim the bound exists to size.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path

from agora_trainer import reference_dpo
from agora_trainer.diffusers import DiffusersAdapter
from agora_trainer.launcher import ReferenceLauncher
from agora_trainer.llama_factory import LlamaFactoryAdapter, recorded_text_run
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
from conftest import preference_job, preference_rows, records_fetch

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
