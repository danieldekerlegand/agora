"""The preference rung of the §9 ladder — ``text-generation`` × ``dpo``, and it actually runs.

The third rung, and the first one agora ships an engine for. KFT §3.1's method table has exactly
one **preference** objective, `dpo`, and the ecosystem's specialized local trainer refuses it with a
graded code that routes the job to this provider (KFT §9/FT-K). Until this rung existed that route
ended at ``engine-not-configured``: the contract described a two-provider division of labour whose
general half could not take what the specialized half handed it.

**Where the pairs come from.** ``dataset.records[]`` — KFT §4.1 names "preference pairs" among the
training exhaust that slot carries, and a pair is the one training row neither a KGP pack (entities
and assertions) nor a media asset (bytes) can express. The rows are pulled through
:data:`RecordsFetch`, this rung's ``fetch:asset`` seam for record files, in the same shape
:mod:`agora_trainer.pairing` fetches media: a live deployment injects the grant-scoped fetch, and
the built-in stand-in fetches nothing, because a build with no fabric to dial cannot invent rows.

**Where the training happens.** Out of process, behind :data:`~agora_trainer.engine.RunSource` —
the ladder's one seam — driven by :class:`agora_trainer.launcher.ReferenceLauncher`, which spawns
:mod:`agora_trainer.reference_dpo`. This rung imports neither: it holds a ``run_source`` and knows
only that it yields step records, exactly as the LLaMA-Factory rung holds one it does not import.
Unwired, it refuses like every other rung (agora ADR-0001).

**How big a job it takes.** The wired engine is pure Python on one CPU, so the rung carries the
size of job that engine will finish (:data:`agora_trainer.scale.SMALL_JOB`) rather than accepting
whatever arrives. The bound is a constructor argument, not a constant in the engine: the same
engine behind a launcher with an accelerator under it takes a different size of job and says so.
It is published on this rung's method row and enforced against every job that reaches it — a job
past it is refused :class:`~agora_trainer.engine.OutOfScale`, which is the refusal that took over
the part of ``engine-not-configured``'s job that survived the engine being wired.

What this engine does **not** do — and what a full general trainer would — is written down in
``docs/reference/reference-dpo-engine-gap.md`` rather than left for a caller to discover.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Iterator, Mapping
from typing import Any

from . import lineage
from .engine import (
    EngineNotConfigured,
    EngineRefusal,
    PreparedData,
    RunResult,
    RunSource,
    StepRecord,
    enforce_scale,
    step_records,
)
from .pairing import preference_pairs
from .records import records_of
from .scale import SMALL_JOB, ScaleBound
from .telemetry import TelemetryEvent

#: The engine name, surfaced in telemetry / provenance and in the manifest's ``engine`` field.
#: Named for what it is: a *reference* implementation of the preference objective, not a claim to
#: be the trainer a production preference run should use.
ENGINE_NAME = "agora-reference-dpo"

#: The one ``modality × method`` pair this rung serves (KFT §3.1, §9). Deliberately the pair the
#: specialized provider refuses and routes here — a rung covering what that provider already covers
#: would close nothing.
SERVES: dict[str, frozenset[str]] = {"text-generation": frozenset({"dpo"})}

#: The `fetch:asset` seam for a ``dataset.records[]`` file (KMI §7, KFT §4.1/FT-M): resolve one
#: record-file asset id to its rows, past the header. The media-plane twin of
#: :data:`agora_trainer.pairing.AssetFetch`, and injected the same way.
RecordsFetch = Callable[[str], Iterable[Mapping[str, Any]]]


def no_records(ref: str) -> tuple[Mapping[str, Any], ...]:
    """The offline `fetch:asset` stand-in for a record file: it fetches nothing.

    Honest about what it can know without a live fabric. The alternative — falling back to a
    bundled preference corpus — would train a real run on data the job never referenced and hand
    the caller a model whose lineage names a corpus it was not trained on, which is the recorded-run
    failure shape (agora ADR-0001) wearing different clothes.
    """
    return ()


class PreferenceDataUnavailable(EngineRefusal):
    """The job is a `dpo` job with no readable preference pairs behind its dataset refs.

    A KFT §8.1 ``out-of-envelope`` refusal, distinct from both ``no-engine`` and
    ``engine-not-configured`` because the fact is different and so is the repair: an engine *is*
    wired and it *does* serve this pair, but the preference objective needs two responses per
    prompt and none arrived. Refused rather than degraded — training on the ``chosen`` side alone
    is a supervised run, and quietly substituting a different objective for the one that was asked
    for is the one thing a provider must never do.
    """

    problem_code = "preference-pairs-unavailable"
    problem_path = "/dataset/records"


def _no_pairs_message(engine: str, job: Mapping[str, Any]) -> str:
    """Say which refs were read and what came back — a refusal a producer can act on."""
    refs = records_of(job)
    read = ", ".join(repr(ref) for ref in refs) if refs else "none — `dataset.records[]` is empty"
    return (
        f"the {engine!r} engine optimizes a preference objective, and this job resolved to 0 "
        f"complete (prompt, chosen, rejected) rows (KFT §4.1 carries preference pairs in "
        f"`dataset.records[]`); record files read: {read}. It is refused rather than trained as a "
        "supervised run on the preferred side alone — silently answering a different job than the "
        "one asked for is worse than declining this one"
    )


class PreferenceAdapter:
    """The `dpo` rung: read the preference rows, hand them to the engine, mint the outputs."""

    name = ENGINE_NAME

    def __init__(
        self,
        run_source: RunSource | None = None,
        *,
        records_fetch: RecordsFetch = no_records,
        scale: ScaleBound | None = SMALL_JOB,
    ) -> None:
        #: The engine behind this rung (agora ADR-0001) — a launcher that runs the preference
        #: engine out of process, or the step records of one run. ``None`` means no engine is
        #: wired and every job this rung serves is refused; the served ladder
        #: (:func:`agora_trainer.runner.reference_ladder`) wires the launcher here.
        self._run_source = run_source
        #: agora ADR-0001: a rung is configured only when an engine was actually wired to it.
        self.configured = run_source is not None
        #: KFT §3.4: the reference engine writes no mid-run checkpoint, so there is none to
        #: resume FROM — a job carrying ``resume`` is refused ``resumption-unsupported``
        #: rather than run cold.
        self.resumes = False
        #: The size of job the wired engine will take (:mod:`agora_trainer.scale`). Held by the
        #: rung, not by the engine module, because it is a statement about *this deployment's*
        #: compute: the same engine behind a launcher with an accelerator under it takes a
        #: different size of job, and says so by constructing its rung with a different bound.
        #: ``None`` states no bound at all — the right answer only where the wired engine really
        #: has none, since an unstated bound is a promise to run whatever arrives.
        self.scale = scale
        #: The `fetch:asset` seam for the job's ``dataset.records[]`` files (KMI §7).
        self._records_fetch = records_fetch

    def supports(self, modality: str, method: str) -> bool:
        return method in SERVES.get(modality, frozenset())

    def prepare_data(self, job: dict[str, Any]) -> PreparedData:
        """Fetch the job's record files and read the preference rows out of them (KFT §4.1).

        The rows are pulled by reference, file by file, in the order the job lists them, and never
        inlined into the job (FT-M). ``cardinality`` is the number of *complete* pairs — the figure
        a §7 estimate should be sized against, which is not the header's ``recordCount`` when rows
        were dropped for being half-pairs.

        Raises :class:`PreferenceDataUnavailable` when nothing usable resolves. Here, rather than
        at :meth:`launch`, because the runner prepares data **eagerly**: a caller learns the refusal
        when it dispatches, not part-way through reading a telemetry stream it thought was a run.
        """
        dataset = job.get("dataset", {}) or {}
        rows: list[Mapping[str, Any]] = []
        for ref in records_of(job):
            rows.extend(self._records_fetch(ref))
        pairs = preference_pairs(rows)
        if not pairs:
            raise PreferenceDataUnavailable(_no_pairs_message(self.name, job))
        return PreparedData(
            knowledge=tuple(dataset.get("knowledge", ())),
            media=tuple(dataset.get("media", ())),
            cardinality=len(pairs),
            pairs=pairs,
        )

    def launch(self, job: dict[str, Any], prepared: PreparedData) -> Iterator[StepRecord]:
        """Run the preference optimization, yielding the engine's step records in order.

        All three guards are backstops for a caller driving the adapter directly — the runner has
        raised by here — and they name different facts: no engine is wired
        (:class:`~agora_trainer.engine.EngineNotConfigured`), one is and the job carries no
        preference pairs for it (:class:`PreferenceDataUnavailable`), or one is and the job is
        bigger than the size it runs (:class:`~agora_trainer.engine.OutOfScale`). The order is the
        order the facts are discovered in, and the last is checked before the subprocess starts:
        the whole point of a stated bound is that a job past it never reaches the engine, so
        finding out by watching a pure-Python trainer not finish would defeat it.
        """
        if self._run_source is None:
            raise EngineNotConfigured(
                self.name, str(job.get("modality", "")), str(job.get("method", ""))
            )
        if not prepared.pairs:
            raise PreferenceDataUnavailable(_no_pairs_message(self.name, job))
        enforce_scale(self, job, rows=prepared.cardinality)
        yield from step_records(self._run_source, job, prepared)

    def emit_telemetry(self, job: dict[str, Any], record: StepRecord) -> TelemetryEvent:
        """One §6 event for one step — content-addressed by job+step (idempotent).

        The metrics ride through verbatim: `train_loss` is the DPO objective and `reward_margin` /
        `reward_accuracy` the implicit-reward statistics the objective defines, which is what a
        preference run's consumer reads instead of a supervised loss curve.
        """
        return TelemetryEvent(
            job=str(job["job"]),
            step=record.step,
            ts=record.ts,
            metrics=record.metrics,
            checkpoint=record.checkpoint,
            samples=record.samples,
        )

    def export(
        self, job: dict[str, Any], prepared: PreparedData, records: Iterable[StepRecord]
    ) -> RunResult:
        """Mint the finetuned-model entity (§5.1) + its weight/export assets (§5.3).

        Identical minting to every other rung, and deliberately so: the ids are deterministic in the
        run's §5.2 reproducibility anchor, so *which engine ran the job* never changes what the job
        produced. The §5.3 lineage and §5.4 inheritance are built by the runner.
        """
        step_list = list(records)
        model = lineage.mint_model_id(job)
        weights = tuple(
            lineage.mint_asset_id(model, artifact) for artifact in lineage.planned_artifacts(job)
        )
        return RunResult(
            model=model,
            weights=weights,
            spent_units=None,
            ts=step_list[-1].ts if step_list else "",
        )
