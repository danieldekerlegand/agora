"""The launcher — the thing agora ADR-0001 says someone has to build, built for one engine.

ADR-0001 adopted a real engine and put it **out of process**: "someone must build and maintain the
training image and the launcher that hands placed compute a config derived from the job's
`hyperparams` and streams its logs back". This is that launcher, in its smallest honest form. It
takes an admitted job plus its prepared data, writes a run config, spawns the engine as a separate
process, and turns each line the engine prints into a
:class:`~agora_trainer.engine.StepRecord`.

It is a **``run_source``** — the ladder's one extension point (KFT §9, ADR-0001) — in its callable
form, so a rung wired with it is `configured` and everything downstream (the §6 stream, the §5.3
export matrix, the §8 registration) is reached by the ordinary path rather than by a second one.

**The boundary is a process boundary, and this module keeps it.** Nothing here imports
:mod:`agora_trainer.reference_dpo`: the engine is named by module *string* and reached through
``python -m``, exactly as a LLaMA-Factory launcher would name a training image rather than import
torch. That is what makes the seam load-bearing instead of decorative — swap the two constants
below and the same launcher drives a different engine. ``tests/test_launcher.py`` pins the strings
against the engine's own constants, so the indirection cannot rot into a wrong name.

**What a real launcher adds on top of this one**, and this one does not pretend to have: placement
onto the compute :mod:`agora_trainer.placement` selected (this runs the engine on the host that
admitted the job), a container image, credentials, retry/resume from a checkpoint, and cancellation.
See ``docs/reference/reference-dpo-engine-gap.md``.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from collections.abc import Generator
from dataclasses import replace
from pathlib import Path
from typing import Any

from . import lineage
from .engine import PreparedData, StepRecord

#: The engine module this launcher spawns. A **string**, never an import: the whole point of
#: ``run_source`` is that the training runtime is not in the interpreter serving `/invoke`
#: (agora ADR-0001). ``tests/test_launcher.py`` asserts it names the module it says it does.
ENGINE_MODULE = "agora_trainer.reference_dpo"

#: The engine's stable name, as it appears in telemetry and the manifest's ``engine`` field.
ENGINE_NAME = "agora-reference-dpo"

#: The run config the launcher writes into the run directory and hands the engine — the artifact
#: that makes a run reproducible by hand (``python -m <engine> --config <this file>``).
CONFIG_FILENAME = "run-config.json"

#: The stdout record discriminators the engine emits, mirrored here for the same reason as the
#: module name: this side of the pipe parses them without importing the other side.
STEP_RECORD = "step"
ARTIFACT_RECORD = "artifact"

#: Where runs land when a deployment states no work directory.
DEFAULT_WORK_DIR_NAME = "agora-trainer-runs"


class EngineLaunchFailed(RuntimeError):
    """The engine process exited non-zero — a **failed run**, never a KFT §8.1 refusal.

    The distinction is the one agora ADR-0001 is built around. A refusal is the provider's word
    about a job's shape, decided at admission or at the ladder, *before* anything is spawned. Once
    a run starts, a crash is a crash: it is reported as a failure and must never be dressed up as
    "this provider does not do that", because a caller would then re-route a job that was fine.
    """

    def __init__(self, code: int, stderr: str) -> None:
        self.code = code
        self.stderr = stderr
        detail = stderr.strip() or "(no output on stderr)"
        super().__init__(f"the {ENGINE_NAME} engine exited {code}: {detail}")


class ReferenceLauncher:
    """Spawn the reference engine for one job and stream its per-step output back.

    Stateless with respect to a run — everything a run needs is derived from the job — so one
    launcher instance serves the whole ladder, and two concurrent runs of *different* jobs land in
    different directories. Two runs of the **same** job share one directory by design: KFT §5.2
    makes the job id + seed + config_hash the reproducibility anchor, so a re-run of the same
    anchor is the same run and overwrites its own outputs rather than accumulating copies.
    """

    def __init__(
        self,
        *,
        work_dir: Path | str | None = None,
        python: str | None = None,
        module: str = ENGINE_MODULE,
    ) -> None:
        #: Where run directories are created. A deployment points this at durable storage.
        self.work_dir = (
            Path(work_dir)
            if work_dir is not None
            else Path(tempfile.gettempdir()) / DEFAULT_WORK_DIR_NAME
        )
        #: The interpreter the engine runs under — a stand-in for "the placed compute".
        self.python = python or sys.executable
        #: The engine's module path, spawned with ``-m``. Swappable: this launcher has no
        #: knowledge of what the engine does, only of the line protocol it prints.
        self.module = module

    def run_dir(self, job: dict[str, Any]) -> Path:
        """This job's run directory, named by its §5.2 reproducibility anchor (FT-C)."""
        return self.work_dir / lineage.mint_model_id(job).rsplit(":", 1)[-1]

    def config_for(self, job: dict[str, Any], prepared: PreparedData) -> dict[str, Any]:
        """The run config handed to the engine — resolved data plus the job's own knobs.

        Deliberately *not* the job document: the engine is given training inputs and
        hyperparameters, never the manifest whose admission, egress and budget decisions are the
        provider's alone (KFT §3/§4.2/§7). An engine that could read the job could disagree with
        the gate that let it run.
        """
        return {
            "run": lineage.mint_model_id(job),
            "pairs": [
                {"prompt": pair.prompt, "chosen": pair.chosen, "rejected": pair.rejected}
                for pair in prepared.pairs
            ],
            "hyperparams": dict(job.get("hyperparams") or {}),
            "seed": job.get("seed", 0),
            "out_dir": str(self.run_dir(job)),
        }

    def __call__(
        self, job: dict[str, Any], prepared: PreparedData
    ) -> Generator[StepRecord, None, None]:
        """Launch the engine and yield its step records — the ``run_source`` callable form.

        A **generator**, not a list: the engine starts when a consumer starts reading, and closing
        the stream early kills the process rather than leaving it running with nobody listening.

        The final step record is held back until the engine reports the artifact it wrote, so it
        carries that file's real digest as its ``checkpoint``. A trainer writes its last checkpoint
        after its last step; reporting the step before the file exists would name bytes that do not.
        """
        directory = self.run_dir(job)
        directory.mkdir(parents=True, exist_ok=True)
        config_path = directory / CONFIG_FILENAME
        config_path.write_text(
            json.dumps(self.config_for(job, prepared), indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        # A fixed argv, no shell, and no caller-supplied word in it: the job's data rides the
        # config file, never the command line.
        process = subprocess.Popen(
            [self.python, "-m", self.module, "--config", str(config_path)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            pending: StepRecord | None = None
            for line in process.stdout or ():
                document = _parse(line)
                if document is None:
                    continue
                kind = document.get("record")
                if kind == STEP_RECORD:
                    if pending is not None:
                        yield pending
                    pending = _step_record(document)
                elif kind == ARTIFACT_RECORD and pending is not None:
                    pending = replace(pending, checkpoint=str(document.get("sha256") or ""))
            code = process.wait()
            if code != 0:
                raise EngineLaunchFailed(code, (process.stderr.read() if process.stderr else ""))
            if pending is not None:
                yield pending
        finally:
            if process.poll() is None:  # the consumer abandoned the stream — do not leak a process
                process.kill()
                process.wait()
            for stream in (process.stdout, process.stderr):
                if stream is not None:
                    stream.close()


def _parse(line: str) -> dict[str, Any] | None:
    """One stdout line as a record, or ``None`` for anything that is not one.

    A training process prints things nobody asked for — warnings, progress bars, a stray banner.
    Skipping unparseable lines is what keeps the launcher usable against a real engine.
    """
    stripped = line.strip()
    if not stripped:
        return None
    try:
        document = json.loads(stripped)
    except ValueError:
        return None
    return document if isinstance(document, dict) else None


def _step_record(document: dict[str, Any]) -> StepRecord:
    raw = document.get("metrics")
    metrics = raw if isinstance(raw, dict) else {}
    return StepRecord(
        step=int(document.get("step", 0)),
        ts=str(document.get("ts", "")),
        metrics={str(key): float(value) for key, value in metrics.items()},
    )
