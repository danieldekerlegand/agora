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

A wired rung also says **how big a job it will take** (:attr:`EngineAdapter.scale`,
:mod:`agora_trainer.scale`). The engine agora ships is a small one, so "no engine" stopped being
the only honest refusal the moment it was wired: a job this deployment has no compute for is
outside the envelope for its **size**, which is a different fact from an unwired rung and a
different repair. The bound is declared per rung, published with the method row, and quoted back by
:class:`OutOfScale` — the refusal that *narrows* ``engine-not-configured`` rather than replacing it:
an unwired rung still answers "no engine", a wired one answers "not at this size".

A rung also says whether it can pick up a KFT §3.4 **continuation leg** (:attr:`EngineAdapter
.resumes`). None of the rungs agora ships can, so a job carrying ``resume`` is refused with
:class:`ResumptionUnsupported` — never run cold with the field dropped, which would answer a
continuation request with a different training. The two §3.4 rules that hold at *every* provider
— ``resume`` is the only slot, and a checkpoint is never corpus — are refused ``invalid`` one
gate earlier, in :mod:`agora_trainer.validate`.

Adapter *selection* is by ``modality`` + ``method`` (§9): :func:`select_adapter` walks the
registered ladder and returns the first rung that serves the pair, or refuses with the graded
code that says which half of the pair is outside the envelope — :class:`UnsupportedMethod` (this
ladder trains the modality, but not this way) or :class:`UnsupportedModality` (it does not train
this at all).

**The envelope is declared, not discovered.** :func:`envelope` answers the same question ahead of
a dispatch, one :class:`MethodEnvelope` row per method, and it is what
:func:`agora_trainer.manifest.availability` publishes on the capability. Both read the same
ladder, so what the manifest advertises and what `invoke` does cannot disagree; a method that
refuses carries, in the manifest, the very problem code the refusal would repeat. What the one
engine agora ships does *not* cover is written down in
``docs/reference/reference-dpo-engine-gap.md`` rather than left to be found by dispatching.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable

from .modality import BY_NAME, METHODS
from .pairing import PairedSample, PreferencePair
from .scale import Overrun, ScaleBound, measure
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
    """No registered engine serves this ``modality`` × ``method`` (KFT §9).

    Raised as one of its two subclasses, which say *which* half of the pair is outside the
    envelope. The base code stays for a caller that grades only to "no rung serves this".
    """


class UnsupportedModality(UnsupportedJob):
    """No rung of the ladder serves this ``modality`` at all — nothing here trains it (KFT §9)."""

    problem_code = "unsupported-modality"
    problem_path = "/modality"


class UnsupportedMethod(UnsupportedJob):
    """The ladder trains this ``modality``, but not with this ``method`` (KFT §3.1/§9).

    The refusal the ecosystem's specialized trainer already gives — it answers a `dpo` job with
    ``unsupported-method`` and routes it to the general trainer — said from the other side. A
    provider that answers every out-of-envelope job with one undifferentiated code makes a caller
    guess whether to repair the job or re-route it; naming the field that is outside the envelope,
    and the values that are inside it, is what makes the refusal actionable (KFT §8.1).
    """

    problem_code = "unsupported-method"
    problem_path = "/method"


