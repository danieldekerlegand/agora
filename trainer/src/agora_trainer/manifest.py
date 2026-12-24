"""The trainer's KCB capability manifest — ``koine/specs/capability-bus.md`` §2, KFT §2.

The trainer advertises the `finetune` capability: a single capability whose inputs and outputs
are **plane-typed ports** (KCB §2.1), so it spans the entity, knowledge, and media planes at
once — which is exactly what fine-tuning needs (data in one plane, a model out in another):

* inputs  — a `model`/`entity` **base-model** port, plus a `knowledge` and/or `media`
  **training-set** port (which planes depends on the modality, KFT §3.1/§4.1), plus the
  **training-records** port: a `media` port carrying the registered
  ``application/vnd.koine.dataset+jsonl`` type, which is how a *producer's* training exhaust is
  path-searchable at all (KFT §2/§4.1, FT-M) rather than mis-routed at the image/video port;
* outputs — a `model`/`entity` **finetuned-model** port, plus a `media` **weights** port whose
  media types are the registered model formats (KFT §5.3);
* cost    — metered in ``gpu-seconds`` (fine-tuning's natural unit, KFT §2/§7), so a caller can
  gate spend before invoking (KCB delta K). The static ``est_units`` here is a *nominal* figure;
  the load-bearing gate is the admission-time per-job estimate (KFT §7, FT-E — US-3).

Two choices mirror the provider-router's manifest discipline:

* **One `finetune` capability per modality.** KFT §2 lets a provider advertise several
  `finetune` capabilities distinguished by the `modality` they accept; path search (KCB §3) then
  routes a job to the one that accepts its modality. The modality rides the entity ports' `types`
  (the §5.1 model-entity `modality` refinement), so the registry can find the trainer *by
  modality* — ``find({produces:{entityType:"text-generation"}})`` — as well as by capability name.
* **A capability declares its envelope, per method.** Each `finetune` capability carries a
  ``state`` — ``available`` / ``partial`` / ``unavailable`` — and, load-bearing, an ``envelope``:
  one row per KFT §3.1 method saying whether a job of that shape ``runs``, which ``engine`` would
  run it, and otherwise the §8.1 grade (``out-of-envelope``) and the exact problem ``reason``
  `invoke` refuses it with (``engine-not-configured``, ``unsupported-method``,
  ``unsupported-modality``). A row that runs also says whether it takes a KFT §3.4 continuation
  leg (``resumes``); the shipped ladder answers ``false`` everywhere, so a caller holding a
  checkpoint learns that here rather than by dispatching. It also says **how big** a job it takes
  (``scale``): the engine agora ships is a small one, so a row stating only ``runs: true`` would
  advertise a deployment that takes any `dpo` job at any size, and a job past those figures is
  refused ``out-of-scale`` — about size, not about wiring, and repaired differently.
  Per method rather than per modality because a modality is a *set* of
  methods: agora's shipped ladder trains `text-generation` × `dpo` — the pair the ecosystem's
  specialized trainer refuses and routes here — and no other method on that modality, so a single
  ``available`` would advertise four refusals as runs. The rows are computed from the same ladder
  `invoke` runs on, so what a caller reads here and what it gets on dispatch are one fact stated
  twice. The ports, methods and cost stay published in every state: they describe what this
  provider *is for*, which is what a registry routes and a caller repairs against, and they become
  true for a method the moment an engine is wired behind its rung.
* **No endpoint is advertised that is not served.** A manifest address is a promise a peer will
  dial directly (ADR-0001 decision 3); a dead one is worse than an absent one. This build serves
  ``/health``, the agent card this manifest rides on, the `finetune` ``/invoke`` + ``/subscribe``
  task surface, and a completed run's outputs — the ``/exports`` §5.3 matrix and the ``/register``
  §8 registration — and publishes exactly those. ``invoke`` also rides each
  capability's own ``endpoint``, which is what ``endpointFor`` hands a caller — so a bridge that
  discovered this trainer through the registry gets the URL it actually posts a job to, not the
  agent card. ``subscribe`` is advertised alongside it, because a run's telemetry consumer is
  rarely the connection that opened the run (KCB §4, KFT §6). ``exports`` and ``register`` are
  published for the same reason: a run's §5 output outlives its stream, so the consumer that reads
  the export matrix (§5.3) or registers the minted model (§8) dials an address rather than holding
  a socket open for the whole run.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from . import KCB_VERSION, __version__
from .config import TrainerConfig
from .engine import REFUSAL_GRADE, EngineAdapter, MethodEnvelope, envelope
from .modality import MODALITIES, Modality
from .posture import EffectClass
from .records import RECORDS_MEDIA_TYPE, RECORDS_SHAPE

#: Where the agent card is served, and how a crawler finds it (KCB §3, pull population). The KCB
#: manifest rides on it; KCB 0.5.0 removed the standalone file it used to have (§2.2).
AGENT_CARD_PATH = "/.well-known/agent-card.json"

#: Which entry of the card's ``capabilities.extensions[]`` is the KCB manifest. Mirrored from
#: ``schemas/src/agent-card.ts``.
KCB_MANIFEST_EXTENSION_URI = "https://w3id.org/koine/kcb/manifest/0.3"

#: The invocable capability name every modality shares (KFT §2). Modality distinguishes them.
CAPABILITY_NAME = "finetune"

#: The `finetune` invoke task surface (KCB §4) — where a caller POSTs a job manifest and reads
#: back the §6 training-telemetry stream.
INVOKE_PATH = "/invoke"

#: The `finetune` subscribe surface (KCB §4) — where any *other* consumer reads the same §6
#: stream for a run named by its ``job`` id, from the beginning or from a step cursor.
SUBSCRIBE_PATH = "/subscribe"

#: The §5.3 export matrix of a completed run — the weight/export KMI assets with their media
#: types, their ``media:derived_from`` / ``media:variant_of`` lineage, and the §5.4 envelope.
EXPORTS_PATH = "/exports"

#: The §8 registration surface — where the minted model entity is registered in the discovery
#: registry, under the §5.4/FT-A output-egress rule, and where that entry is read back.
REGISTER_PATH = "/register"

#: The KMI weight/export media types the trainer produces (KFT §5.3, koine registry media-types).
WEIGHTS_MEDIA_TYPES: tuple[str, ...] = (
    "application/vnd.koine.model+safetensors",
    "application/vnd.koine.model+gguf",
)

#: The KINP entity type of a model, before its `modality` refinement (KFT §5.1).
MODEL_ENTITY_TYPE = "model"

#: A capability's ``state``: whether a configured §9 engine stands behind it (agora ADR-0001).
#: Three values because a modality is a *set* of methods and a deployment can serve part of it:
#: ``partial`` is the honest answer for a ladder that trains `text-generation` × `dpo` and refuses
#: the other four methods, and it is the state agora's own shipped default reports. Collapsing it
#: into ``available`` would advertise four refusals as runs; collapsing it into ``unavailable``
#: would hide the one job this provider exists to take. Either way the per-method ``envelope``
#: below is the load-bearing field — ``state`` is its summary.
STATE_AVAILABLE = "available"
STATE_PARTIAL = "partial"
STATE_UNAVAILABLE = "unavailable"

#: Why an unavailable capability is unavailable — the same problem code `invoke` refuses with,
#: so the manifest and the refusal name one thing.
NO_ENGINE_REASON = "engine-not-configured"

#: What a caller is told about an unavailable capability, in the manifest, before it dispatches.
NO_ENGINE_DETAIL = (
    "this deployment has no KFT §9 engine configured for this modality, so `invoke` refuses "
    "every job for it (agora ADR-0001); the ports and methods describe what the capability is "
    "for, and it becomes available when an engine is wired"
)

#: The summary reason when the refused methods do NOT share one §8.1 code — some rung serves the
#: method with nothing wired behind it, some method no rung serves at all. The per-method
#: ``envelope`` says which is which; this says "not all of them, look there".
PARTIAL_REASON = "method-not-served"

#: What a caller is told about a partly served modality, before it dispatches.
PARTIAL_DETAIL = (
    "this deployment runs some of this modality's KFT §3.1 methods and refuses the rest; the "
    "per-method `envelope` says which, and names the §8.1 problem code each refused method is "
    "answered with, so a caller can tell before dispatching whether ITS job runs here"
)

#: What each capability's nominal ``est_units`` is priced against — a single reference run per
#: modality, fixed so two providers' figures are comparable (the real gate is FT-E, US-3).
#:
#: A modality absent from this table has **no reference run to price**, and is published
#: ``unpriced`` rather than given an invented figure — KCB §2.1's own field for "the provider
#: could not price this route", explicitly "not the same as free". The three audio rows — KFT
#: 0.7.0's two generative ones and 0.8.0's `audio-text-to-text` — are exactly that: recognised so
#: an audio job is refused re-routably (§8.1), with no rung behind them and therefore no run this
#: deployment has ever measured.
NOMINAL_GPU_SECONDS: dict[str, int] = {
    "text-generation": 1_800_000,
    "image-text-to-text": 1_200_000,
    "video-text-to-text": 3_600_000,
    "text-to-image": 900_000,
    "text-to-video": 5_400_000,
}

#: Human-readable statement of the reference run, published as ``cost.basis``.
COST_BASIS = "nominal single run; admission recomputes per job (KFT §7, FT-E)"

#: The ``basis`` of a modality with no reference run — said in words, beside the ``unpriced`` flag.
UNPRICED_BASIS = (
    "no reference run: this deployment serves no rung for this modality, so it quotes no "
    "estimate rather than an invented one (KCB §2.1 `unpriced`; the per-method `envelope` "
    "carries the KFT §8.1 refusal)"
)

#: The cost meter for the whole capability class (KFT §2).
COST_METER = "gpu-seconds"

#: The KCB §4.3a **effect class** of `finetune` — what an invocation does that its caller cannot
#: undo, and whether that is confined to this authority domain. Declared here because §4.3a puts
#: the declaration on the participant that *implements* the capability, on its own card
#: (ADR-0007): no registry holds it, no policy file overrides it, and no third party asserts it
#: on another's behalf.
#:
#: Why these two values, and not narrower ones:
#:
#: * ``irreversible`` — a run mints a new model entity (§5.1) and weight/export assets (§5.3) and
#:   registers the model (§8). There is **no inverse anywhere on this bus**: nothing in KCB, KFT
#:   or KINP un-trains a model, withdraws a minted entity, or unmakes an asset whose id is the
#:   hash of its bytes. §4.3a's ``local`` rung is for a callee that *offers* the inverse; this one
#:   does not, so claiming it would be a declaration this provider cannot honour.
#: * ``external`` — §4.3e is explicit that a class *"covers the leg … including every dispatch the
#:   callee makes to fulfil it, not what the callee's own code does in isolation."* The leg here
#:   can reach compute outside this authority domain: an all-`exportable` corpus MAY burst to a
#:   rented GPU (KFT §4.2, :mod:`agora_trainer.placement`), which puts the caller's corpus and the
#:   base weights outside. That the §4.2 gate pins a `local-only` corpus to in-tier compute is
#:   true and is not a narrowing of *this* field: a capability declares one class covering every
#:   invocation it serves, and the widest reachable one is what a caller must be able to read
#:   before it dispatches.
#:
#: A deployment that cannot burst — no cloud placement wired at all — declares a narrower class by
#: publishing a manifest that says so; it does not get one by default, because §4.3a's fail-safe
#: direction runs the other way and a default that reads as benign is a silent grant of
#: permanence.
FINETUNE_EFFECT = EffectClass(
    reversibility="irreversible",
    visibility="external",
    note=(
        "a finetune mints a model entity and weight assets with no inverse on this bus, and the "
        "leg may place an exportable corpus on compute outside this authority domain (KFT §4.2 "
        "burst); a local-only corpus stays in-tier by the §4.2 gate, which refuses rather than "
        "downgrades"
    ),
)


def base_model_port(modality: Modality) -> dict[str, Any]:
    """The base-model input — a `model` entity, refined by modality (KFT §2/§5.1)."""
    return {"plane": "entity", "types": [MODEL_ENTITY_TYPE, modality.name], "shape": "base-model"}


def finetuned_model_port(modality: Modality) -> dict[str, Any]:
    """The finetuned-model output — a new `model` entity, same modality refinement (KFT §2)."""
    return {
        "plane": "entity",
        "types": [MODEL_ENTITY_TYPE, modality.name],
        "shape": "finetuned-model",
    }


def weights_port() -> dict[str, Any]:
    """The weights output — a media port carrying the registered model formats (KFT §5.3).

    ``world_pattern: "*"`` (delta J): model weights are world-agnostic, so the port serves any
    world rather than claiming one.
    """
    return {
        "plane": "media",
        "media_types": list(WEIGHTS_MEDIA_TYPES),
        "world_pattern": "*",
        "shape": "weights",
    }


def training_records_port() -> dict[str, Any]:
    """The ``dataset.records[]`` input — a producer's training exhaust (KFT §2/§4.1, FT-M).

    Its own port, on every modality: a training-record JSONL is neither a KGP pack nor
    image/video/audio bytes, so without this the exhaust has no path-searchable arrival point
    and the FT-I per-sample join surface would be unroutable.
    """
    return {
        "plane": "media",
        "media_types": [RECORDS_MEDIA_TYPE],
        "world_pattern": "*",
        "shape": RECORDS_SHAPE,
    }


def training_set_ports(modality: Modality) -> list[dict[str, Any]]:
    """The training-set inputs — knowledge and/or media, by modality (KFT §3.1/§4.1)."""
    ports: list[dict[str, Any]] = []
    if modality.consumes_knowledge:
        ports.append({"plane": "knowledge", "dialect": "grounding-only", "shape": "training-set"})
    if modality.consumes_media:
        ports.append(
            {"plane": "media", "media_types": list(modality.media_types), "shape": "training-set"}
        )
    ports.append(training_records_port())
    return ports


def envelope_row(row: MethodEnvelope) -> dict[str, Any]:
    """One published method row: does it run, on what engine, and if not, with which code.

    ``reason`` is the §8.1 problem code `invoke` will answer this method with, verbatim — a
    caller that reads the manifest and a caller that dispatches get the same string, so the two
    surfaces cannot drift into telling different stories about the same pair.
    """
    entry: dict[str, Any] = {"method": row.method, "runs": row.runs}
    if row.engine is not None:
        entry["engine"] = row.engine
    if row.reason is not None:
        entry["code"] = REFUSAL_GRADE
        entry["reason"] = row.reason
    if row.runs:
        # Only where the pair runs at all: KFT §3.4 resumption is a question about a job that
        # would otherwise be taken, and answering it on a row that already refuses would state
        # two refusals for one dispatch. `False` here is a promise a caller can act on — bring a
        # cold job, or take the leg elsewhere — and it is what the shipped ladder answers.
        entry["resumes"] = row.resumes
        if row.scale is not None:
            # And how big a job it takes. Same rule, same reason: a `runs: true` with no size on
            # it advertises a deployment that will take any job of this shape, which the engine
            # agora ships will not — that is the advertise-then-refuse failure the envelope is
            # published to prevent. The figures here are the ones `invoke` measures a job against
            # and the ones its `out-of-scale` refusal quotes back, so a caller can size its own
            # job before dispatching instead of discovering the ceiling by hitting it.
            entry["scale"] = row.scale.describe()
    return entry


def availability(modality: Modality, ladder: Iterable[EngineAdapter]) -> dict[str, Any]:
    """The capability's ``state`` + per-method ``envelope`` for ``modality`` (KFT §2/§8.1).

    An advertised capability that always refuses is a routing lie, and so is one advertised
    ``available`` when four of its five methods refuse. So the envelope is published **per
    method** — each row saying whether a job of that shape runs, which engine would run it, and
    which §8.1 problem code it is refused with otherwise — and ``state`` summarizes it. A caller
    can tell before dispatching whether *its* job will run, not merely whether some job will
    (agora ADR-0001; the §8.1 grade is ``out-of-envelope``, i.e. re-routable).
    """
    rows = envelope(modality.name, modality.methods, ladder)
    runnable = [row for row in rows if row.runs]
    entry: dict[str, Any] = {
        "state": (
            STATE_AVAILABLE
            if len(runnable) == len(rows)
            else STATE_PARTIAL
            if runnable
            else STATE_UNAVAILABLE
        ),
        "envelope": [envelope_row(row) for row in rows],
    }
    if runnable:
        entry["engine"] = runnable[0].engine
    refused = [row for row in rows if not row.runs]
    if refused:
        reasons = {row.reason for row in refused}
        unanimous = reasons.pop() if len(reasons) == 1 else None
        entry["unavailable"] = {
            "code": REFUSAL_GRADE,
            # The summary is only ever a single code when the refused methods actually share one.
            # Where they do not — some rung serves the method with no engine behind it, some
            # method no rung serves at all — the summary says so and the envelope carries the
            # detail, rather than picking one of the two and mis-stating the other.
            "reason": unanimous or PARTIAL_REASON,
            "detail": NO_ENGINE_DETAIL if unanimous == NO_ENGINE_REASON else PARTIAL_DETAIL,
            "methods": [row.method for row in refused],
        }
    return entry


def capability(
    modality: Modality, base_url: str, ladder: Iterable[EngineAdapter] = ()
) -> dict[str, Any]:
    """The `finetune` capability for one modality (KFT §2), stated with its engine's state."""
    return {
        "name": CAPABILITY_NAME,
        # The capability's own dialable endpoint (KCB §2) — `endpointFor` prefers it, so a
        # caller that found this trainer by capability gets the invoke URL, not the agent card.
        "endpoint": f"{base_url}{INVOKE_PATH}",
        # Not part of KCB's capability shape, but read straight through the manifest narrower —
        # they let the registry (US-5) distinguish this general provider's broad surface from a
        # specialized provider's narrower one (KFT §3.1/§8, FT-K).
        "modality": modality.name,
        "methods": list(modality.methods),
        # KCB §4.3a — the operand a caller's declared posture reads. Published on every
        # capability in every state: it says what an invocation would do that the caller cannot
        # undo, which is a fact about the capability rather than about whether an engine is
        # wired behind it today. Outside the port's `schema_id` digest (§7.1) as `cost` is, so
        # declaring it breaks no payload pin.
        "effect": FINETUNE_EFFECT.describe(),
        **availability(modality, ladder),
        "inputs": [base_model_port(modality), *training_set_ports(modality)],
        "outputs": [finetuned_model_port(modality), weights_port()],
        "cost": nominal_cost(modality),
    }


