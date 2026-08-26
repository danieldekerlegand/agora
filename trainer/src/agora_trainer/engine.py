"""The engine-adapter interface — the KFT §9 engine ladder, one rung at a time.

KFT fixes only the `finetune` contract; *which* engine runs a job (LLaMA-Factory, Unsloth,
Axolotl, diffusers) is **producer-internal** (§9), selected from the job's ``modality`` +
``method``. This module is the seam every engine plugs into, so the run orchestration
(:mod:`agora_trainer.runner`) is written once against the interface and never against a
specific engine.

The lifecycle an adapter implements is a fixed four-step sequence:

    prepare_data → launch → emit_telemetry → export

* :meth:`EngineAdapter.prepare_data` resolves the job's referenced dataset (KFT §4.1) into a
  :class:`PreparedData` the engine can consume — for text that is the KGP knowledge refs; media
  is `fetch`ed lazily in US-4.
* :meth:`EngineAdapter.launch` runs the training and yields raw :class:`StepRecord`s.
* :meth:`EngineAdapter.emit_telemetry` maps one :class:`StepRecord` onto a §6
  :class:`~agora_trainer.telemetry.TelemetryEvent`.
* :meth:`EngineAdapter.export` mints the run's outputs — the finetuned-model entity id (§5.1)
  and its weight/export asset ids (§5.3) — as a :class:`RunResult` for the terminal event.

**An engine is wired, or the rung refuses.** Every adapter reports whether an engine is actually
behind it (:attr:`EngineAdapter.configured`). agora imports no training framework (agora ADR-0001),
so the default ladder is unconfigured and a job that reaches it is refused in the KFT §8.1
vocabulary (:class:`EngineNotConfigured`), never answered with a recorded run. The recorded runs
stay as fixtures a test or a deployment *explicitly injects* through ``run_source``.

:data:`RunSource` is that seam, and it is the only one. It has two forms — a sequence of step
records, or a :data:`StepSource` launcher that produces them out of process — and
:func:`step_records` resolves either, so a rung never grows a second way in. The reference DPO
engine (:mod:`agora_trainer.reference_dpo`, driven by
:class:`agora_trainer.launcher.ReferenceLauncher`) plugs in through exactly this seam: a wired
deployment trains `text-generation` × `dpo` for real, and every rung with nothing behind it still
refuses.

Adapter *selection* is by ``modality`` + ``method`` (§9): :func:`select_adapter` walks the
registered ladder and returns the first rung that serves the pair, or raises
:class:`UnsupportedJob`. US-2 registers the LLaMA-Factory rung (text-generation); US-4 appends
the diffusers rung (text-to-image / -video) to the same ladder.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable

from .pairing import PairedSample, PreferencePair
from .telemetry import TelemetryEvent


@dataclass(frozen=True)
class PreparedData:
    """The resolved training inputs for a run (KFT §4.1) — data by reference, never inlined."""

    #: The KGP GroundingPack ids (text/knowledge data) this run trains on.
    knowledge: tuple[str, ...] = ()
    #: The KMI asset ids (multimodal data), `fetch`ed lazily by the engine (KMI §7).
    media: tuple[str, ...] = ()
    #: Resolved sample cardinality once known — the load-bearing input to the §7 estimate (US-3).
    cardinality: int | None = None
    #: The paired multimodal training samples (asset id + text per row) read from the
    #: dataset-jsonl-header training records — the FT-I join, NOT the corpus arrays (KFT §4.1).
    samples: tuple[PairedSample, ...] = ()
    #: The preference rows (prompt + chosen + rejected) a ``dpo`` run optimizes over, read from the
    #: same training records (KFT §4.1 names preference pairs as record-slot exhaust). Empty for
    #: every supervised method — the preference objective is the one that needs two responses.
    pairs: tuple[PreferencePair, ...] = ()


@dataclass(frozen=True)
class StepRecord:
    """One raw training step as the engine reports it — pre-telemetry, engine-native."""

    step: int
    ts: str
    metrics: dict[str, float] = field(default_factory=dict)
    checkpoint: str | None = None
    samples: tuple[str, ...] = ()


@dataclass(frozen=True)
class RunResult:
    """The outputs of a completed run — what the terminal §6 event announces."""

    #: The generated finetuned-model KINP entity id — minted, not content-addressed (§5.2, FT-C).
    model: str
    #: The generated weight/export KMI asset ids (§5.3).
    weights: tuple[str, ...]
    #: gpu-seconds spent (§7); ``None`` until the §7 metering of US-3 lands.
    spent_units: float | None = None
    #: The timestamp of the terminal event (carried from the last step; no wall-clock needed).
    ts: str = ""


#: A **launcher**: given the admitted job and its prepared inputs, run the engine on the placed
#: compute and stream what it reports back, step by step. This is the live form of a ``run_source``
#: — :class:`agora_trainer.launcher.ReferenceLauncher` is one — and it is a *callable* rather than a
#: prebuilt sequence precisely because a real launch needs the job to build the engine's config.
StepSource = Callable[[dict[str, Any], "PreparedData"], Iterator[StepRecord]]

#: The ladder's **one** extension point (agora ADR-0001). Two forms of the same seam, never two
#: seams: a plain sequence of step records (what a test or an offline demo injects) or a launcher
#: that produces them (what a deployment wires). Every rung takes a ``run_source`` of this type and
#: resolves it through :func:`step_records`, so widening the ladder's engine coverage never means
#: widening its interface.
RunSource = Iterable[StepRecord] | StepSource


def step_records(
    run_source: RunSource, job: dict[str, Any], prepared: PreparedData
) -> Iterator[StepRecord]:
    """Resolve either form of ``run_source`` into a stream of step records.

    A callable is a launcher and is invoked with the run's inputs; anything else is already the
    records. Kept here rather than in each adapter so the two forms cannot drift apart per rung.
    """
    if callable(run_source):
        yield from run_source(job, prepared)
    else:
        yield from run_source


#: The KFT §8.1 grade every refusal from this module carries: the job is coherent (it cleared
#: admission) but outside what *this* provider can take, so **another provider may** — which is
#: precisely the routing signal §8.1 exists to give a caller.
REFUSAL_GRADE = "out-of-envelope"


class EngineRefusal(Exception):
    """A KFT §8.1 graded refusal from the §9 engine ladder — never a failed run.

    The job was admitted (KFT §3/§4.2/§7 all passed) and then found no engine to run it. That is
    a refusal, not an error and emphatically not a result: :meth:`describe` renders it in the
    §8.1 vocabulary so a caller can grade it (``out-of-envelope`` — re-routable) and repair or
    re-route, exactly as it would a refusal from any other provider.
    """

    #: The §8.1 problem code identifying *which* engine-ladder refusal this is.
    problem_code = "no-engine"

    #: The job path the problem is *about*. ``/modality`` for the selection refusals — the pair is
    #: what has no engine — but a rung can refuse over a different field, and pointing a caller at
    #: the wrong one is how a report becomes unactionable.
    problem_path = "/modality"

    def describe(self) -> dict[str, Any]:
        """The refusal report (KFT §8.1) — a graded ``code``, a route hint, and the problem.

        ``route_to`` is empty by design: §8.1 makes it a SHOULD and states outright that an empty
        route is a truthful answer and a wrong one is worse than none. This deployment's own
        directory names *itself* when no registry is configured
        (:func:`agora_trainer.bridge.self_directory`), and naming the provider that just refused
        is the one hint guaranteed to be wrong.
        """
        return {
            "ok": False,
            "status": "unsupported",
            "code": REFUSAL_GRADE,
            "route_to": [],
            "problems": [
                {"code": self.problem_code, "path": self.problem_path, "message": str(self)},
            ],
        }


class UnsupportedJob(EngineRefusal):
    """No registered engine serves this ``modality`` × ``method`` (KFT §9)."""


@runtime_checkable
class EngineAdapter(Protocol):
    """One rung of the §9 engine ladder. Stateless w.r.t. a run — a job is passed through."""

    #: The engine's stable name, surfaced in telemetry/provenance (e.g. ``"llama-factory"``).
    name: str
    #: Whether an engine is actually wired behind this rung (agora ADR-0001). False — the served
    #: default — means every job this rung serves is refused with :class:`EngineNotConfigured`
    #: rather than run, and the manifest advertises the modality as unavailable.
    configured: bool

    def supports(self, modality: str, method: str) -> bool:
        """True when this engine serves the ``modality`` × ``method`` pair (§9)."""
        ...

    def prepare_data(self, job: dict[str, Any]) -> PreparedData:
        """Resolve the job's referenced dataset (KFT §4.1) into engine-ready inputs."""
        ...

    def launch(self, job: dict[str, Any], prepared: PreparedData) -> Iterator[StepRecord]:
        """Run the training, yielding raw step records in monotonic ``step`` order."""
        ...

    def emit_telemetry(self, job: dict[str, Any], record: StepRecord) -> TelemetryEvent:
        """Map one raw step onto a §6 telemetry event (content-addressed by job+step)."""
        ...

    def export(
        self, job: dict[str, Any], prepared: PreparedData, records: Iterable[StepRecord]
    ) -> RunResult:
        """Mint the run outputs — finetuned-model id (§5.1) + weight/export assets (§5.3)."""
        ...