@runtime_checkable
class EngineAdapter(Protocol):
    """One rung of the §9 engine ladder. Stateless w.r.t. a run — a job is passed through."""

    #: The engine's stable name, surfaced in telemetry/provenance (e.g. ``"llama-factory"``).
    name: str
    #: Whether an engine is actually wired behind this rung (agora ADR-0001). False — the served
    #: default — means every job this rung serves is refused with :class:`EngineNotConfigured`
    #: rather than run, and the manifest advertises the modality as unavailable.
    configured: bool
    #: Whether this rung's engine can pick up a KFT §3.4 continuation leg — resume from a
    #: mid-run checkpoint of a training that was interrupted. Every rung agora ships answers
    #: False: the reference engine writes no mid-run checkpoints, so there is nothing here to
    #: resume FROM, and inventing one would make the §5.2 `continues` chain point at a leg that
    #: never published. Separate from :attr:`configured` because they fail differently — an
    #: unconfigured rung runs nothing, a non-resuming rung runs cold jobs fine and refuses this
    #: one. Published per method by :func:`envelope`, refused by :class:`ResumptionUnsupported`.
    resumes: bool
    #: The size of job the wired engine will take (:mod:`agora_trainer.scale`), or ``None`` where
    #: this rung states no bound. Orthogonal to :attr:`configured` in the same way :attr:`resumes`
    #: is — it is a fact about the engine that *is* there, so it is an axis a refusal can speak
    #: about only once something is wired. A rung that runs and declares a bound advertises it,
    #: and what exceeds it is refused for **scale** rather than for configuration: a different
    #: repair, and per KFT §8.1 a different route.
    scale: ScaleBound | None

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


class ResumptionUnsupported(EngineRefusal):
    """The job is a KFT §3.4 continuation leg and this rung's engine cannot pick one up.

    §3.4 (KFT 0.6.0) makes ``resume`` a **gating input**, not an annotation: the checkpoint joins
    the §4.2 egress aggregate and the §4.3 license union, §5.2 mints a new activity linked by
    ``continues``, and §6 joins the curve at ``at_step``. A provider that cannot do those things
    must not silently drop the field and run a cold job in its place — that would answer a
    continuation request with a *different* training run, from step zero, and hand back a model
    whose lineage claims a chain it does not have.

    Graded ``out-of-envelope`` (§8.1): the job is coherent and another provider may take it. That
    is the same grade, and the same routing promise, this ladder gives every other shape it does
    not serve — and the manifest's per-method ``resumes`` field says so before a caller dispatches.
    """

    problem_code = "resumption-unsupported"
    problem_path = "/resume"

    def __init__(self, engine: str, modality: str, method: str) -> None:
        self.engine = engine
        super().__init__(
            f"this job carries `resume`, so it is a KFT §3.4 continuation leg, and the {engine!r} "
            f"engine serving {modality!r} × {method!r} cannot pick one up. The field is not "
            "ignorable: it gates §4.2 egress and §4.3 licensing and fixes §5.2 activity identity, "
            "so running it as a cold job would be a different training presented as this one. "
            "Drop `resume` to start from the base model instead, or take the leg to a provider "
            "whose published envelope says `resumes`"
        )


class OutOfScale(EngineRefusal):
    """The rung's engine is wired and serves this pair — the job is simply bigger than it (§8.1).

    The refusal ``engine-not-configured`` used to cover, and no longer does. While nothing was
    wired every job was refused for the same reason at every size, so one code was the whole truth;
    with an engine behind the rung that code would be a lie for a job this deployment declines
    purely because of its size, and it would send a caller to fix the one thing that is already
    fixed. So the two facts are two codes, and they are repaired differently: wire an engine, or
    shrink the job / take it to a deployment whose published ``scale`` covers it.

    §8.1's own table names **scale** as an ``out-of-envelope`` case ("outside *this* provider's
    advertised ports, modality, or scale"), so the grade is unchanged and the job stays re-routable
    — which is the whole point of narrowing rather than dropping the refusal. The report points at
    the axis that overran (:attr:`Overrun.path`) rather than at a fixed field, because "too big" is
    only actionable when it says *along which dimension*, and the bound it is measured against is
    the one the manifest published on that method row before the job was ever dispatched.
    """

    problem_code = "out-of-scale"

    def __init__(self, engine: str, bound: ScaleBound, overrun: Overrun) -> None:
        self.engine = engine
        #: The bound the job was measured against — the figures the method row advertises.
        self.bound = bound
        #: Which axis overran, by how much, and where in the job it is stated.
        self.overrun = overrun
        #: §8.1 asks for the offending field path; here it varies by axis, so it is per-instance.
        self.problem_path = overrun.path
        super().__init__(
            f"the {engine!r} engine is wired and runs this job's `modality` × `method`, but the "
            f"job is outside the size it runs: {overrun}. This is a refusal about SIZE, not about "
            "configuration — nothing here is unwired, so wiring changes nothing. Bring the job "
            f"inside the bound this deployment publishes on the method row ({bound.describe()}), "
            "or take it to a provider whose published `scale` covers it (KFT §8.1 grades this "
            "re-routable for exactly that reason)"
        )


