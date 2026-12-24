"""The KCB `finetune` capability manifest (koine/specs/capability-bus.md §2, KFT §2)."""

from __future__ import annotations

import ast
import json
from pathlib import Path
from typing import Any

import pytest

from agora_trainer import KCB_VERSION, TRAINER_IDENTITY
from agora_trainer.app import get_ladder
from agora_trainer.config import BASE_URL_ENV
from agora_trainer.manifest import (
    AGENT_CARD_PATH,
    CAPABILITY_NAME,
    INVOKE_PATH,
    NO_ENGINE_REASON,
    PARTIAL_REASON,
    STATE_AVAILABLE,
    STATE_PARTIAL,
    STATE_UNAVAILABLE,
    WEIGHTS_MEDIA_TYPES,
    agent_card,
    capability_manifest,
)
from agora_trainer.modality import MODALITIES
from agora_trainer.preference import PreferenceAdapter
from agora_trainer.records import RECORDS_MEDIA_TYPE, RECORDS_SHAPE
from agora_trainer.runner import LADDER
from conftest import config_for, recorded_ladder, shipped_ladder


def manifest_for(**env: str) -> dict[str, Any]:
    return capability_manifest(config_for(**env))


def methods_that_run(manifest: dict[str, Any], modality: str) -> list[str]:
    """The methods the published envelope says a job would actually be run for."""
    entry = caps_for_modality(manifest, modality)
    return [row["method"] for row in entry["envelope"] if row["runs"]]


def caps_for_modality(manifest: dict[str, Any], modality: str) -> dict[str, Any]:
    found = next(c for c in manifest["capabilities"] if c["modality"] == modality)
    assert isinstance(found, dict)
    return found


class TestShape:
    def test_it_declares_the_spec_version_and_a_kinp_identity(self) -> None:
        manifest = manifest_for()
        assert manifest["kcb_version"] == KCB_VERSION
        assert manifest["identity"] == TRAINER_IDENTITY
        assert manifest["identity"].startswith("agora:agent:")

    def test_the_card_a_registry_crawls_is_this_provider_and_carries_the_manifest(self) -> None:
        card = agent_card(config_for(), get_ladder())
        assert card["name"] == TRAINER_IDENTITY
        (extension,) = card["capabilities"]["extensions"]
        assert extension["params"] == capability_manifest(config_for(), get_ladder())
        # An A2A address would promise a `message/send` this service does not answer.
        assert "url" not in card

    def test_one_finetune_capability_per_modality(self) -> None:
        manifest = manifest_for()
        assert {c["name"] for c in manifest["capabilities"]} == {CAPABILITY_NAME}
        assert [c["modality"] for c in manifest["capabilities"]] == [m.name for m in MODALITIES]

    def test_endpoints_follow_the_configured_public_base_url(self) -> None:
        manifest = manifest_for(**{BASE_URL_ENV: "https://trainer.example/"})
        assert manifest["endpoints"]["manifest"] == f"https://trainer.example{AGENT_CARD_PATH}"

    def test_it_advertises_no_endpoint_it_does_not_serve(self) -> None:
        """A manifest address is a promise a peer will dial directly (ADR-0001 decision 3)."""
        assert set(manifest_for()["endpoints"]) == {
            "invoke",
            "subscribe",
            "exports",
            "register",
            "health",
            "manifest",
        }

    def test_every_capability_carries_the_invoke_endpoint_a_caller_dials(self) -> None:
        """`endpointFor` prefers a capability's own endpoint — so it must be the invoke URL.

        A bridge that discovered this trainer by capability (KFT §8) posts a job manifest to
        whatever came back. Without this it would get the agent card and POST a job at it.
        """
        manifest = manifest_for(**{BASE_URL_ENV: "https://trainer.example"})
        assert {c["endpoint"] for c in manifest["capabilities"]} == {
            f"https://trainer.example{INVOKE_PATH}"
        }
        assert manifest["endpoints"]["invoke"] == f"https://trainer.example{INVOKE_PATH}"

    def test_auth_declares_the_finetune_grant_and_spend_ceiling(self) -> None:
        auth = manifest_for()["auth"]
        assert auth["scheme"] == "capability-token"
        assert auth["grants_required"] == [f"invoke:{CAPABILITY_NAME}"]
        assert auth["budget_units"]["supported"] is True
        assert auth["budget_units"]["meter"] == "gpu-seconds"


