"""The reference DPO engine — the arithmetic, the artifact, and the process contract.

This file tests the *engine*, not the provider: it drives
:mod:`agora_trainer.reference_dpo` directly and, at the end, through the ``python -m`` entry
point a launcher actually uses. What it has to establish is the claim the tasklist turns on —
that something real runs — so the assertions are about the objective moving, the gradient being
the objective's own, and a file of weights existing afterwards with the trained numbers in it.

Nothing here needs a GPU, a network call or a paid provider; the whole file runs in well under a
second on a laptop CPU, which is the bar agora's gates are held to.
"""

from __future__ import annotations

import hashlib
import json
import math
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

from agora_trainer import reference_dpo as engine
from conftest import preference_rows

PAIRS = engine.read_pairs(preference_rows())


def read_safetensors(path: Path) -> tuple[dict[str, Any], list[float]]:
    """Parse the file back the way the `safetensors` library would — header, then the F32 buffer.

    Written out by hand for the same reason the engine writes it by hand: if the format is only
    ever read by the code that wrote it, "a real safetensors file" is an unchecked claim.
    """
    blob = path.read_bytes()
    (length,) = struct.unpack("<Q", blob[:8])
    header = json.loads(blob[8 : 8 + length].decode("utf-8"))
    entry = header[engine.TENSOR_NAME]
    start, end = entry["data_offsets"]
    payload = blob[8 + length :][start:end]
    return header, list(struct.unpack(f"<{(end - start) // 4}f", payload))


class TestTheDataItReads:
    def test_the_offline_corpus_yields_complete_preference_pairs(self) -> None:
        assert len(PAIRS) == 8
        assert all(pair.chosen and pair.rejected and pair.prompt for pair in PAIRS)

    def test_a_row_missing_a_side_is_not_a_pair(self) -> None:
        """Half a preference is not a preference — it is a supervised example wearing the name."""
        rows = [{"prompt": "p", "chosen": "only the good one"}, {"prompt": "q", "rejected": "x"}]
        assert engine.read_pairs(rows) == ()