class EngineNotConfigured(EngineRefusal):
    """The rung that serves this job has no engine wired to it (agora ADR-0001).

    Distinct from :class:`UnsupportedJob`, and the distinction is the whole point: there the
    ladder has no rung for the pair, here the rung exists, advertises the pair, and has nothing
    behind it. agora ADR-0001 makes this the **served default** — the commons ships no training
    framework, so an unconfigured deployment refuses in the KFT vocabulary rather than replaying
    a recorded run that a caller could not tell apart from a completed training run.
    """

    problem_code = "engine-not-configured"

    def __init__(self, engine: str, modality: str, method: str) -> None:
        self.engine = engine
        super().__init__(
            f"the {engine!r} engine serves {modality!r} × {method!r} but no engine is configured "
            "on this deployment, so nothing can run the job (agora ADR-0001); this provider "
            "refuses rather than replaying a recorded run. Wiring a `run_source` — a launcher "
            "that runs the engine on the placed compute and streams its per-step logs back — "
            "makes it available."
        )


def select_adapter(modality: str, method: str, ladder: Iterable[EngineAdapter]) -> EngineAdapter:
    """The first engine on ``ladder`` that serves ``modality`` × ``method`` (KFT §9).

    Raises :class:`UnsupportedJob` when no rung serves the pair — the caller has already run
    the FT-F compatibility gate (:mod:`agora_trainer.validate`), so reaching here with no rung
    means a *compatible* modality whose engine is not yet wired (e.g. a diffusers modality
    before US-4), which is a distinct, honest failure from an incompatible pair.
    """
    for adapter in ladder:
        if adapter.supports(modality, method):
            return adapter
    raise UnsupportedJob(
        f"no engine adapter serves modality {modality!r} with method {method!r} (KFT §9)"
    )


def engine_for(
    modality: str, methods: Iterable[str], ladder: Iterable[EngineAdapter]
) -> str | None:
    """The name of the **configured** engine serving ``modality``, or ``None`` when none is.

    What the manifest asks before advertising a modality as available (KFT §2, agora ADR-0001):
    an unconfigured rung is a rung that refuses, and advertising it unqualified would be the
    routing lie the manifest ↔ admission cross-gate exists to prevent.
    """
    rungs = tuple(ladder)
    for method in methods:
        for adapter in rungs:
            if adapter.configured and adapter.supports(modality, method):
                return adapter.name
    return None
