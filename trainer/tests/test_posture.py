"""Autonomy posture across an ownership boundary — KCB §4.3, both halves of it.

The section this exercises is koine's answer to a measured absence: the fabric expressed **spend**
across an ownership boundary fully and **irreversibility** nowhere, so a caller's posture at a
cross-owner edge had nothing on the wire to read. §4.3a mints the missing operand (a capability's
effect class), §4.3b makes a posture a *set* of admitted classes rather than a console's rung,
§4.3c combines two of them by intersection, and §4.3d makes an unadmitted class a refusal.

agora plays **both** roles here and both are tested:

* as a **provider**, ``/invoke`` reads the operand a caller sent and answers for its own declared
  class (§4.3f/§4.3h);
* as a **caller**, the dataset bridge refuses a peer whose declared class its effective posture
  does not admit — *before* dialling it — and presents that same effective posture on the leg it
  does dial (§4.3c/§4.3e).

The cross-org case is the one ADR-0013 was decided against, so it is walked end to end below with
two organizations that are not agora: a caller under one owner, a provider under another, and a
gate that needs neither of them to trust the other.
"""

from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agora_trainer.app import BRIDGE_PATH, app, get_config
from agora_trainer.bridge import ProviderOffer, Selection, offer_from, submit
from agora_trainer.config import POSTURE_ENV
from agora_trainer.grant import UNGATED
from agora_trainer.manifest import (
    CAPABILITY_NAME,
    FINETUNE_EFFECT,
    INVOKE_PATH,
    capability_manifest,
)
from agora_trainer.posture import (
    POSTURE_HEADER,
    EffectClass,
    Posture,
    intersect,
    parse_posture,
)
from conftest import config_for, exhaust_job, valid_text_job

client = TestClient(app)

#: The two organizations ADR-0013 names as the edges that actually cross an ownership boundary
#: today. Sample identities, in namespaces nothing in agora knows — the point of the case is that
#: neither party can read the other's org chart, only its declarations.
CALLER_ORG = "owner-a:agent:world-author"
PROVIDER_ORG = "owner-b:agent:analysis-trainer"

#: A caller that will let a reversible, domain-local effect proceed unattended and nothing else.
#: Stated as classes, never as a rung: §4.3b is explicit that koine adopts no rung names, so a
#: product's `plan-first` or `autonomous` is a projection onto sets like this one and never a
#: value on the wire.
CAUTIOUS = "none/internal, local/internal"

#: A caller that will also let an irreversible, externally-visible effect proceed — the class a
#: `finetune` actually is (:data:`~agora_trainer.manifest.FINETUNE_EFFECT`).
PERMISSIVE = "none/internal, local/internal, irreversible/external"


def _stream(text: str) -> list[dict[str, Any]]:
    return [json.loads(line) for line in text.splitlines() if line]


@pytest.fixture
def standing(request: pytest.FixtureRequest) -> Any:
    """Serve the app under a declared standing posture (:data:`POSTURE_ENV`)."""
    app.dependency_overrides[get_config] = lambda: config_for(**{POSTURE_ENV: request.param})
    yield
    app.dependency_overrides.pop(get_config, None)