class TestPorts:
    def test_ports_span_planes_data_in_model_out(self) -> None:
        """KFT §2: entity + knowledge/media in, entity + media out — one cross-plane capability."""
        text = caps_for_modality(manifest_for(), "text-generation")
        base = next(p for p in text["inputs"] if p["plane"] == "entity")
        assert base == {
            "plane": "entity",
            "types": ["model", "text-generation"],
            "shape": "base-model",
        }
        assert any(p["plane"] == "knowledge" for p in text["inputs"])
        out_model = next(p for p in text["outputs"] if p["plane"] == "entity")
        assert out_model["shape"] == "finetuned-model"
        weights = next(p for p in text["outputs"] if p["plane"] == "media")
        assert weights["media_types"] == list(WEIGHTS_MEDIA_TYPES)

    def test_text_generation_consumes_knowledge_plus_the_record_files(self) -> None:
        """Its corpus is knowledge — but a producer's exhaust arrives on the records port (FT-M)."""
        text = caps_for_modality(manifest_for(), "text-generation")
        assert {p["plane"] for p in text["inputs"]} == {"entity", "knowledge", "media"}
        media = [p for p in text["inputs"] if p["plane"] == "media"]
        assert media == [
            {
                "plane": "media",
                "media_types": [RECORDS_MEDIA_TYPE],
                "world_pattern": "*",
                "shape": RECORDS_SHAPE,
            }
        ]

    def test_every_modality_accepts_the_training_records_port(self) -> None:
        """KFT §2/§4.1: a training-record JSONL is path-searchable on every modality (FT-M)."""
        manifest = manifest_for()
        for m in MODALITIES:
            inputs = caps_for_modality(manifest, m.name)["inputs"]
            assert any(
                p.get("shape") == RECORDS_SHAPE and p["media_types"] == [RECORDS_MEDIA_TYPE]
                for p in inputs
            ), m.name

    def test_multimodal_modalities_consume_media(self) -> None:
        """text-to-image / -video ride the media plane; VLM rides both (KFT §3.1/§4.1)."""
        t2i = caps_for_modality(manifest_for(), "text-to-image")
        media = next(p for p in t2i["inputs"] if p["plane"] == "media")
        assert media["media_types"] == ["image/*"]
        assert media["shape"] == "training-set"

        vlm = caps_for_modality(manifest_for(), "image-text-to-text")
        assert {p["plane"] for p in vlm["inputs"]} == {"entity", "knowledge", "media"}

    def test_the_modality_rides_the_entity_port_types(self) -> None:
        """§5.1 model-entity `modality` refinement — what makes find-by-modality work."""
        for m in MODALITIES:
            out = next(
                p
                for p in caps_for_modality(manifest_for(), m.name)["outputs"]
                if p["plane"] == "entity"
            )
            assert out["types"] == ["model", m.name]


#: The three audio `modality` tokens this build recognises and runs no rung for — the two KFT
#: 0.7.0 added and the audio-understanding row 0.8.0 added.
AUDIO_MODALITIES = frozenset({"text-to-audio", "audio-to-audio", "audio-text-to-text"})


