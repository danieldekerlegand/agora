"""The `invoke` HTTP surface — admission verdicts + the §6 telemetry stream (KCB §4)."""

from __future__ import annotations

import json
from typing import Any

import httpx
from fastapi.testclient import TestClient

from agora_trainer.app import app
from agora_trainer.manifest import MANIFEST_PATH, STATE_UNAVAILABLE
from conftest import valid_text_job

client = TestClient(app)


def _stream(response: httpx.Response) -> list[dict[str, Any]]:
    """Parse a newline-delimited telemetry response into its events."""
    return [json.loads(line) for line in response.text.splitlines() if line]


class TestAdmitted:
    def test_a_valid_job_streams_telemetry_to_a_terminal_event(self) -> None:
        response = client.post("/invoke", json=valid_text_job())
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/x-ndjson")
        assert response.headers["x-agora-job"] == "orchestrator:activity:ft-run/9f2a"
        events = _stream(response)
        steps = [e["step"] for e in events]
        assert steps == sorted(steps)  # monotonic
        assert events[-1]["terminal"] is True
        assert events[-1]["model"].startswith("agora:model:ft-")
        assert events[-1]["weights"]

    def test_a_multimodal_job_streams_now_that_its_engine_is_wired(self) -> None:
        """image-text-to-text (VLM) is wired in US-4 — it streams 200, no longer a 501."""
        job = valid_text_job(
            modality="image-text-to-text",
            method="qlora",
            dataset={"knowledge": ["kgp:pack:sha256-7b1e"], "media": ["analyzer:asset:blake3-aa"]},
        )
        response = client.post("/invoke", json=job)
        assert response.status_code == 200
        events = _stream(response)
        assert events[-1]["terminal"] is True
        assert events[-1]["model"].startswith("agora:model:ft-")

    def test_every_event_carries_its_idempotency_key(self) -> None:
        events = _stream(client.post("/invoke", json=valid_text_job()))
        assert all(e["id"].startswith("ft-event:sha256-") for e in events)
        assert len({e["id"] for e in events}) == len(events)  # unique per step


class TestRejected:
    def test_an_invalid_job_is_422_with_the_structured_report(self) -> None:
        job = valid_text_job()
        del job["base_model"]
        response = client.post("/invoke", json=job)
        assert response.status_code == 422
        body = response.json()
        assert body["ok"] is False
        assert body["status"] == "invalid"
        assert body["exit_code"] == 1
        assert body["problems"]

    def test_an_incompatible_pair_is_422(self) -> None:
        job = valid_text_job(
            modality="text-to-image", method="dpo", dataset={"media": ["analyzer:asset:blake3-aa"]}
        )
        response = client.post("/invoke", json=job)
        assert response.status_code == 422
        assert any(p["code"] == "modality-method" for p in response.json()["problems"])

    def test_unreadable_body_is_a_400_usage_error(self) -> None:
        response = client.post("/invoke", content=b"{ not json")
        assert response.status_code == 400
        assert response.json()["status"] == "usage"

    def test_a_non_object_payload_is_a_400_usage_error(self) -> None:
        response = client.post("/invoke", json=["not", "a", "job"])
        assert response.status_code == 400
        assert response.json()["status"] == "usage"

    def test_a_local_only_cloud_placement_is_422(self) -> None:
        job = valid_text_job(compute={"class": "single-gpu-a100-80gb", "egress": "local-only"})
        response = client.post("/invoke", json=job)
        assert response.status_code == 422
        assert any(p["code"] == "egress-cross-boundary" for p in response.json()["problems"])

    def test_an_over_ceiling_grant_header_is_422(self) -> None:
        # The X-Agora-Budget-Units header carries the §7 ceiling; a run over it is rejected (FT-E).
        response = client.post(
            "/invoke", json=valid_text_job(), headers={"X-Agora-Budget-Units": "1"}
        )
        assert response.status_code == 422
        assert any(p["code"] == "budget" for p in response.json()["problems"])