class TestTheVocabulary:
    """§4.3a/§4.3b — what a class is, what a posture is, and what neither of them is."""

    def test_an_undeclared_class_is_not_admitted_by_any_posture(self) -> None:
        """§4.3a: an absent `effect` reads `unknown`, **never** as harmless.

        This is the direction that separates a koine clause from an advisory hint. A hint
        defaults to benign and puts the cost of silence on the reader; here silence costs the
        **declarant**, which is why a provider that declines to classify loses the traffic.
        """
        everything = parse_posture(PERMISSIVE)
        assert everything is not None
        assert everything.admits_class(None) is False

    def test_a_posture_is_a_set_with_no_total_order_over_it(self) -> None:
        """§4.3b/AP-4: the two axes are independent, so neither of these is *"higher"*.

        Each is stricter than the other on a different axis. Ranking classes on a single ladder
        would silently discard one of two perfectly ordinary rules, which is the defect AP-4
        recorded — so nothing anywhere in this build compares two classes.
        """
        by_reversibility = parse_posture("none/internal, none/external")
        by_visibility = parse_posture("none/internal, irreversible/internal")
        assert by_reversibility is not None and by_visibility is not None
        assert not by_reversibility.admits.issubset(by_visibility.admits)
        assert not by_visibility.admits.issubset(by_reversibility.admits)
        # And the intersection is neither of them — it is what BOTH allow, which is the answer
        # §4.3c gives to "which one wins" without arbitrating between them.
        both = intersect(by_reversibility, by_visibility)
        assert both is not None
        assert both.tokens() == ["none/internal"]

    def test_declaring_nothing_restricts_nothing_and_is_not_an_empty_set(self) -> None:
        """An absent operand and an empty ``admits`` are different claims (§4.3b/§4.3c)."""
        assert parse_posture(None) is None  # declared nothing → removes nothing
        empty = parse_posture("")
        assert empty is not None and empty.admits == frozenset()  # declared: admits nothing
        assert empty.admits_class(FINETUNE_EFFECT) is False
        assert intersect(None, None) is None
        assert intersect(None, empty) == empty  # the identity element, both ways round
        assert intersect(empty, None) == empty

    def test_an_unreadable_token_narrows_rather_than_widens(self) -> None:
        """A garbled operand fails closed by construction, not by a special case (§4.3c).

        Dropping something a reader could not parse can only ever shrink the admitted set, and a
        smaller set can only ever cause the reader to do **less** — which is the one direction
        §4.3c permits a peer's declaration to move a gate in.
        """
        garbled = parse_posture("irreversible/external, reversible/sideways, nonsense")
        assert garbled is not None
        assert garbled.tokens() == ["irreversible/external"]

    def test_the_finetune_capability_declares_its_class_on_its_own_card(self) -> None:
        """§4.3a: the declaration rides the participant that *implements* the capability."""
        manifest = capability_manifest(config_for())
        declared = {
            json.dumps(capability["effect"], sort_keys=True)
            for capability in manifest["capabilities"]
        }
        assert declared == {json.dumps(FINETUNE_EFFECT.describe(), sort_keys=True)}
        assert FINETUNE_EFFECT.token() == "irreversible/external"

    def test_a_card_publishes_a_standing_posture_only_when_one_is_declared(self) -> None:
        """§4.3b: a posture MAY ride a card; a card without one has declared nothing."""
        assert "posture" not in capability_manifest(config_for())
        declared = capability_manifest(config_for(**{POSTURE_ENV: CAUTIOUS}))
        assert declared["posture"] == {
            "admits": [
                {"reversibility": "local", "visibility": "internal"},
                {"reversibility": "none", "visibility": "internal"},
            ]
        }