class TestTheObjective:
    """The DPO loss and its gradient, checked against arithmetic rather than against itself."""

    def test_it_starts_at_ln_two_when_the_policy_is_the_reference(self) -> None:
        """`-log σ(0)`: at θ = θ_ref every margin is zero — where DPO begins, by definition."""
        vocab = engine.vocabulary(PAIRS)
        theta = engine.initial_policy(len(vocab), seed=7)
        index = {token: position for position, token in enumerate(vocab)}
        rows = engine._compile(PAIRS, index, engine.DEFAULT_MAX_SEQ_LEN)
        batch = engine.evaluate(theta, rows, engine._log_softmax(theta), beta=0.1)
        assert batch.loss == pytest.approx(math.log(2))
        assert batch.margin == pytest.approx(0.0)

    def test_the_reported_gradient_matches_a_numeric_one(self) -> None:
        """A finite-difference check: the closed form is the derivative of the loss it reports."""
        vocab = engine.vocabulary(PAIRS)
        index = {token: position for position, token in enumerate(vocab)}
        rows = engine._compile(PAIRS, index, engine.DEFAULT_MAX_SEQ_LEN)
        theta = engine.initial_policy(len(vocab), seed=3)
        reference = engine._log_softmax(theta)
        theta = [value + 0.3 * (position % 5) for position, value in enumerate(theta)]
        analytic = engine.evaluate(theta, rows, reference, beta=0.1).gradient
        epsilon = 1e-6
        for position in (0, len(vocab) // 3, len(vocab) - 1):
            nudged_up = list(theta)
            nudged_up[position] += epsilon
            nudged_down = list(theta)
            nudged_down[position] -= epsilon
            numeric = (
                engine.evaluate(nudged_up, rows, reference, beta=0.1).loss
                - engine.evaluate(nudged_down, rows, reference, beta=0.1).loss
            ) / (2 * epsilon)
            assert analytic[position] == pytest.approx(numeric, abs=1e-6)


class TestTheRun:
    def test_the_loss_falls_and_the_reward_margin_grows(self) -> None:
        """Optimization, not a recording: every step improves the objective it just measured."""
        _, _, log = engine.train(PAIRS, engine.Hyperparams(epochs=12, lr=50.0), seed=42)
        losses = [step.metrics["train_loss"] for step in log]
        margins = [step.metrics["reward_margin"] for step in log]
        assert [step.step for step in log] == list(range(1, 13))
        assert losses == sorted(losses, reverse=True) and losses[-1] < losses[0]
        assert margins == sorted(margins) and margins[-1] > margins[0]
        assert log[-1].metrics["reward_accuracy"] == 1.0

    def test_the_learning_rate_decays_to_the_schedule_it_reports(self) -> None:
        _, _, log = engine.train(PAIRS, engine.Hyperparams(epochs=4, lr=1.0), seed=1)
        assert [step.metrics["lr"] for step in log] == [1.0, 0.75, 0.5, 0.25]

    def test_the_seed_is_the_reproducibility_anchor(self) -> None:
        """KFT §5.2: the same seed is the same run; a different seed is a different one."""
        first = engine.train(PAIRS, engine.Hyperparams(epochs=3), seed=42)[0]
        again = engine.train(PAIRS, engine.Hyperparams(epochs=3), seed=42)[0]
        other = engine.train(PAIRS, engine.Hyperparams(epochs=3), seed=43)[0]
        assert first == again
        assert first != other

    def test_a_transformer_scale_learning_rate_is_honoured_verbatim(self) -> None:
        """A job authored for a 3B model trains here and barely moves — visibly, not silently.

        The engine will not rescale a caller's hyperparameter onto its own parameter scale. The
        run is real either way; what changes is how far it gets, and the telemetry says so.
        """
        _, _, timid = engine.train(PAIRS, engine.Hyperparams(epochs=12, lr=2e-4), seed=42)
        _, _, apt = engine.train(PAIRS, engine.Hyperparams(epochs=12, lr=50.0), seed=42)
        assert timid[-1].metrics["reward_margin"] < 0.001
        assert apt[-1].metrics["reward_margin"] > 1.0

    def test_an_empty_preference_set_cannot_start_a_run(self) -> None:
        with pytest.raises(engine.EngineError):
            engine.train((), engine.Hyperparams(), seed=1)


class TestTheArtifact:
    def test_it_writes_a_readable_safetensors_file_of_the_trained_weights(
        self, tmp_path: Path
    ) -> None:
        theta, vocab, _ = engine.train(PAIRS, engine.Hyperparams(epochs=6, lr=50.0), seed=42)
        artifact = engine.write_weights(tmp_path, theta, vocab, {"run": "agora:model:ft-test"})
        header, values = read_safetensors(Path(artifact.path))
        assert header[engine.TENSOR_NAME]["dtype"] == "F32"
        assert header[engine.TENSOR_NAME]["shape"] == [len(vocab)]
        assert json.loads(header["__metadata__"]["vocab"]) == list(vocab)
        assert header["__metadata__"]["engine"] == engine.ENGINE_NAME
        assert values == pytest.approx(theta, abs=1e-5)

    def test_the_reported_digest_is_the_file_on_disk(self, tmp_path: Path) -> None:
        """The artifact line is a claim about bytes; these are the bytes."""
        theta, vocab, _ = engine.train(PAIRS, engine.Hyperparams(epochs=2), seed=9)
        artifact = engine.write_weights(tmp_path, theta, vocab, {})
        blob = Path(artifact.path).read_bytes()
        assert artifact.bytes == len(blob)
        assert artifact.sha256 == f"sha256:{hashlib.sha256(blob).hexdigest()}"

    def test_the_same_run_writes_the_same_bytes(self, tmp_path: Path) -> None:
        digests = []
        for attempt in ("a", "b"):
            theta, vocab, _ = engine.train(PAIRS, engine.Hyperparams(epochs=4), seed=42)
            digests.append(
                engine.write_weights(tmp_path / attempt, theta, vocab, {"run": "x"}).sha256
            )
        assert digests[0] == digests[1]


class TestTheProcessContract:
    """What a launcher depends on: argv, stdout, exit code. Driven out of process, as it is used."""

    def test_it_runs_as_a_module_and_prints_steps_then_one_artifact(self, tmp_path: Path) -> None:
        config = {
            "run": "agora:model:ft-cli",
            "pairs": [
                {"prompt": p.prompt, "chosen": p.chosen, "rejected": p.rejected} for p in PAIRS
            ],
            "hyperparams": {"epochs": 5, "lr": 50},
            "seed": 42,
            "out_dir": str(tmp_path),
        }
        completed = subprocess.run(
            [sys.executable, "-m", engine.ENGINE_MODULE, "--config", "-"],
            input=json.dumps(config),
            capture_output=True,
            text=True,
            check=False,
        )
        assert completed.returncode == 0, completed.stderr
        records = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
        assert [r["record"] for r in records] == ["step"] * 5 + ["artifact"]
        assert (tmp_path / engine.WEIGHTS_FILENAME).is_file()
        assert records[-1]["path"] == str(tmp_path / engine.WEIGHTS_FILENAME)

    def test_a_run_that_cannot_start_exits_one_and_says_so_on_stderr(self) -> None:
        """Non-zero + stderr, never a plausible-looking empty run on stdout."""
        completed = subprocess.run(
            [sys.executable, "-m", engine.ENGINE_MODULE, "--config", "-"],
            input=json.dumps({"pairs": []}),
            capture_output=True,
            text=True,
            check=False,
        )
        assert completed.returncode == 1
        assert completed.stdout == ""
        assert engine.ENGINE_NAME in completed.stderr
