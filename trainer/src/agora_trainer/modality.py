"""The KFT §3.1 modality × method vocabulary this **general** provider serves.

`modality` is a closed vocabulary (KFT §3.1) shared with the model-entity `type` refinement
(§5) and the capability's port types (§2). Each modality names the data planes its training
set travels on — knowledge (KGP), media (KMI), or both — which is what makes a single
`finetune` capability span planes (data in one plane, model out in another).

This module declares only the **general** surface agora advertises. A *specialized* provider
(e.g. a caller's own TRL+PEFT path) advertises its own, narrower capability on the bus; the
registry routes between them (KFT §8/§9, FT-K) — that discrimination is US-5's concern, and it
works precisely because this surface is the broad, general one.

**A row here is a token this build RECOGNISES, not a promise that it runs.** Whether a
``modality × method`` pair actually runs is the engine ladder's answer and is published per
method by :func:`agora_trainer.manifest.availability` — a row with no rung behind it reports
``state: unavailable`` and refuses each method ``out-of-envelope``. That distinction is
normative: KFT §8.1 grades a refusal on whether *another* provider could take the job, so an
unknown token (``invalid``, terminal, no ``route_to[]``) and a known-but-unserved one
(``out-of-envelope``, re-routable) are different answers to a caller. Omitting a published
token collapses the second into the first, which is why the audio rows below are declared
though no rung serves them (koine ``docs/reference/generative-audio-modalities-downstream.md``
AUD-4/AUD-5).

`modality` and `method` are **not** independent: an incompatible combination (e.g. `dpo` on
`text-to-image`) MUST be rejected at admission with a report, before any compute is committed
(KFT §3.1, FT-F). That admission check lands in US-2; this module is the source of truth it
consults.
"""

from __future__ import annotations

from enum import StrEnum


class DataPlane(StrEnum):
    """A training-set data plane a modality consumes (KFT §4.1)."""

    KNOWLEDGE = "knowledge"
    MEDIA = "media"


class Modality:
    """One entry in the KFT §3.1 modality vocabulary — what it consumes and how it trains."""

    __slots__ = ("name", "planes", "media_types", "methods")

    def __init__(
        self,
        name: str,
        *,
        planes: tuple[DataPlane, ...],
        media_types: tuple[str, ...],
        methods: tuple[str, ...],
    ) -> None:
        self.name = name
        #: The data planes this modality's training set rides on (KFT §4.1).
        self.planes = planes
        #: The KMI media-type globs its media training set carries (empty for text-only).
        self.media_types = media_types
        #: The `method`s this general provider supports for the modality (KFT §3.1 table).
        self.methods = methods

    @property
    def consumes_knowledge(self) -> bool:
        return DataPlane.KNOWLEDGE in self.planes

    @property
    def consumes_media(self) -> bool:
        return DataPlane.MEDIA in self.planes


#: The full modality catalog, in KFT §3.1 table order — every token koine publishes in
#: ``registry/enums/modality.tsv``, additive-only and immutable once published. Which rows the
#: engine ladder (LLaMA-Factory / Unsloth / Axolotl / diffusers) actually runs is
#: producer-internal (KFT §9) and is published per method, not asserted here.
MODALITIES: tuple[Modality, ...] = (
    Modality(
        "text-generation",
        planes=(DataPlane.KNOWLEDGE,),
        media_types=(),
        methods=("sft", "lora", "qlora", "full", "dpo"),
    ),
    Modality(
        "image-text-to-text",
        planes=(DataPlane.KNOWLEDGE, DataPlane.MEDIA),
        media_types=("image/*",),
        methods=("lora", "qlora"),
    ),
    Modality(
        "video-text-to-text",
        planes=(DataPlane.KNOWLEDGE, DataPlane.MEDIA),
        media_types=("video/*",),
        methods=("lora", "qlora"),
    ),
    Modality(
        "text-to-image",
        planes=(DataPlane.MEDIA,),
        media_types=("image/*",),
        methods=("lora", "full"),
    ),
    Modality(
        "text-to-video",
        planes=(DataPlane.MEDIA,),
        media_types=("video/*",),
        methods=("lora",),
    ),
    # The three audio rows — two from KFT 0.7.0, one from 0.8.0. Declared so a conformant audio
    # job is refused `out-of-envelope` (re-routable) rather than `invalid` (terminal) — see the
    # module note. No rung serves any of them, so `manifest.availability` publishes them
    # `unavailable` with the §8.1 code on every method row; nothing here claims agora trains audio.
    Modality(
        "text-to-audio",
        planes=(DataPlane.MEDIA,),
        media_types=("audio/*",),
        methods=("lora", "full"),
    ),
    Modality(
        "audio-to-audio",
        planes=(DataPlane.MEDIA,),
        media_types=("audio/*",),
        methods=("full", "lora"),
    ),
    # KFT 0.8.0's audio-understanding row, and why its planes are not the other two's.
    # `audio-text-to-text` is the fourth member of the `…-text-to-text` family, not a third
    # audio-GENERATION row: it names a run that adapts a model to emit TEXT about audio
    # (transcription, captioning, audio QA), so its training set rides knowledge AND media —
    # the pairing `image-text-to-text` and `video-text-to-text` already use (KFT §3.1).
    Modality(
        "audio-text-to-text",
        planes=(DataPlane.KNOWLEDGE, DataPlane.MEDIA),
        media_types=("audio/*",),
        methods=("lora", "qlora"),
    ),
)

#: Modality name → its record, for the admission validators (FT-F) and the manifest.
BY_NAME: dict[str, Modality] = {m.name: m for m in MODALITIES}

#: Every `method` token any modality accepts — the closed method vocabulary (KFT §3.1).
METHODS: tuple[str, ...] = ("sft", "lora", "qlora", "full", "dpo")


def supports(modality: str, method: str) -> bool:
    """True when this general provider serves ``method`` for ``modality`` (KFT §3.1, FT-F).

    An unknown modality is unsupported rather than an error here — admission (US-2) turns the
    ``False`` into the structured rejection report.
    """
    record = BY_NAME.get(modality)
    return record is not None and method in record.methods