class TestTheProviderAnswersForItsOwnClass:
    """§4.3f/§4.3h — `invoke` reads the operand and answers, at the call, before any effect."""

    def test_a_dispatch_with_no_operand_is_served_exactly_as_at_0_4_7(self) -> None:
        """§4.3b's compatibility promise, checked rather than assumed.

        The shipped default declares no standing posture either, so with no operand on the wire
        the intersection is undeclared, the gate decides nothing, and this is the same 200 the
        same job got before §4.3 existed.
        """
        response = client.post(INVOKE_PATH, json=valid_text_job())
        assert response.status_code == 200
        assert _stream(response.text)[-1]["terminal"] is True

    def test_a_caller_whose_posture_admits_the_class_is_served(self) -> None:
        response = client.post(
            INVOKE_PATH, json=valid_text_job(), headers={POSTURE_HEADER: PERMISSIVE}
        )
        assert response.status_code == 200
        assert _stream(response.text)[-1]["terminal"] is True

    def test_a_caller_whose_posture_does_not_admit_the_class_is_refused(self) -> None:
        """§4.3d: a REFUSAL — never a silent proceed, never a lesser effect run in its place."""
        response = client.post(
            INVOKE_PATH, json=valid_text_job(), headers={POSTURE_HEADER: CAUTIOUS}
        )
        assert response.status_code == 403
        body = response.json()
        assert body["ok"] is False
        # §4.3h over KFT §8.1: a posture refusal reuses the graded vocabulary rather than
        # minting a code of its own.
        assert body["code"] == "refused-policy"
        # ... and it names the gate and the class that was not admitted, which is what makes it
        # actionable rather than an opaque 403.
        assert body["posture"]["not_admitted"] == FINETUNE_EFFECT.describe()
        message = body["problems"][0]["message"]
        assert "KCB §4.3" in message
        assert "irreversible/external" in message

    def test_the_refusal_names_what_this_provider_can_offer(self) -> None:
        """The effective set is reported, so a caller can widen deliberately or go elsewhere."""
        response = client.post(
            INVOKE_PATH, json=valid_text_job(), headers={POSTURE_HEADER: CAUTIOUS}
        )
        assert [
            entry["reversibility"] for entry in response.json()["posture"]["effective"]["admits"]
        ] == [
            "local",
            "none",
        ]

    def test_the_refusal_offers_no_route(self) -> None:
        """§4.3h over KFT §8.1: *a route MUST NOT breach the gate it just enforced*.

        A ``route_to[]`` naming a provider whose posture is **wider** than the one that just
        refused converts a correct refusal into the breach it prevented. This build indexes no
        peer's posture, so it can name no provider it has checked — and an empty route is a
        truthful answer where a wrong one is worse than none.
        """
        response = client.post(
            INVOKE_PATH, json=valid_text_job(), headers={POSTURE_HEADER: CAUTIOUS}
        )
        assert response.json()["route_to"] == []

    def test_the_refusal_happens_before_the_job_is_even_read(self) -> None:
        """§4.3f: *for `invoke`, at the call, before any effect*.

        The body here is not a job at all. It would be a 400 at the admission gate — that it is a
        403 instead is the observable form of the gate running first, on a class that is a
        property of the **capability** rather than of anything the caller asked for.
        """
        response = client.post(
            INVOKE_PATH, content=b"not json at all", headers={POSTURE_HEADER: CAUTIOUS}
        )
        assert response.status_code == 403

    @pytest.mark.parametrize("standing", ["none/internal"], indirect=True)
    def test_no_posture_a_peer_presents_can_widen_this_provider_s_gate(
        self, standing: None
    ) -> None:
        """§4.3c: *a caller cannot raise a callee's autonomy by asserting a posture*.

        The caller here admits the exact class the capability declares — the widest thing it
        could say — and the deployment's own standing posture does not. The intersection cannot
        contain what only one side allowed, so the class stays out of it and the job is refused.
        This is the property that makes the operand safe to accept from an unknown peer at all: a
        declaration a peer presents can only cause the reader to do **less**.
        """
        response = client.post(
            INVOKE_PATH, json=valid_text_job(), headers={POSTURE_HEADER: PERMISSIVE}
        )
        assert response.status_code == 403
        # The intersection is the callee's set, not the caller's — the restriction won.
        assert response.json()["posture"]["effective"] == {
            "admits": [{"reversibility": "none", "visibility": "internal"}]
        }

    @pytest.mark.parametrize("standing", ["irreversible/external"], indirect=True)
    def test_a_callee_that_declares_its_own_posture_still_serves_what_it_admits(
        self, standing: None
    ) -> None:
        """The headless case §4.3g requires: a fixed posture, no person anywhere in it."""
        response = client.post(
            INVOKE_PATH, json=valid_text_job(), headers={POSTURE_HEADER: PERMISSIVE}
        )
        assert response.status_code == 200