class TestNoEngineConfigured:
    """agora ADR-0001: with no §9 engine wired, `invoke` refuses — it never replays a recording.

    This is the assertion the defect needed. A recorded run reads exactly like a completed
    training run — terminal event, minted model id, weight assets — so a caller cannot tell it
    apart from success. An honest refusal is the only outcome it can act on.
    """

    def test_it_refuses_rather_than_returning_a_recorded_run(self, unwired_engines: None) -> None:
        response = client.post("/invoke", json=valid_text_job())
        assert response.status_code == 501
        body = response.json()
        assert body["ok"] is False
        # Not a telemetry stream, and nothing in it can be mistaken for a completed run.
        assert not response.headers["content-type"].startswith("application/x-ndjson")
        assert not any(
            key in json.dumps(body) for key in ("terminal", "train_loss", "agora:model:ft-")
        )

    def test_the_refusal_is_graded_in_the_kft_vocabulary(self, unwired_engines: None) -> None:
        """KFT §8.1: a `code` from the graded vocabulary, and a truthful (empty) route hint."""
        body = client.post("/invoke", json=valid_text_job()).json()
        assert body["code"] == "out-of-envelope"  # coherent job, not this provider — re-routable
        assert body["route_to"] == []  # §8.1: an empty route is truthful; a wrong one is worse
        assert [p["code"] for p in body["problems"]] == ["engine-not-configured"]
        assert "agora ADR-0001" in body["problems"][0]["message"]

    def test_every_modality_refuses_the_same_way(self, unwired_engines: None) -> None:
        jobs = {
            "text-generation": valid_text_job(),
            "text-to-image": valid_text_job(
                modality="text-to-image",
                method="lora",
                dataset={"media": ["analyzer:asset:blake3-aa"]},
            ),
            "image-text-to-text": valid_text_job(
                modality="image-text-to-text",
                method="qlora",
                dataset={"knowledge": ["kgp:pack:sha256-7b1e"], "media": ["analyzer:asset:aa"]},
            ),
        }
        for modality, job in jobs.items():
            response = client.post("/invoke", json=job)
            assert response.status_code == 501, modality
            assert response.json()["problems"][0]["code"] == "engine-not-configured", modality

    def test_the_manifest_said_so_before_the_caller_dispatched(self, unwired_engines: None) -> None:
        """The manifest ↔ admission cross-gate: what refuses is not advertised as available.

        Per method, and per method it is the *same string*: the envelope row for the job below
        carries `engine-not-configured`, and that is what `invoke` answers with.
        """
        manifest = client.get(MANIFEST_PATH).json()
        for entry in manifest["capabilities"]:
            assert entry["state"] == STATE_UNAVAILABLE, entry["modality"]
            assert not any(row["runs"] for row in entry["envelope"]), entry["modality"]
        job = valid_text_job()
        text = next(c for c in manifest["capabilities"] if c["modality"] == job["modality"])
        advertised = next(r for r in text["envelope"] if r["method"] == job["method"])["reason"]
        response = client.post("/invoke", json=job)
        assert response.status_code == 501
        assert advertised == response.json()["problems"][0]["code"] == "engine-not-configured"

    def test_a_wired_engine_is_advertised_as_available_and_runs(self) -> None:
        """The other half of the cross-gate — `wired_engines` is autouse, so this one streams.

        The recorded ladder runs three of `text-generation`'s five methods, so the modality is
        `partial` and the envelope names the three; the job below is one of them, and it streams.
        """
        manifest = client.get(MANIFEST_PATH).json()
        text = next(c for c in manifest["capabilities"] if c["modality"] == "text-generation")
        assert text["state"] == "partial"
        assert text["engine"] == "llama-factory"
        qlora = next(row for row in text["envelope"] if row["method"] == "qlora")
        # `resumes` rides along on every row that runs (KFT §3.4): a pair this deployment takes
        # can still decline a continuation leg, and no rung agora ships resumes one.
        assert qlora == {
            "method": "qlora",
            "runs": True,
            "engine": "llama-factory",
            "resumes": False,
        }
        assert client.post("/invoke", json=valid_text_job()).status_code == 200
