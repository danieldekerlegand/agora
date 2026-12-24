"""The KGP §7.1 license axis as KFT §4.3/§5.4 uses it — union, inheritance, and fail-closed."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from agora_trainer.admission import admit
from agora_trainer.app import BRIDGE_PATH, app, get_license_policy, get_resolver
from agora_trainer.licensing import (
    DEFAULT_POLICY,
    LicensePolicy,
    classify,
    union_class,
)
from agora_trainer.lineage import _used_refs, union_license
from agora_trainer.manifest import INVOKE_PATH
from agora_trainer.resolve import RecordFacts, ResolvedInputs, default_resolver, static_resolver
from conftest import exhaust_header, exhaust_job, valid_text_job


class TestClassification:
    def test_it_classifies_the_spdx_ids_the_policy_names(self) -> None:
        assert classify("CC0-1.0") == "public-domain"
        assert classify("apache-2.0") == "permissive"
        assert classify("CC-BY-4.0") == "attribution"
        assert classify("CC-BY-NC-4.0") == "non-commercial"
        assert classify("PERSONAL") == "proprietary"

    def test_an_unrecognized_id_fails_closed(self) -> None:
        """Getting it wrong the other way trains on data nobody checked — not recoverable."""
        assert classify("WEIRD-LICENSE-9.9") == "proprietary"

    def test_a_deployment_supplies_its_own_policy_rather_than_editing_the_table(self) -> None:
        policy = LicensePolicy(classifier=lambda lic: "permissive" if lic == "HOUSE-1.0" else None)
        assert policy.classify("HOUSE-1.0") == "permissive"
        assert policy.classify("CC-BY-4.0") == "attribution"  # falls through to the table


class TestTheUnion:
    def test_the_union_is_the_most_restrictive_present(self) -> None:
        assert union_class(["permissive", "attribution", "share-alike"]) == "share-alike"

    def test_a_non_commercial_base_makes_the_model_non_commercial(self) -> None:
        """FT-B: the base model's own license joins the union, whatever the corpus says."""
        resolved = ResolvedInputs(
            base=RecordFacts(ref="refkb:model:flux-dev", license="CC-BY-NC-4.0"),
            knowledge=(RecordFacts(ref="kgp:pack:sha256-1", license="CC0-1.0", samples=10),),
        )
        assert resolved.union_license() == "non-commercial"

    @pytest.mark.parametrize("undeclared", [None, "", "  "])
    def test_an_input_that_declares_no_license_is_most_restrictive(
        self, undeclared: str | None
    ) -> None:
        """The labelled inputs cannot answer for it, whichever input it is."""
        silent = RecordFacts(ref="kgp:pack:sha256-1", license=undeclared)
        open_ = RecordFacts(ref="refkb:model:qwen", license="Apache-2.0")
        for resolved in (
            ResolvedInputs(base=silent),
            ResolvedInputs(base=silent, knowledge=(open_,)),
            ResolvedInputs(base=open_, knowledge=(silent,)),
            ResolvedInputs(base=open_, media=(silent,)),
        ):
            assert resolved.union_license() == "proprietary"
            assert "NOASSERTION" in union_license(resolved)

    def test_a_class_nobody_defined_fails_closed(self) -> None:
        assert union_class(["permissive", "house-rules"]) == "proprietary"