def nominal_cost(modality: Modality) -> dict[str, Any]:
    """The capability's nominal ``cost`` block (KCB §2.1 delta K, KFT §2/§7).

    Priced from :data:`NOMINAL_GPU_SECONDS` where this deployment has a reference run, and
    ``unpriced`` where it has none — a figure invented for a rung nobody runs is worse than an
    honest refusal to quote, because ``est_units`` is what a caller gates spend on.
    """
    nominal = NOMINAL_GPU_SECONDS.get(modality.name)
    if nominal is None:
        return {
            "tier": "local",
            "meter": COST_METER,
            # `unpriced` is the load-bearing field; `est_units` is required by the shape, and 0
            # here means "no estimate", which is why the flag must be read first (§2.1: an
            # unpriced capability is never preferred over a known-zero-cost one).
            "est_units": 0,
            "basis": UNPRICED_BASIS,
            "unpriced": True,
        }
    return {
        "tier": "local",
        "meter": COST_METER,
        "est_units": nominal,
        "basis": COST_BASIS,
        "unpriced": False,
    }


def capability_manifest(
    config: TrainerConfig, ladder: Iterable[EngineAdapter] = ()
) -> dict[str, Any]:
    """The full KCB manifest for ``config`` and the §9 engine ``ladder``. Never raises.

    ``ladder`` defaults to empty — no engine — so a caller that forgets it under-promises rather
    than over-promises; the served manifest passes the ladder `invoke` actually runs on, so the
    two can never disagree (agora ADR-0001).
    """
    base = config.base_url.rstrip("/")
    standing = config.standing_posture
    return {
        "kcb_version": KCB_VERSION,
        "identity": config.identity,
        "version": __version__,
        # KCB §4.3b: a posture MAY be published on a card as the standing posture a participant
        # executes under. Emitted only when this deployment declared one — a card that carries
        # no `posture` has declared nothing, which restricts nothing (§4.3c), and is not the
        # same claim as a card carrying an empty `admits`.
        **({"posture": standing.describe()} if standing is not None else {}),
        "endpoints": {
            "invoke": f"{base}{INVOKE_PATH}",
            "subscribe": f"{base}{SUBSCRIBE_PATH}",
            "exports": f"{base}{EXPORTS_PATH}",
            "register": f"{base}{REGISTER_PATH}",
            "health": f"{base}/health",
            "manifest": f"{base}{AGENT_CARD_PATH}",
        },
        "produces": _unique(
            _each(MODALITIES, finetuned_model_port) + [weights_port()],
        ),
        "consumes": _unique(
            _each(MODALITIES, base_model_port)
            + [port for m in MODALITIES for port in training_set_ports(m)],
        ),
        "capabilities": [capability(m, base, ladder) for m in MODALITIES],
        "auth": {
            "scheme": "capability-token",
            # KFT §7: `invoke:finetune` per-world, per-capability, carrying a `budget_units`
            # ceiling (KCB delta K) that admission enforces before provisioning (US-3).
            "grants_required": [f"invoke:{CAPABILITY_NAME}"],
            "budget_units": {
                "supported": True,
                "currency": "budget_units",
                "meter": COST_METER,
            },
        },
    }


def agent_card(config: TrainerConfig, ladder: Iterable[EngineAdapter] = ()) -> dict[str, Any]:
    """The A2A agent card, carrying the KCB manifest as its one extension (KCB §2).

    It names no ``url``: the trainer's verbs are plain HTTP at the manifest's own ``endpoints``,
    and an address here would promise an A2A ``message/send`` nothing answers.
    """
    return {
        "name": config.identity,
        "version": __version__,
        "capabilities": {
            "extensions": [
                {
                    "uri": KCB_MANIFEST_EXTENSION_URI,
                    "description": "KCB capability manifest (koine capability-bus.md §2).",
                    "required": False,
                    "params": capability_manifest(config, ladder),
                }
            ]
        },
    }


def _each(modalities: Iterable[Modality], build: Any) -> list[dict[str, Any]]:
    return [build(m) for m in modalities]


def _unique(ports: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Dedupe ports by value, keeping first-seen order (modalities share some ports)."""
    seen: list[dict[str, Any]] = []
    for port in ports:
        if port not in seen:
            seen.append(port)
    return seen