def enforce_scale(adapter: EngineAdapter, job: dict[str, Any], *, rows: int | None) -> None:
    """Refuse ``job`` when it outgrows the bound ``adapter`` declares — or do nothing.

    Generic over the ladder rather than written into one rung: :attr:`EngineAdapter.scale` is part
    of the protocol, so any rung that states a bound is held to it by the same code, and a rung
    that states none (``scale is None``) is unaffected — an unstated bound is a promise to run
    whatever arrives, and this function is not the place to invent one.

    Called **twice** per run (:func:`agora_trainer.runner.run`): once with ``rows=None`` before the
    corpus is fetched, for the axes the job states about itself, and once with the resolved
    cardinality afterwards. See :func:`agora_trainer.scale.measure` for why the split is not an
    optimization.
    """
    bound = adapter.scale
    if bound is None:
        return
    overrun = measure(bound, job, rows=rows)
    if overrun is not None:
        raise OutOfScale(adapter.name, bound, overrun)


def served_methods(modality: str, ladder: Iterable[EngineAdapter]) -> tuple[str, ...]:
    """Every KFT §3.1 method some rung of ``ladder`` serves for ``modality``, wired or not.

    The ladder's *shape*, asked through the one thing the adapter protocol exposes
    (:meth:`EngineAdapter.supports`) rather than through a per-rung table this module would have
    to be kept in step with. Wiring is a separate question — see :func:`envelope`.
    """
    rungs = tuple(ladder)
    return tuple(m for m in METHODS if any(adapter.supports(modality, m) for adapter in rungs))


def served_modalities(ladder: Iterable[EngineAdapter]) -> tuple[str, ...]:
    """Every KFT §3.1 modality some rung of ``ladder`` serves, in vocabulary order."""
    rungs = tuple(ladder)
    return tuple(name for name in BY_NAME if served_methods(name, rungs))


def select_adapter(modality: str, method: str, ladder: Iterable[EngineAdapter]) -> EngineAdapter:
    """The first engine on ``ladder`` that serves ``modality`` × ``method`` (KFT §9).

    Raises :class:`UnsupportedModality` or :class:`UnsupportedMethod` when no rung serves the
    pair — the caller has already run the FT-F compatibility gate
    (:mod:`agora_trainer.validate`), so reaching here means a *coherent* job that this ladder
    does not cover, which is a distinct, honest failure from an incompatible pair. Which of the
    two it is decides what a caller does next: repair the `method` against the ones this provider
    does run, or take the whole job elsewhere. Both name the values that ARE in the envelope, and
    the same envelope is published in the manifest, so neither answer is news at dispatch time.
    """
    rungs = tuple(ladder)
    for adapter in rungs:
        if adapter.supports(modality, method):
            return adapter
    also = served_methods(modality, rungs)
    if also:
        raise UnsupportedMethod(
            f"the §9 engine ladder serves modality {modality!r} with "
            f"{_names(also)} — not with method {method!r} (KFT §3.1/§9); this provider publishes "
            "its per-method envelope in its KCB manifest, so the same answer is available before "
            "a job is dispatched"
        )
    raise UnsupportedModality(
        f"no engine adapter on the §9 ladder serves modality {modality!r} at all; this "
        f"deployment trains {_names(served_modalities(rungs)) or 'nothing'} (KFT §9)"
    )


def _names(values: Iterable[str]) -> str:
    """``'a', 'b' and 'c'`` — a refusal message a human reads and a caller can act on."""
    quoted = [repr(value) for value in values]
    if len(quoted) < 2:
        return "".join(quoted)
    return f"{', '.join(quoted[:-1])} and {quoted[-1]}"


