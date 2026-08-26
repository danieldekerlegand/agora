"""The launcher — the process boundary agora ADR-0001 makes ``run_source`` mean.

Two things have to hold here and neither is about training. First, that the boundary is real: the
launcher names its engine as a string and reaches it with ``python -m``, so this file is where that
string is pinned against the engine's own constants — an indirection nothing checks is an
indirection that eventually names the wrong module. Second, that the launcher behaves like a
launcher: it writes the config it hands the engine, it streams rather than buffers, it turns a
crash into a *failure* (never a refusal), and it does not leak a process when a consumer walks away.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from agora_trainer import launcher, lineage, reference_dpo
from agora_trainer.engine import PreparedData
from agora_trainer.pairing import PreferencePair
from conftest import preference_job

PAIRS = (
    PreferencePair(prompt="a b", chosen="the good response", rejected="the poor response"),
    PreferencePair(prompt="c d", chosen="another good one", rejected="another poor one"),
)
PREPARED = PreparedData(pairs=PAIRS, cardinality=len(PAIRS))


class TestTheBoundaryIsReal:
    """The launcher must not import the engine — so the names it uses instead have to be right."""

    def test_it_names_the_engine_module_that_exists(self) -> None:
        assert launcher.ENGINE_MODULE == reference_dpo.ENGINE_MODULE
        assert launcher.ENGINE_NAME == reference_dpo.ENGINE_NAME

    def test_the_line_protocol_discriminators_agree_across_the_pipe(self) -> None:
        assert launcher.STEP_RECORD == reference_dpo.STEP_RECORD
        assert launcher.ARTIFACT_RECORD == reference_dpo.ARTIFACT_RECORD

    def test_the_launcher_module_imports_nothing_from_the_engine(self) -> None:
        """Grepped, not inferred: the boundary is only a boundary while this stays true."""
        source = Path(launcher.__file__).read_text(encoding="utf-8")
        assert "import reference_dpo" not in source
        assert "from .reference_dpo" not in source


class TestTheHandoff:
    def test_it_writes_the_config_the_engine_is_run_with(self, tmp_path: Path) -> None:
        """A run reproducible by hand: the config on disk IS the argument the engine received."""
        job = preference_job()
        source = launcher.ReferenceLauncher(work_dir=tmp_path)
        list(source(job, PREPARED))
        written = json.loads((source.run_dir(job) / launcher.CONFIG_FILENAME).read_text())
        assert written["seed"] == job["seed"]
        assert written["hyperparams"] == job["hyperparams"]
        assert [pair["chosen"] for pair in written["pairs"]] == [p.chosen for p in PAIRS]

    def test_the_config_carries_data_and_knobs_but_not_the_job(self, tmp_path: Path) -> None:
        """The engine never sees the manifest whose gate decisions it could contradict."""
        source = launcher.ReferenceLauncher(work_dir=tmp_path)
        config = source.config_for(preference_job(), PREPARED)
        assert set(config) == {"run", "pairs", "hyperparams", "seed", "out_dir"}
        assert "compute" not in config and "dataset" not in config

    def test_the_run_directory_is_the_reproducibility_anchor(self, tmp_path: Path) -> None:
        """KFT §5.2/FT-C: same anchor, same directory; a different job, a different one."""
        source = launcher.ReferenceLauncher(work_dir=tmp_path)
        job = preference_job()
        assert source.run_dir(job).name == lineage.mint_model_id(job).rsplit(":", 1)[-1]
        assert source.run_dir(job) != source.run_dir(preference_job(seed=99))


class TestTheStream:
    def test_it_yields_one_step_record_per_engine_step(self, tmp_path: Path) -> None:
        job = preference_job(hyperparams={"epochs": 5, "lr": 50})
        records = list(launcher.ReferenceLauncher(work_dir=tmp_path)(job, PREPARED))
        assert [record.step for record in records] == [1, 2, 3, 4, 5]
        assert all(record.ts and "train_loss" in record.metrics for record in records)

    def test_the_last_record_carries_the_digest_of_the_file_that_was_written(
        self, tmp_path: Path
    ) -> None:
        """A checkpoint that names bytes which exist — the reason the final step is held back."""
        job = preference_job(hyperparams={"epochs": 3, "lr": 50})
        source = launcher.ReferenceLauncher(work_dir=tmp_path)
        records = list(source(job, PREPARED))
        weights = source.run_dir(job) / reference_dpo.WEIGHTS_FILENAME
        assert weights.is_file()
        assert records[-1].checkpoint
        assert records[-1].checkpoint == _digest(weights)
        assert [record.checkpoint for record in records[:-1]] == [None, None]

    def test_nothing_is_spawned_until_the_stream_is_read(self, tmp_path: Path) -> None:
        """A generator, not a blocking call: the engine starts when a consumer starts reading."""
        job = preference_job(hyperparams={"epochs": 3, "lr": 50})
        source = launcher.ReferenceLauncher(work_dir=tmp_path)
        stream = source(job, PREPARED)
        assert not source.run_dir(job).exists()
        assert next(stream).step == 1
        assert (source.run_dir(job) / launcher.CONFIG_FILENAME).is_file()
        stream.close()


class TestWhenTheEngineFails:
    def test_a_non_zero_exit_is_a_failed_run_not_a_refusal(self, tmp_path: Path) -> None:
        """A crash is never "this provider does not do that" — see EngineLaunchFailed."""
        source = launcher.ReferenceLauncher(work_dir=tmp_path)
        with pytest.raises(launcher.EngineLaunchFailed) as caught:
            list(source(preference_job(), PreparedData()))  # no pairs: the engine cannot start
        assert caught.value.code == 1
        assert reference_dpo.ENGINE_NAME in str(caught.value)

    def test_an_unknown_module_fails_loudly(self, tmp_path: Path) -> None:
        source = launcher.ReferenceLauncher(work_dir=tmp_path, module="agora_trainer.no_such")
        with pytest.raises(launcher.EngineLaunchFailed):
            list(source(preference_job(), PREPARED))

    def test_noise_on_stdout_is_skipped_rather_than_fatal(self, tmp_path: Path) -> None:
        """A real trainer prints banners and warnings; the launcher reads past them."""
        assert launcher._parse("Loading checkpoint shards:  50%|#####     |\n") is None
        assert launcher._parse("\n") is None
        assert launcher._parse("[1, 2, 3]\n") is None
        assert launcher._parse('{"record":"step","step":4}\n') == {"record": "step", "step": 4}


def _digest(path: Path) -> str:
    return f"sha256:{hashlib.sha256(path.read_bytes()).hexdigest()}"
