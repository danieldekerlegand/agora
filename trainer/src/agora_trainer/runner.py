"""Run orchestration — admit a job, walk the §9 engine, stream §6 telemetry.

This is the one place the four-step adapter lifecycle (prepare_data → launch → emit_telemetry →
export) is sequenced, written against the :mod:`~agora_trainer.engine` interface so it is
engine-agnostic. It composes the pieces US-2 / US-3 build:

1. **Admit** — :func:`~agora_trainer.admission.admit` runs *every* admission check (shape +
   modality×method, FT-F; the §4.2 egress gate + SkyPilot placement, FT-B/FT-J; the §7 spend
   ceiling, FT-E). A rejected job raises :class:`RunRejected` carrying the structured report,
   *before* any engine is selected or any compute is committed (KFT §3/§4.2/§7).
2. **Select** — :func:`~agora_trainer.engine.select_adapter` picks the engine from
   ``modality`` + ``method`` (§9); a compatible-but-unwired pair raises
   :class:`~agora_trainer.engine.UnsupportedJob`, and a rung with no engine configured behind it
   raises :class:`~agora_trainer.engine.EngineNotConfigured` — both KFT §8.1 graded refusals. A
   job carrying KFT §3.4 ``resume`` that the selected rung cannot continue raises
   :class:`~agora_trainer.engine.ResumptionUnsupported`, the third. A job bigger than the bound
   the selected rung declares (``scale``) raises :class:`~agora_trainer.engine.OutOfScale`, the
   fourth — the refusal a *wired* rung gives where an unwired one gives ``engine-not-configured``.
3. **Stream** — the returned generator yields one §6 telemetry event per training step, in
   monotonic ``step`` order, then exactly one terminal event announcing the finetuned-model id
   (§5.1) and its weight/export asset ids (§5.3).

Admission and selection run **eagerly** (the returned value is already past them), so a caller
learns a rejection at call time — not part-way through streaming a response.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from typing import Any

from . import KFT_VERSION, lineage
from .admission import AdmissionPlan, admit
from .diffusers import DiffusersAdapter
from .engine import (
    EngineAdapter,
    EngineNotConfigured,
    ResumptionUnsupported,
    enforce_scale,
    select_adapter,
)
from .grant import UNGATED, Grant
from .launcher import ReferenceLauncher
from .licensing import DEFAULT_POLICY, LicensePolicy
from .llama_factory import LlamaFactoryAdapter
from .preference import PreferenceAdapter, RecordsFetch, no_records
from .resolve import Resolver, default_resolver
from .telemetry import TelemetryEvent
from .validate import Report

#: The §9 engine ladder in preference order: the LLaMA-Factory rung (text-generation + VLM), the
#: diffusers rung (text-to-image / -video), and the preference rung (`text-generation` × `dpo`).
#: Selection is by ``modality`` × ``method`` (KFT §9); the preference rung sits last because it
#: serves the one pair neither of the others claims, so order decides nothing here.
#:
#: Every rung ships **unconfigured** — agora imports no training framework and runs the engine out
#: of process behind each adapter's ``run_source`` (agora ADR-0001). So this default ladder serves
#: every modality and runs none of them: a job that reaches it is refused with
#: :class:`~agora_trainer.engine.EngineNotConfigured`. A deployment that has an engine builds its
#: own ladder with the launcher wired in and passes it to :func:`run` — for the preference rung
#: that launcher ships here (:func:`reference_ladder`), because its engine has no GPU to place on.
LADDER: tuple[EngineAdapter, ...] = (
    LlamaFactoryAdapter(),
    DiffusersAdapter(),
    PreferenceAdapter(),
)


def reference_ladder(
    *, records_fetch: RecordsFetch = no_records, work_dir: str | None = None
) -> tuple[EngineAdapter, ...]:
    """The default ladder with the preference rung **wired to the reference engine**.

    What a deployment passes to :func:`run` when it wants the one engine agora actually ships. The
    other two rungs stay unconfigured, because agora has no LLaMA-Factory or diffusers launcher to
    wire — this is the ladder saying exactly which of its rungs can run, which is the whole point of
    ``configured`` being per-rung rather than per-provider.

    ``records_fetch`` is the deployment's `fetch:asset` path for ``dataset.records[]`` files; left
    at the stand-in, every job resolves to zero pairs and is refused with
    :class:`~agora_trainer.preference.PreferenceDataUnavailable` — wiring an engine does not
    conjure a corpus.
    """
    return (
        LlamaFactoryAdapter(),
        DiffusersAdapter(),
        PreferenceAdapter(
            run_source=ReferenceLauncher(work_dir=work_dir), records_fetch=records_fetch
        ),
    )


class RunRejected(Exception):
    """A job failed admission (KFT §3/§4.2/§7) — carries the structured :class:`Report`."""

    def __init__(self, report: Report) -> None:
        self.report = report
        super().__init__(f"job rejected at admission ({report.status.name.lower()})")


def _terminal(
    job: dict[str, Any], last_step: int, result: Any, bundle: lineage.ArtifactBundle
) -> TelemetryEvent:
    """The single completion event that closes the stream (KFT §6).

    Its wire shape stays id-only (the finetuned-model id + weight asset ids); the full §5 artifact
    ``bundle`` — lineage (§5.3) + egress/license inheritance (§5.4) — rides on the event for the
    provider to register (§8) / persist, out of band from the telemetry wire.
    """
    return TelemetryEvent(
        job=str(job["job"]),
        step=last_step + 1,  # one past the last training step — monotonic, distinct event id
        ts=result.ts,
        metrics={},
        terminal=True,
        model=bundle.model.id,
        weights=bundle.weight_ids,
        spent_units=result.spent_units,
        artifacts=bundle,
    )


def _build_bundle(job: dict[str, Any], plan: AdmissionPlan, result: Any) -> lineage.ArtifactBundle:
    """The run's complete §5 artifact bundle, built from the resolved ``{data ∪ base}`` facts.

    Engine-agnostic: minting (§5.2 anchor), the §5.3 lineage graph, and the §5.4 egress/license
    inheritance are the same for every rung, so they live here rather than in each adapter — the
    adapter only decides *which* weight/export formats it produced. ``kft_version`` is pinned from
    the job so the model records the profile it was trained under (KFT §11).
    """
    return lineage.mint_artifacts(
        job,
        plan.resolved,
        spent_units=result.spent_units,
        kft_version=str(job.get("kft_version") or KFT_VERSION),
    )


def run(
    job: dict[str, Any],
    *,
    ladder: Iterable[EngineAdapter] = LADDER,
    grant: Grant = UNGATED,
    resolver: Resolver = default_resolver,
    licenses: LicensePolicy = DEFAULT_POLICY,
) -> Iterator[TelemetryEvent]:
    """Admit + run ``job``, returning the §6 telemetry stream as a generator.

    ``grant`` is the §7 spend ceiling, ``resolver`` the §4.2/§7 input-facts resolver (both
    default to the offline stand-ins) and ``licenses`` the deployment's §4.3 policy.

    Raises :class:`RunRejected` (any admission failure —
    shape, egress, placement, or budget), :class:`~agora_trainer.engine.UnsupportedJob` (no rung
    serves the pair), :class:`~agora_trainer.engine.EngineNotConfigured` (the rung exists but
    has no engine wired — the default ``ladder``, agora ADR-0001),
    :class:`~agora_trainer.engine.ResumptionUnsupported` (the job is a KFT §3.4 continuation leg
    and this rung cannot pick one up), :class:`~agora_trainer.engine.OutOfScale` (an engine IS
    wired for the pair and the job is bigger than the size it runs), or any refusal a rung raises
    while preparing data (e.g.
    :class:`~agora_trainer.preference.PreferenceDataUnavailable`) — **all eagerly**, so every
    refusal reaches the caller at dispatch rather than part-way through a stream. Iterating the
    result only streams events.
    """
    admission = admit(job, grant=grant, resolver=resolver, licenses=licenses)
    if not admission.ok or admission.plan is None:
        raise RunRejected(admission.report)
    plan = admission.plan
    modality, method = str(job["modality"]), str(job["method"])
    adapter = select_adapter(modality, method, ladder)
    if not adapter.configured:
        # Eagerly, before any data is prepared: an admitted job with nothing to run it is a
        # refusal the caller learns at call time, never part-way through a stream (ADR-0001).
        raise EngineNotConfigured(adapter.name, modality, method)
    if job.get("resume") is not None and not adapter.resumes:
        # KFT §3.4 (0.6.0): `resume` is a gating input, so a rung that cannot continue a leg
        # refuses the job rather than dropping the field and running it cold — that would answer
        # a continuation request with a different training, from step zero, under a lineage
        # claiming a chain it does not have. §3.4's own slot rules ran one gate earlier, in
        # `admit`; this is the envelope question, and it is graded re-routable.
        raise ResumptionUnsupported(adapter.name, modality, method)
    # The rung's declared bound, in the two passes `enforce_scale` documents: the axes the job
    # states about itself first — placement, steps, sequence length — so a job this deployment has
    # no compute for is refused before its corpus is fetched, and a fetch failure cannot stand in
    # front of the real reason. Both passes raise `OutOfScale`, which is what
    # `engine-not-configured` narrowed to the moment an engine was actually wired behind the rung.
    enforce_scale(adapter, job, rows=None)
    prepared = adapter.prepare_data(job)
    # And again on the resolved corpus: `dataset.records[]`'s header states a count, `cardinality`
    # is how many complete rows came back, and the ceiling is enforced on what will be trained on.
    enforce_scale(adapter, job, rows=prepared.cardinality)

    def _events() -> Iterator[TelemetryEvent]:
        # Step records are tiny (a step index + a few floats), never the weights — buffering
        # them so `export` sees the same run the stream emitted is cheap and keeps `launch` a
        # single-use generator (a live LLaMA-Factory launch cannot be replayed).
        records = []
        last_step = -1
        for record in adapter.launch(job, prepared):
            last_step = record.step
            records.append(record)
            yield adapter.emit_telemetry(job, record)
        result = adapter.export(job, prepared, records)
        bundle = _build_bundle(job, plan, result)
        yield _terminal(job, last_step, result, bundle)

    return _events()