@dataclass(frozen=True)
class MethodEnvelope:
    """What this deployment does with ONE ``modality × method`` pair — before a job is sent.

    The unit the capability surface advertises its envelope in (KFT §2/§8.1). Per **method**,
    not per modality: a ladder that trains `text-generation` × `dpo` and nothing else on that
    modality is not a `text-generation` trainer, and saying so at modality granularity is the
    over-promise the manifest ↔ admission cross-gate exists to prevent.
    """

    #: The KFT §3.1 method this row is about.
    method: str
    #: The rung that serves the pair, wired or not — ``None`` when no rung serves it at all.
    engine: str | None
    #: Whether that rung has an engine behind it (agora ADR-0001), i.e. whether a job would run.
    runs: bool
    #: The §8.1 problem code `invoke` refuses this pair with, or ``None`` when it runs. The
    #: manifest publishes it and the refusal repeats it — one fact, stated in both places.
    reason: str | None
    #: Whether the serving rung can take a KFT §3.4 continuation leg for this pair. Orthogonal
    #: to :attr:`runs`: a pair that runs may still refuse a resumed job
    #: (:class:`ResumptionUnsupported`), which is the shipped ladder's answer for every pair.
    resumes: bool = False
    #: How big a job the serving rung will take (:class:`~agora_trainer.scale.ScaleBound`), or
    #: ``None`` where it states no bound. Carried only on a row that :attr:`runs` — the size a
    #: refused method would have taken is not a fact, and publishing one would read as a promise.
    #: This is the field that keeps ``runs: true`` from over-promising: a row saying a method runs,
    #: with no size on it, advertises a deployment that will take any job of that shape, and the
    #: engine agora ships will not. A caller measures its own job against these figures and knows
    #: before dispatching (:class:`OutOfScale` is what it gets if it does not).
    scale: ScaleBound | None = None


def envelope(
    modality: str, methods: Iterable[str], ladder: Iterable[EngineAdapter]
) -> tuple[MethodEnvelope, ...]:
    """This ladder's answer for each of ``methods`` on ``modality`` — the published envelope.

    Computed from the same ladder ``invoke`` runs on, and each row's ``reason`` is the problem
    code that call would refuse with (:class:`EngineNotConfigured`, :class:`UnsupportedMethod`,
    :class:`UnsupportedModality`), so the manifest cannot promise what admission would decline.
    ``resumes`` carries the same discipline to KFT §3.4: a row that runs can still refuse a
    continuation leg, and a caller holding a checkpoint reads that here rather than at dispatch.
    ``scale`` carries it to size: a row that runs states how big a job it takes, so the envelope
    advertises exactly what runs rather than the shape of what runs at unstated scale — and a job
    outside it is refused :class:`OutOfScale`, in the figures published here.
    """
    rungs = tuple(ladder)
    modality_served = bool(served_methods(modality, rungs))
    rows: list[MethodEnvelope] = []
    for method in methods:
        serving = next((a for a in rungs if a.supports(modality, method)), None)
        if serving is None:
            reason = (
                UnsupportedMethod.problem_code
                if modality_served
                else UnsupportedModality.problem_code
            )
            rows.append(MethodEnvelope(method, None, False, reason))
        elif not serving.configured:
            rows.append(
                MethodEnvelope(method, serving.name, False, EngineNotConfigured.problem_code)
            )
        else:
            rows.append(
                MethodEnvelope(method, serving.name, True, None, serving.resumes, serving.scale)
            )
    return tuple(rows)


def engine_for(
    modality: str, methods: Iterable[str], ladder: Iterable[EngineAdapter]
) -> str | None:
    """The name of the **configured** engine serving ``modality``, or ``None`` when none is.

    The coarse question — *is there anything behind this modality at all* — kept for the
    callers that only need a yes/no. What a caller gates a dispatch on is :func:`envelope`,
    because a `True` here can still mean four of the five advertised methods refuse.
    """
    return next((row.engine for row in envelope(modality, methods, ladder) if row.runs), None)
