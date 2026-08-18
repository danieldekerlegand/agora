"""The engine-adapter interface + selection (KFT §9), and the LLaMA-Factory rung."""

from __future__ import annotations

import pytest

from agora_trainer.diffusers import DiffusersAdapter
from agora_trainer.engine import (
    EngineAdapter,
    EngineNotConfigured,
    EngineRefusal,
    UnsupportedJob,
    engine_for,
    select_adapter,
)
from agora_trainer.llama_factory import LlamaFactoryAdapter, recorded_text_run
from agora_trainer.runner import LADDER as SERVED_LADDER

LADDER = (LlamaFactoryAdapter(), DiffusersAdapter())


class TestSelection:
    def test_text_generation_selects_llama_factory(self) -> None:
        adapter = select_adapter("text-generation", "qlora", LADDER)
        assert isinstance(adapter, LlamaFactoryAdapter)
        assert adapter.name == "llama-factory"

    @pytest.mark.parametrize("modality", ["image-text-to-text", "video-text-to-text"])
    def test_the_vlm_modalities_select_llama_factory(self, modality: str) -> None:
        assert isinstance(select_adapter(modality, "lora", LADDER), LlamaFactoryAdapter)

    @pytest.mark.parametrize("modality", ["text-to-image", "text-to-video"])
    def test_the_media_modalities_select_diffusers(self, modality: str) -> None:
        assert isinstance(select_adapter(modality, "lora", LADDER), DiffusersAdapter)

    def test_an_unserved_modality_raises_unsupported(self) -> None:
        """No rung serves this token — a distinct, honest failure from an incompatible pair (§9)."""
        with pytest.raises(UnsupportedJob):
            select_adapter("text-to-speech", "lora", LADDER)


class TestLlamaFactorySurface:
    def test_it_satisfies_the_engine_adapter_protocol(self) -> None:
        assert isinstance(LlamaFactoryAdapter(), EngineAdapter)

    @pytest.mark.parametrize(
        ("modality", "method"),
        [
            ("text-generation", "sft"),
            ("text-generation", "lora"),
            ("text-generation", "qlora"),
            ("image-text-to-text", "lora"),
            ("image-text-to-text", "qlora"),
            ("video-text-to-text", "lora"),
        ],
    )
    def test_it_serves_text_generation_and_vlm(self, modality: str, method: str) -> None:
        assert LlamaFactoryAdapter().supports(modality, method)

    @pytest.mark.parametrize(
        ("modality", "method"),
        [("text-generation", "dpo"), ("text-generation", "full"), ("text-to-image", "lora")],
    )
    def test_it_declines_what_it_does_not_run(self, modality: str, method: str) -> None:
        assert not LlamaFactoryAdapter().supports(modality, method)


class TestDiffusersSurface:
    def test_it_satisfies_the_engine_adapter_protocol(self) -> None:
        assert isinstance(DiffusersAdapter(), EngineAdapter)

    @pytest.mark.parametrize(
        ("modality", "method"),
        [("text-to-image", "lora"), ("text-to-image", "full"), ("text-to-video", "lora")],
    )
    def test_it_serves_the_media_modalities(self, modality: str, method: str) -> None:
        assert DiffusersAdapter().supports(modality, method)

    @pytest.mark.parametrize(
        ("modality", "method"),
        [("text-to-video", "full"), ("text-generation", "lora"), ("image-text-to-text", "lora")],
    )
    def test_it_declines_what_it_does_not_run(self, modality: str, method: str) -> None:
        assert not DiffusersAdapter().supports(modality, method)

    def test_the_recorded_run_is_monotonic_with_decreasing_loss(self) -> None:
        adapter = LlamaFactoryAdapter(run_source=recorded_text_run())
        records = list(adapter.launch({"job": "j"}, adapter.prepare_data({})))
        steps = [r.step for r in records]
        assert steps == sorted(steps) and len(set(steps)) == len(steps)
        losses = [r.metrics["train_loss"] for r in records]
        assert losses == sorted(losses, reverse=True)


class TestNoEngineConfigured:
    """agora ADR-0001: a rung with nothing behind it refuses; it never replays a recording."""

    def test_the_default_ladder_ships_unconfigured(self) -> None:
        """The ladder the app serves on: every rung present, none of them wired (ADR-0001)."""
        assert SERVED_LADDER and not any(adapter.configured for adapter in SERVED_LADDER)

    @pytest.mark.parametrize(
        ("adapter", "modality", "method"),
        [
            (LlamaFactoryAdapter(), "text-generation", "qlora"),
            (DiffusersAdapter(), "text-to-image", "lora"),
        ],
    )
    def test_launch_refuses_when_no_run_source_is_wired(
        self, adapter: EngineAdapter, modality: str, method: str
    ) -> None:
        job = {"job": "j", "modality": modality, "method": method}
        with pytest.raises(EngineNotConfigured):
            list(adapter.launch(job, adapter.prepare_data(job)))

    def test_it_is_a_distinct_refusal_from_an_unserved_pair(self) -> None:
        """Both are §8.1 `out-of-envelope`, but a caller can tell 'no rung' from 'no engine'."""
        assert issubclass(EngineNotConfigured, EngineRefusal)
        assert issubclass(UnsupportedJob, EngineRefusal)
        no_rung = UnsupportedJob("nothing serves this pair").describe()
        no_engine = EngineNotConfigured("llama-factory", "text-generation", "qlora").describe()
        assert no_rung["code"] == no_engine["code"] == "out-of-envelope"
        assert no_rung["problems"][0]["code"] == "no-engine"
        assert no_engine["problems"][0]["code"] == "engine-not-configured"

    def test_engine_for_answers_only_for_a_configured_rung(self) -> None:
        wired = (LlamaFactoryAdapter(run_source=recorded_text_run()),)
        assert engine_for("text-generation", ["qlora"], LADDER) is None
        assert engine_for("text-generation", ["qlora"], wired) == "llama-factory"
        assert engine_for("text-to-image", ["lora"], wired) is None