class TestTheAdmissionPosture:
    def test_the_commons_default_records_the_class_and_gates_on_nothing(self) -> None:
        """KFT §4.3 makes license descriptive at the provider; the *consumer* gates on it."""
        assert DEFAULT_POLICY.allowlist is None
        admission = admit(exhaust_job())
        assert admission.plan is not None
        assert admission.plan.union_license == "proprietary"  # the PERSONAL exhaust

    def test_a_deployment_allowlist_refuses_the_corpus_with_a_graded_reason(self) -> None:
        policy = LicensePolicy(allowlist=("public-domain", "permissive", "attribution"))
        admission = admit(exhaust_job(), licenses=policy)
        assert admission.plan is None
        problem = admission.report.problems[0]
        assert problem.code == "license-refused"
        assert "proprietary" in problem.message
        assert "§5.4" in problem.message  # names what the output would have inherited

    def test_the_refusal_names_every_input_that_declared_no_license(self) -> None:
        policy = LicensePolicy(allowlist=("public-domain", "permissive"))
        resolver = static_resolver(
            ResolvedInputs(
                base=RecordFacts(ref="refkb:model:qwen"),
                knowledge=(RecordFacts(ref="kgp:pack:sha256-1"),),
                media=(RecordFacts(ref="mediastore:asset:blake3-1"),),
                records=(RecordFacts(ref="mediastore:asset:blake3-e9d7a1", license="MIT"),),
            )
        )
        admission = admit(exhaust_job(), licenses=policy, resolver=resolver)
        problems = admission.report.problems
        assert {problem.code for problem in problems} == {"license-refused"}
        # The record is MIT and allowed, so it is not among them.
        assert [problem.path for problem in problems] == [
            "/base_model",
            "/dataset/knowledge/0",
            "/dataset/media/0",
        ]
        for problem, ref in zip(
            problems,
            ("refkb:model:qwen", "kgp:pack:sha256-1", "mediastore:asset:blake3-1"),
            strict=True,
        ):
            assert f"{ref} declares no license" in problem.message

    def test_a_header_with_no_records_entry_is_pointed_at_where_it_is(self) -> None:
        job = valid_text_job()
        job["dataset"]["header"] = [exhaust_header(license="CC-BY-NC-4.0")]
        job["dataset"].pop("records", None)
        policy = LicensePolicy(allowlist=("permissive", "proprietary"))
        admission = admit(job, licenses=policy)
        assert [problem.path for problem in admission.report.problems] == ["/dataset/header/0"]

    def test_a_resumed_leg_is_judged_on_its_checkpoint_too(self) -> None:
        """§4.3: the earlier leg's corpus is in the weights, whatever this leg lists."""
        checkpoint = "mediastore:asset:blake3-ck"
        job = valid_text_job()
        job["resume"] = {"checkpoint": checkpoint, "of_job": "acme:activity:leg-1", "at_step": 5}
        resolved = default_resolver(job)
        assert resolved.checkpoint is not None
        assert resolved.cardinality == default_resolver(valid_text_job()).cardinality

        base = RecordFacts(ref="b", license="MIT")
        known = ResolvedInputs(base=base, checkpoint=resolved.checkpoint)
        assert union_license(known) == ("MIT", "NOASSERTION")
        policy = LicensePolicy(allowlist=("permissive",))
        admission = admit(job, licenses=policy, resolver=static_resolver(known))
        assert [problem.path for problem in admission.report.problems] == ["/resume/checkpoint"]

    def test_a_resumed_leg_carries_its_checkpoints_egress_and_names_it_as_used(self) -> None:
        """§4.2/§5.2: a local-only corpus does not leave by way of a checkpoint of it."""
        checkpoint = RecordFacts(ref="mediastore:asset:blake3-ck", egress="local-only")
        resolved = ResolvedInputs(base=RecordFacts(ref="b"), checkpoint=checkpoint)
        assert resolved.effective_egress == "local-only"
        job = valid_text_job()
        job["compute"] = {**job.get("compute", {}), "egress": "exportable"}
        admission = admit(job, resolver=static_resolver(resolved))
        assert [problem.code for problem in admission.report.problems] == ["egress-assertion"]
        assert _used_refs(resolved) == ("b", checkpoint.ref)

    @pytest.mark.parametrize("license_id", ["CC-BY-NC-4.0", "CC-BY-SA-4.0"])
    def test_an_allowed_proprietary_input_does_not_hide_a_refused_one(
        self, license_id: str
    ) -> None:
        policy = LicensePolicy(allowlist=("public-domain", "permissive", "proprietary"))
        dataset = {
            "records": ["mediastore:asset:blake3-e9d7a1"],
            "header": [exhaust_header(license=license_id)],
        }
        # The stock resolver, so the base is unlicensed and counts as proprietary, which is allowed.
        admission = admit(exhaust_job(dataset=dataset), licenses=policy)
        (problem,) = admission.report.problems
        assert problem.code == "license-refused"
        assert f"is licensed {license_id}" in problem.message

    def test_a_deployment_classifier_cannot_license_what_nobody_declared(self) -> None:
        policy = LicensePolicy(classifier=lambda _: "permissive")
        assert ResolvedInputs(base=RecordFacts(ref="b")).union_license(policy) == "proprietary"

    @pytest.mark.parametrize("token", ["NOASSERTION", " noassertion "])
    def test_a_header_that_declines_to_say_is_a_header_with_no_license(self, token: str) -> None:
        dataset = {
            "records": ["mediastore:asset:blake3-e9d7a1"],
            "header": [exhaust_header(license=token)],
        }
        admission = admit(exhaust_job(dataset=dataset))
        assert [problem.code for problem in admission.report.problems] == ["license-missing"]

    @pytest.mark.parametrize("path", [INVOKE_PATH, BRIDGE_PATH])
    def test_both_intakes_admit_under_the_deployment_policy(self, path: str) -> None:
        policy = LicensePolicy(allowlist=("public-domain", "permissive", "attribution"))
        job = valid_text_job()
        app.dependency_overrides[get_license_policy] = lambda: policy
        try:
            response = TestClient(app).post(path, json=job)
        finally:
            app.dependency_overrides.pop(get_license_policy)
        assert response.status_code == 422
        assert job["base_model"] in response.text
        assert "license-refused" in response.text

    @pytest.mark.parametrize("path", [INVOKE_PATH, BRIDGE_PATH])
    def test_both_intakes_ask_the_deployment_resolver(self, path: str) -> None:
        policy = LicensePolicy(allowlist=("permissive",))
        known = ResolvedInputs(base=RecordFacts(ref="refkb:model:known-nc", license="CC-BY-NC-4.0"))
        app.dependency_overrides[get_license_policy] = lambda: policy
        app.dependency_overrides[get_resolver] = lambda: static_resolver(known)
        try:
            response = TestClient(app).post(path, json=valid_text_job())
        finally:
            app.dependency_overrides.pop(get_license_policy)
            app.dependency_overrides.pop(get_resolver)
        assert response.status_code == 422
        assert "refkb:model:known-nc is licensed CC-BY-NC-4.0" in response.text

    def test_an_admitted_corpus_under_the_same_allowlist_passes(self) -> None:
        policy = LicensePolicy(allowlist=("public-domain", "permissive", "attribution"))
        job = exhaust_job(
            dataset={
                "records": ["mediastore:asset:blake3-e9d7a1"],
                "header": [exhaust_header(license="CC-BY-4.0", egress="exportable")],
            }
        )
        resolver = static_resolver(
            ResolvedInputs(
                base=RecordFacts(ref="refkb:model:qwen", license="Apache-2.0"),
                records=(RecordFacts(ref="mediastore:asset:blake3-e9d7a1", license="CC-BY-4.0"),),
            )
        )
        admission = admit(job, licenses=policy, resolver=resolver)
        assert admission.plan is not None
        assert admission.plan.union_license == "attribution"