class TestEngineState:
    """agora ADR-0001: an advertised capability that always refuses is a routing lie."""

    def test_with_no_engine_every_modality_is_advertised_unavailable(self) -> None:
        """A deployment carrying the rungs with nothing wired behind them (agora ADR-0001)."""
        for entry in capability_manifest(config_for(), LADDER)["capabilities"]:
            assert entry["state"] == STATE_UNAVAILABLE, entry["modality"]
            # The KFT §8.1 grade `invoke` will answer with — discoverable before dispatching.
            assert entry["unavailable"]["code"] == "out-of-envelope"
            assert "engine" not in entry
            assert not any(row["runs"] for row in entry["envelope"])
            served = [row for row in entry["envelope"] if row.get("engine")]
            if served:
                assert all(row["reason"] == NO_ENGINE_REASON for row in served)
            else:
                # A modality NO rung on the ladder claims — the three audio rows today.
                # Still `out-of-envelope` and still re-routable: the point of carrying a token
                # this build does not run is that the refusal is graded, not terminal.
                assert entry["modality"] in AUDIO_MODALITIES, entry["modality"]
                assert all(row["reason"] == "unsupported-modality" for row in entry["envelope"])

    def test_the_audio_rows_are_carried_though_no_rung_runs_them(self) -> None:
        """KFT 0.7.0's two tokens and 0.8.0's third, and why omitting one would be the wrong answer.

        §8.1 grades a refusal on whether *another* provider could take the job. An unknown
        token is `invalid` — terminal, no `route_to[]`, and a lie about a coherent job. A
        known-but-unserved one is `out-of-envelope`, re-routable. So the rows are published
        (koine `docs/reference/generative-audio-modalities-downstream.md`, AUD-4/AUD-5) and
        every one of their methods refuses, which claims nothing about training audio.
        """
        manifest = capability_manifest(config_for(), recorded_ladder())
        advertised = {entry["modality"] for entry in manifest["capabilities"]}
        assert advertised >= AUDIO_MODALITIES
        for name in AUDIO_MODALITIES:
            entry = caps_for_modality(manifest, name)
            assert entry["state"] == STATE_UNAVAILABLE
            assert entry["unavailable"]["code"] == "out-of-envelope"
            assert not any(row["runs"] for row in entry["envelope"])
            # The media port a coherent audio job would arrive on, so the refusal is about the
            # engine rather than about a plane the capability could not name.
            media = [port for port in entry["inputs"] if port.get("shape") == "training-set"]
            assert any("audio/*" in port.get("media_types", []) for port in media)

    def test_with_no_ladder_at_all_nothing_is_even_claimed(self) -> None:
        """The under-promising default: a caller that forgets the ladder advertises no runs."""
        for entry in manifest_for()["capabilities"]:
            assert entry["state"] == STATE_UNAVAILABLE, entry["modality"]
            assert entry["unavailable"]["reason"] == "unsupported-modality"
            assert not any(row["runs"] for row in entry["envelope"])

    def test_a_wired_engine_makes_its_modalities_available_and_names_itself(self) -> None:
        manifest = capability_manifest(config_for(), recorded_ladder())
        states = {c["modality"]: (c["state"], c.get("engine")) for c in manifest["capabilities"]}
        assert states["image-text-to-text"] == (STATE_AVAILABLE, "llama-factory")
        assert states["text-to-image"] == (STATE_AVAILABLE, "diffusers")
        # `text-generation` advertises five methods and this ladder runs three of them, so the
        # honest state is `partial` — the per-method envelope says which three.
        assert states["text-generation"] == (STATE_PARTIAL, "llama-factory")
        assert methods_that_run(manifest, "text-generation") == ["sft", "lora", "qlora"]