class TestTheCallerRefusesBeforeItDials:
    """§4.3c/§4.3e — the bridge's half, where a posture is worth something without any trust."""

    @staticmethod
    def _selection(effect: EffectClass | None) -> Selection:
        return Selection(
            outcome="selected",
            reason="sole",
            provider=ProviderOffer(
                identity=PROVIDER_ORG,
                address="https://owner-b.example/finetune/invoke",
                in_tier=True,
                cost_tier="local",
                effect=effect,
            ),
        )

    def _submit(self, selection: Selection, **kwargs: Any) -> Any:
        dialled: list[Any] = []

        def _dispatch(
            provider: ProviderOffer,
            job: dict[str, Any],
            grant: Any,
            posture: Posture | None,
        ) -> dict[str, Any]:
            dialled.append((provider.identity, posture))
            return {"provider": provider.identity, "status": 202}

        result = submit(
            exhaust_job(),
            grant=UNGATED,
            directory=lambda _spec: selection,
            dispatch=_dispatch,
            **kwargs,
        )
        return result, dialled

    def test_a_cross_org_dispatch_the_caller_s_posture_forbids_is_never_sent(self) -> None:
        """The case ADR-0013 was decided against, walked end to end.

        A caller under one owner is about to dispatch to a provider under another. The provider
        truthfully declares that fulfilling the invocation is irreversible and externally
        visible. The caller's posture does not admit that class — so the job stops **here**, at
        the party that needs no peer to honour anything. That is the whole difference between a
        posture and a mode flag: no request is made, so there is nothing for the other
        organization to interpret, ignore, or get wrong.
        """
        result, dialled = self._submit(
            self._selection(EffectClass("irreversible", "external")),
            posture=parse_posture(CAUTIOUS),
        )
        assert dialled == []  # nothing crossed the boundary
        assert result.ok is False
        body = result.describe()
        assert body["code"] == "refused-policy"
        assert body["route_to"] == []
        assert body["provider"]["identity"] == PROVIDER_ORG
        assert "never dialed" in body["problems"][0]["message"]

    def test_a_provider_that_declares_no_class_loses_the_traffic(self) -> None:
        """§4.3a/§4.3i: silence costs the **declarant**, not the caller.

        An advisory hint defaults to benign; here an absent declaration reads `unknown`, unknown
        is not admitted, and the provider that declined to classify is simply not dialled.
        """
        result, dialled = self._submit(self._selection(None), posture=parse_posture(PERMISSIVE))
        assert dialled == []
        assert result.describe()["code"] == "refused-policy"
        assert "unknown" in result.describe()["problems"][0]["message"]

    def test_an_admitted_class_is_dialled_and_the_leg_carries_the_intersection(self) -> None:
        """§4.3e: *a re-dispatch MUST NOT present a posture wider than the effective posture it
        was invoked under. It MAY narrow further.*

        The producer invoked this bridge under a permissive posture; the bridge's own is
        narrower. What reaches the provider is the **intersection** — not the producer's set,
        which would be wider than the bridge will dispatch, and not the bridge's, which would
        discard what the producer said. A posture computed pairwise and re-widened at each hop is
        exactly the evaporation AP-5 recorded.
        """
        admits_finetune = "local/internal, irreversible/external"
        result, dialled = self._submit(
            self._selection(FINETUNE_EFFECT),
            posture=parse_posture(admits_finetune),
            invoked_under=parse_posture(PERMISSIVE),
        )
        assert result.ok is True
        [(identity, presented)] = dialled
        assert identity == PROVIDER_ORG
        assert presented is not None
        assert presented.tokens() == ["irreversible/external", "local/internal"]
        # Narrower than what the bridge was invoked under, and never wider.
        invoked_under = parse_posture(PERMISSIVE)
        assert invoked_under is not None
        assert presented.admits < invoked_under.admits

    def test_a_bridge_that_declares_nothing_dispatches_exactly_as_before(self) -> None:
        """The shipped default: no operand anywhere, so no posture rides the leg (§4.3b)."""
        result, dialled = self._submit(self._selection(FINETUNE_EFFECT))
        assert result.ok is True
        assert dialled == [(PROVIDER_ORG, None)]


class TestTheOperandOnTheWire:
    """The declaration a peer publishes is what a caller actually reads — end to end."""

    def test_a_declared_class_survives_the_registry_projection(self) -> None:
        """A registry `Match` carries §4.3a through to the caller that must gate on it.

        AP-1's finding was that two capabilities identical on every indexed field differ by
        permanence and nothing exposed it. If the class stopped at the card, the finding would
        still stand.
        """
        offer = offer_from(
            {
                "identity": PROVIDER_ORG,
                "capabilities": [
                    {
                        "name": CAPABILITY_NAME,
                        "endpoint": "https://owner-b.example/finetune/invoke",
                        "tier": "local",
                        "effect": FINETUNE_EFFECT.describe(),
                    }
                ],
            }
        )
        assert offer.effect == FINETUNE_EFFECT

    def test_an_unreadable_declaration_is_unknown_rather_than_accepted(self) -> None:
        """It crossed a wire, so it is read defensively — and defensively means fail closed."""
        offer = offer_from(
            {
                "identity": PROVIDER_ORG,
                "capabilities": [
                    {"name": CAPABILITY_NAME, "effect": {"reversibility": "maybe"}},
                ],
            }
        )
        assert offer.effect is None

    def test_the_datasets_route_refuses_a_cross_org_provider_over_http(self) -> None:
        """The same refusal through the HTTP surface a producer actually posts to."""
        app.dependency_overrides[get_config] = lambda: config_for(**{POSTURE_ENV: CAUTIOUS})
        try:
            response = client.post(
                BRIDGE_PATH,
                json=exhaust_job(),
                headers={POSTURE_HEADER: CAUTIOUS},
            )
        finally:
            app.dependency_overrides.pop(get_config, None)
        assert response.status_code == 403
        body = response.json()
        assert body["code"] == "refused-policy"
        assert body["route_to"] == []
