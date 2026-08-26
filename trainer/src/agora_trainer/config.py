"""The trainer's configuration — one typed schema, read from the environment.

Deliberately small: the trainer needs to know *where it lives* (the public base URL that its
KCB manifest advertises so peers dial it directly, ADR-0001 decision 3) and *who it is* (its
KINP identity). The engine ladder and compute-backend settings arrive with the adapters
(US-2 / US-3); this stays a thin, secret-free record so a config can be logged safely.
"""

from __future__ import annotations

import os
from collections.abc import Mapping

from pydantic import BaseModel, ConfigDict

from . import TRAINER_IDENTITY
from .posture import Posture, parse_posture

#: The trainer's own public address, for the endpoints its manifest publishes. A separate
#: service from the provider-router, so a separate default port.
BASE_URL_ENV = "AGORA_TRAINER_PUBLIC_BASE_URL"
DEFAULT_BASE_URL = "http://127.0.0.1:8001"

#: Where the KCB discovery registry lives, so the dataset bridge can ask it which `finetune`
#: provider gets a job (KFT §8/FT-K, :func:`agora_trainer.bridge.registry_directory`). Unset —
#: the default — means no registry is indexed and this trainer is the only candidate.
REGISTRY_URL_ENV = "AGORA_TRAINER_REGISTRY_URL"

#: This deployment's **standing autonomy posture** (KCB §4.3b) — the set of effect classes it
#: will let proceed without a person, in the ``reversibility/visibility`` spelling
#: :func:`agora_trainer.posture.parse_posture` reads (e.g. ``irreversible/internal``).
#:
#: Unset — the default — declares **nothing**, and declaring nothing restricts nothing (§4.3c:
#: a posture only ever removes autonomy). That is what keeps §4.3b's compatibility promise
#: exact: with this unset and a caller sending no operand, no posture gate exists and a dispatch
#: is served precisely as it was at KCB 0.4.7.
#:
#: It binds **both** roles this service plays. As a provider it bounds what `invoke` will
#: execute; as the caller behind the dataset bridge it bounds what will be dispatched to a peer,
#: and no posture a peer publishes can widen it.
POSTURE_ENV = "AGORA_TRAINER_POSTURE"


class TrainerConfig(BaseModel):
    """Everything the trainer's HTTP surface and manifest need, parsed once from the env."""

    model_config = ConfigDict(frozen=True)

    #: The public base URL peers reach this trainer at (no trailing slash).
    base_url: str = DEFAULT_BASE_URL
    #: The trainer's KINP identity — published in the manifest and reported by ``/health``.
    identity: str = TRAINER_IDENTITY
    #: The KCB discovery registry the dataset bridge asks for provider selection (KFT §8). Empty
    #: means none is configured — the bridge then has this trainer as its only candidate.
    registry_url: str = ""
    #: The raw :data:`POSTURE_ENV` operand, kept as the string it arrived as so the config stays
    #: a flat, loggable record; :attr:`standing_posture` is the parsed form. Empty means this
    #: deployment declares no posture, which restricts nothing (KCB §4.3c).
    posture: str = ""

    @property
    def standing_posture(self) -> Posture | None:
        """The parsed KCB §4.3b standing posture, or ``None`` where none is declared."""
        return parse_posture(self.posture or None)

    def describe(self) -> dict[str, object]:
        """A reportable, secret-free view (the trainer holds no secrets at this stage)."""
        return {
            "identity": self.identity,
            "base_url": self.base_url,
            "registry_url": self.registry_url,
            "posture": self.posture,
        }

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> TrainerConfig:
        """Parse ``env`` (default ``os.environ``); an unset base URL keeps the default."""
        source = os.environ if env is None else env
        base_url = (source.get(BASE_URL_ENV) or DEFAULT_BASE_URL).rstrip("/")
        identity = (source.get("AGORA_TRAINER_IDENTITY") or TRAINER_IDENTITY).strip()
        registry_url = (source.get(REGISTRY_URL_ENV) or "").rstrip("/")
        return cls(
            base_url=base_url,
            identity=identity or TRAINER_IDENTITY,
            registry_url=registry_url,
            posture=(source.get(POSTURE_ENV) or "").strip(),
        )