class TestThePerMethodEnvelope:
    """AC: a caller can tell *before dispatching* whether ITS job runs — not whether some job does.

    The over-promise this closes: with `state` alone, a ladder that trains three of a modality's
    five methods advertises `available`, and the two it refuses look like runs until one is sent.
    """

    def test_every_advertised_method_has_a_row(self) -> None:
        for entry in manifest_for()["capabilities"]:
            assert [row["method"] for row in entry["envelope"]] == entry["methods"]

    def test_a_refused_method_carries_the_code_invoke_will_answer_with(self) -> None:
        """One fact stated twice: the manifest's `reason` IS the refusal's problem code."""
        manifest = capability_manifest(config_for(), shipped_ladder())
        text = caps_for_modality(manifest, "text-generation")
        reasons = {row["method"]: row.get("reason") for row in text["envelope"]}
        assert reasons == {
            # a rung serves these and has no engine wired behind it — wire one
            "sft": "engine-not-configured",
            "lora": "engine-not-configured",
            "qlora": "engine-not-configured",
            # no rung serves `full` at all — this provider will not run it however it is wired
            "full": "unsupported-method",
            # the one agora ships an engine for
            "dpo": None,
        }
        refused = [row for row in text["envelope"] if row.get("reason")]
        assert all(row["code"] == "out-of-envelope" for row in refused)

    def test_the_shipped_ladder_advertises_itself_as_partial_and_names_the_engine(self) -> None:
        """agora's own default: `dpo` runs, the other four refuse. `available` would be a lie."""
        manifest = capability_manifest(config_for(), shipped_ladder())
        text = caps_for_modality(manifest, "text-generation")
        assert text["state"] == STATE_PARTIAL
        assert methods_that_run(manifest, "text-generation") == ["dpo"]
        assert next(r for r in text["envelope"] if r["method"] == "dpo")["engine"] == (
            "agora-reference-dpo"
        )
        assert text["unavailable"]["reason"] == PARTIAL_REASON
        assert text["unavailable"]["methods"] == ["sft", "lora", "qlora", "full"]

    def test_a_modality_no_rung_serves_says_so_per_method(self) -> None:
        """`unsupported-modality` — a different repair from "wire an engine" (KFT §8.1).

        A deployment carrying only the preference rung: `text-to-video` has no rung at all there,
        so no wiring would ever make it run and the caller is told to take the job elsewhere,
        rather than told to configure something.
        """
        manifest = capability_manifest(config_for(), (PreferenceAdapter(),))
        video = caps_for_modality(manifest, "text-to-video")
        assert video["state"] == STATE_UNAVAILABLE
        assert [row["reason"] for row in video["envelope"]] == ["unsupported-modality"]
        assert all("engine" not in row for row in video["envelope"])

    def test_a_method_no_rung_serves_is_distinct_from_one_with_no_engine_wired(self) -> None:
        """Both refuse; only one of them is repaired by wiring an engine (agora ADR-0001)."""
        text = caps_for_modality(
            capability_manifest(config_for(), (PreferenceAdapter(),)), "text-generation"
        )
        reasons = {row["method"]: row["reason"] for row in text["envelope"] if row.get("reason")}
        # One modality, one ladder, two different repairs: the rung serves `dpo` and has nothing
        # behind it (wire an engine), and serves none of the other four however it is wired.
        assert reasons == {
            "dpo": "engine-not-configured",
            "sft": "unsupported-method",
            "lora": "unsupported-method",
            "qlora": "unsupported-method",
            "full": "unsupported-method",
        }

    def test_the_ports_and_cost_are_published_either_way(self) -> None:
        """What the capability is *for* does not change with the engine — a caller repairs on it."""
        unavailable = caps_for_modality(manifest_for(), "text-generation")
        available = caps_for_modality(
            capability_manifest(config_for(), recorded_ladder()), "text-generation"
        )
        for field in ("name", "endpoint", "methods", "inputs", "outputs", "cost"):
            assert unavailable[field] == available[field], field


class TestCost:
    def test_cost_is_metered_in_gpu_seconds(self) -> None:
        """Fine-tuning's natural unit — the KCB cost/grant machinery is load-bearing (KFT §2/§7)."""
        for entry in manifest_for()["capabilities"]:
            assert entry["cost"]["meter"] == "gpu-seconds"
            if entry["modality"] in AUDIO_MODALITIES:
                # No rung, so no reference run, so no quote — KCB §2.1's `unpriced`, which is
                # explicitly NOT "free". Inventing a figure here would be a number a caller gates
                # spend on that nothing ever measured.
                assert entry["cost"]["unpriced"] is True
                assert "no reference run" in entry["cost"]["basis"]
            else:
                assert entry["cost"]["est_units"] > 0
                assert entry["cost"]["unpriced"] is False

    def test_it_advertises_only_the_general_methods_it_serves(self) -> None:
        """US-5 leans on this: the general surface is broad, distinguishable from a specialist."""
        text = caps_for_modality(manifest_for(), "text-generation")
        assert text["methods"] == ["sft", "lora", "qlora", "full", "dpo"]
        assert caps_for_modality(manifest_for(), "text-to-video")["methods"] == ["lora"]


