"""Shared fixtures: a config from an explicit environment, canonical jobs, and a wired engine.

Every test states its whole configuration inline, so a developer's real environment cannot
silently change what the manifest advertises. The job builders return fresh dicts so a test
that mutates one cannot leak into another.

**Engines are wired explicitly.** A test that needs a run injects the recorded runs the way a
deployment injects its launcher — through :func:`recorded_ladder` — and nothing falls back to a
recording on its own; that is the defect this arrangement exists to keep out. Three ladders, each
a real posture rather than a convenience:

* :func:`recorded_ladder` (autouse) — the LLaMA-Factory + diffusers rungs replaying captured runs.
* :func:`unwired_engines` — a deployment with **no** engine wired at all, which is what the
  ADR-0001 "it refuses rather than replaying" assertions are about.
* :func:`served_default` / :func:`shipped_ladder` — the ladder a stock deployment actually serves:
  the reference `dpo` engine wired, every other rung not (agora ADR-0001).
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_trainer.app import app, get_ladder
from agora_trainer.config import TrainerConfig
from agora_trainer.diffusers import DiffusersAdapter, recorded_image_run
from agora_trainer.engine import EngineAdapter
from agora_trainer.llama_factory import LlamaFactoryAdapter, recorded_text_run
from agora_trainer.manifest import AGENT_CARD_PATH, KCB_MANIFEST_EXTENSION_URI
from agora_trainer.preference import RecordsFetch
from agora_trainer.runner import LADDER, reference_ladder

#: The offline preference corpus the `dpo` rung trains on — a real JSONL record file (a
#: ``dataset-jsonl-header`` first line, then eight preference rows), read the way a live
#: deployment's `fetch:asset` would read the asset the job references.
PREFERENCE_RECORDS = Path(__file__).resolve().parent / "data" / "preference-pairs.jsonl"

#: The KMI asset id the fixture job references it by. A test's stand-in fetch answers to exactly
#: this id and nothing else, so a job pointing somewhere else resolves to no rows — which is the
#: refusal path, not a silent substitution.
PREFERENCE_ASSET = "example:asset:blake3-pref0001"


def served_manifest(client: TestClient) -> dict[str, Any]:
    """The KCB manifest as a crawl reads it: off the agent card's one extension (KCB §3)."""
    card = client.get(AGENT_CARD_PATH).json()
    (extension,) = card["capabilities"]["extensions"]
    assert extension["uri"] == KCB_MANIFEST_EXTENSION_URI
    manifest: dict[str, Any] = extension["params"]
    return manifest


def recorded_ladder() -> tuple[EngineAdapter, ...]:
    """The §9 ladder with both rungs wired to their recorded runs (KFT §9).

    The test-suite stand-in for a deployment's launcher: same injection point (``run_source``),
    same adapter code, real captured per-step logs. A rung is *configured* here, so it runs
    instead of refusing.
    """
    return (
        LlamaFactoryAdapter(run_source=recorded_text_run()),
        DiffusersAdapter(run_source=recorded_image_run()),
    )


@pytest.fixture(autouse=True)
def wired_engines() -> Iterator[None]:
    """Wire the recorded ladder into the app for every test that drives its HTTP surface."""
    app.dependency_overrides[get_ladder] = recorded_ladder
    yield
    app.dependency_overrides.pop(get_ladder, None)


@pytest.fixture
def unwired_engines() -> Iterator[None]:
    """A deployment with **no** engine wired: every job is refused (agora ADR-0001).

    Injected explicitly rather than by dropping the override, because the served default is no
    longer this — it is :func:`~agora_trainer.runner.reference_ladder`, the one engine agora
    ships. This posture is still real (any deployment that wires nothing has it) and it is what
    the ADR-0001 refusal assertions are about, so it gets a name instead of being whatever the
    default happens to be.
    """
    app.dependency_overrides[get_ladder] = lambda: LADDER
    yield
    app.dependency_overrides.pop(get_ladder, None)


@pytest.fixture
def served_default() -> Iterator[None]:
    """The ladder a stock ``python -m agora_trainer`` actually serves — no overrides at all."""
    app.dependency_overrides.pop(get_ladder, None)
    yield


def shipped_ladder() -> tuple[EngineAdapter, ...]:
    """The served default with a records fetch behind it — a deployment that can reach its data.

    The reference engine is wired either way; what this adds is the `fetch:asset` path a live
    deployment supplies, so a `dpo` job resolves to real preference rows and trains instead of
    being refused ``preference-pairs-unavailable``.
    """
    return reference_ladder(records_fetch=records_fetch())


def config_for(**env: str) -> TrainerConfig:
    """A config from exactly these variables — no process env."""
    return TrainerConfig.from_env(env)


def _header() -> dict[str, Any]:
    """A valid dataset-jsonl-header (koine schema) — carries tier + license + provenance."""
    return {
        "record": "header",
        "contractVersion": "0.4.0",
        "datasetKind": "rules-sft",
        "source": "insimul",
        "tier": "synthetic",
        "license": "CC-BY-4.0",
        "generatedAt": "2026-07-23T00:00:00Z",
        "provenance": {"world": "insimul:world:alderforest"},
    }