class TestSeparateFromProviderRouter:
    """ADR-0001 decision 1: the trainer is a DISTINCT leaf capability, never merged."""

    def test_the_trainer_does_not_import_the_provider_router(self) -> None:
        pkg = Path(__file__).resolve().parents[1] / "src" / "agora_trainer"
        for source in pkg.rglob("*.py"):
            tree = ast.parse(source.read_text(encoding="utf-8"), filename=str(source))
            for node in ast.walk(tree):
                names: list[str] = []
                if isinstance(node, ast.Import):
                    names = [alias.name for alias in node.names]
                elif isinstance(node, ast.ImportFrom):
                    names = [node.module or ""]
                assert not any(name.startswith("agora_provider_router") for name in names), (
                    f"{source} imports the provider-router (ADR-0001 decision 1)"
                )

    def test_the_manifest_advertises_finetune_not_generation(self) -> None:
        names = {c["name"] for c in manifest_for()["capabilities"]}
        assert names == {"finetune"}
        assert not any(n.startswith("generate.") for n in names)


class TestTheRegistryFixture:
    """The TypeScript registry (US-1) indexes a captured copy of this manifest.

    ``registry/src/fixtures/trainer.manifest.json`` is the manifest a **stock deployment serves**,
    byte-for-byte — built from ``app.get_ladder()``, the same ladder that answers `invoke` — so the
    registry's tests exercise the provider they will actually meet rather than a hand-written idea
    of it, envelope included. This asserts the capture is still current — the same cross-language
    pin as the KCB version. If it fails, regenerate the fixture rather than editing it.
    """

    FIXTURE = (
        Path(__file__).resolve().parents[2]
        / "registry"
        / "src"
        / "fixtures"
        / "trainer.manifest.json"
    )

    @pytest.mark.skipif(
        not FIXTURE.exists(),
        reason=f"standalone checkout: {FIXTURE} (the TS registry fixture) is absent",
    )
    def test_the_captured_fixture_still_matches_what_the_trainer_publishes(self) -> None:
        captured = json.loads(self.FIXTURE.read_text(encoding="utf-8"))
        assert captured == capability_manifest(config_for(), get_ladder()), (
            f"{self.FIXTURE} is stale; regenerate it with:\n"
            "  cd trainer && uv run python -c 'import json;"
            "from agora_trainer.app import get_ladder;"
            "from agora_trainer.config import TrainerConfig;"
            "from agora_trainer.manifest import capability_manifest;"
            "print(json.dumps(capability_manifest(TrainerConfig.from_env({}), get_ladder()),"
            " indent=2))'"
            f" > {self.FIXTURE}"
        )

    CARD_FIXTURE = FIXTURE.with_name("trainer.card.json")

    @pytest.mark.skipif(
        not CARD_FIXTURE.exists(),
        reason=f"standalone checkout: {CARD_FIXTURE} (the TS registry fixture) is absent",
    )
    def test_the_captured_card_still_matches_what_the_trainer_serves(self) -> None:
        """The whole document a crawl fetches, so the registry is tested against the real one."""
        captured = json.loads(self.CARD_FIXTURE.read_text(encoding="utf-8"))
        assert captured == agent_card(config_for(), get_ladder()), (
            f"{self.CARD_FIXTURE} is stale; save what `GET /.well-known/agent-card.json` answers "
            "on a trainer started with no configuration"
        )