def valid_text_job(**overrides: Any) -> dict[str, Any]:
    """A schema-valid, FT-F-compatible text-generation QLoRA job (KFT §3) the US-2 engine runs."""
    job: dict[str, Any] = {
        "kft_version": "0.3.0",
        "job": "orchestrator:activity:ft-run/9f2a",
        "base_model": "pinakes:model:qwen2.5-3b-instruct",
        "modality": "text-generation",
        "method": "qlora",
        "dataset": {
            "knowledge": ["kgp:pack:sha256-7b1e0f3c9a2d"],
            "header": _header(),
        },
        "hyperparams": {"epochs": 3, "lr": 0.0002, "max_seq_len": 2048},
        "export": ["gguf:Q4_K_M", "safetensors-adapter"],
        "compute": {"class": "local-mps", "egress": "derived"},
        "seed": 42,
        "config_hash": "sha256-cfg9f2a",
    }
    job.update(overrides)
    return job


def exhaust_header(**overrides: Any) -> dict[str, Any]:
    """A KFT 0.4.0 ``dataset-jsonl-header`` for a producing application's exhaust.

    Carries the two axes 0.4.0 added: the explicit ``egress`` class the §4.2 gate reads (FT-N)
    and the ``recordCount`` the §7 estimate is sized from (FT-P).
    """
    header: dict[str, Any] = {
        "record": "header",
        "contractVersion": "0.4.0",
        "datasetKind": "nl-edit",
        "source": "mediastore",
        "tier": "personal",
        "license": "PERSONAL",
        "egress": "local-only",
        "recordCount": 300,
        "generatedAt": "2026-08-06T00:00:00Z",
        "provenance": {"runs": 300},
    }
    header.update(overrides)
    return header


def exhaust_job(**overrides: Any) -> dict[str, Any]:
    """A producer's training exhaust as a by-reference KFT dataset (§4.1, FT-M).

    The koine scenario's shape: an application's recorded runs, serialized as a training-record
    JSONL, minted as a KMI asset, and referenced — never inlined — with its header copied into
    the manifest so the gate runs before a byte moves.
    """
    job: dict[str, Any] = {
        "kft_version": "0.4.0",
        "job": "orchestrator:activity:ft-run/e9d7",
        "base_model": "refkb:model:qwen2.5-3b-instruct",
        "modality": "text-generation",
        "method": "qlora",
        "dataset": {
            "records": ["mediastore:asset:blake3-e9d7a1"],
            "header": [exhaust_header()],
        },
        "hyperparams": {"epochs": 1, "lr": 0.0002, "max_seq_len": 2048},
        "export": ["safetensors-adapter"],
        "compute": {"class": "local-mps", "egress": "derived"},
        "seed": 42,
        "config_hash": "sha256-cfge9d7",
    }
    job.update(overrides)
    return job


def preference_records() -> list[dict[str, Any]]:
    """Every line of the offline preference record file, header included (KFT §4.1)."""
    with PREFERENCE_RECORDS.open(encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def preference_header() -> dict[str, Any]:
    """The file's actual first record — what the job copies inline (FT-O)."""
    return preference_records()[0]


def preference_rows() -> list[dict[str, Any]]:
    """The training rows past the header — the ``(prompt, chosen, rejected)`` triples."""
    return preference_records()[1:]


def records_fetch(rows: list[dict[str, Any]] | None = None) -> RecordsFetch:
    """A `fetch:asset` stand-in that serves :data:`PREFERENCE_ASSET` and nothing else (KMI §7).

    What a deployment injects, minus the fabric: the grant-scoped fetch a live provider would use
    to pull a ``dataset.records[]`` file. Any other id fetches nothing, so a job that references a
    corpus this build cannot reach is refused rather than trained on whatever was lying around.
    """
    served = preference_rows() if rows is None else rows

    def fetch(ref: str) -> list[dict[str, Any]]:
        return served if ref == PREFERENCE_ASSET else []

    return fetch


def preference_job(**overrides: Any) -> dict[str, Any]:
    """A schema-valid `text-generation` × `dpo` job — the pair lugh refuses and routes here.

    Its dataset is a ``records[]`` reference with the file's header copied inline (FT-M/FT-O),
    because KFT §4.1 puts preference pairs in the training-record slot: a pair is two responses to
    one prompt, which is neither a KGP pack nor media bytes.

    ``lr`` is stated for the **reference engine's** parameter scale (a softmax over a few hundred
    token logits), not a 3B transformer's. The engine honours whatever a job states rather than
    rescaling it, so a job authored for a transformer runs here and barely moves — which
    ``test_preference.py`` pins, rather than hiding it behind a fudge factor.
    """
    job: dict[str, Any] = {
        "kft_version": "0.4.0",
        "job": "orchestrator:activity:ft-run/pref01",
        "base_model": "pinakes:model:qwen2.5-3b-instruct",
        "modality": "text-generation",
        "method": "dpo",
        "dataset": {"records": [PREFERENCE_ASSET], "header": [preference_header()]},
        "hyperparams": {"epochs": 12, "lr": 50, "max_seq_len": 2048, "dpo": {"beta": 0.1}},
        "export": ["safetensors-adapter"],
        "compute": {"class": "local-mps", "egress": "derived"},
        "seed": 20260826,
        "config_hash": "sha256-cfgpref01",
    }
    job.update(overrides)
    return job
