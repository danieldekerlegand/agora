"""Capture the refusals **lugh** hands to this trainer, verbatim, as replay data.

The KFT §9 program is multi-provider: a specialized provider refuses what is outside its
envelope and *names where the job should go instead*. lugh — the ecosystem's local-only
text-generation provider — names agora's general trainer in exactly three refusals, and until
this corpus existed nobody had followed one of them across the boundary (agora ADR-0001, US-3).

This script runs lugh's own admission (``lugh.kft.admit``) against jobs derived from lugh's own
canonical job fixture, and records what comes back: the job document, and the
:attr:`lugh.kft.JobRejected.report` byte for byte. ``test_refusal_handoff.py`` then replays each
captured job into *this* provider's ``POST /invoke`` and asserts what happens — which is the half
that must be computed live, never recorded: a fixture standing in for a run is the defect this
tasklist exists to close.

lugh is a **sibling checkout**, not a dependency: agora imports nothing from it and its Python is
never installed here (ADR-0001 — everything crosses the wire, nothing crosses as source). The
script puts ``../lugh/src`` on ``sys.path`` for the duration of the capture and nothing else;
``lugh.kft`` is stdlib-only at import time, so no lugh environment is needed either.

The participant's name in this file is an **attributed reference to captured sample data**, which is
the only form a project name takes in this tree (``CLAUDE.md``): nothing under
``src/agora_trainer/`` names it, no behaviour branches on it, and every claim made about it here is
re-derived from the live sibling rather than believed. A second specialized provider that routes
work this way gets its own capture beside this one — not a case inside it.

Regenerate (from the repo root) with::

    uv --project trainer run python trainer/tests/capture_lugh_refusals.py \\
      > trainer/tests/data/lugh-refusal-handoff.json

``test_refusal_handoff.py::test_the_captured_refusals_still_match_lugh`` re-runs this script and
diffs the bytes wherever a lugh sibling is reachable, so the corpus cannot quietly go on
describing a refusal grammar that no longer says this. Where no lugh checkout is reachable (CI, a
standalone clone) it SKIPS loudly rather than passing green — the same discipline
``test_schema_drift.py`` keeps over the vendored koine schemas.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

#: This file's home, so the corpus path in the usage message is stable wherever it is run from.
HERE = Path(__file__).resolve().parent


def lugh_src_dir() -> Path | None:
    """``../lugh/src`` — resolved against this working tree AND the primary one, or ``None``.

    A git worktree's own ``../lugh`` does not exist, so git's common dir gives the primary
    working tree's root as a second candidate. Mirrors ``_koine_schemas_dir`` in
    ``test_schema_drift.py``; returns ``None`` rather than raising, because an absent sibling is
    a skip, not a failure.
    """
    repo_root = HERE.parents[1]
    roots = [repo_root]
    try:
        common = subprocess.run(
            ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
            cwd=repo_root,
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        if common:
            roots.append(Path(common).parent)
    except (OSError, subprocess.CalledProcessError):
        pass  # git unavailable — the relative candidate is all we can try
    for root in roots:
        candidate = root.parent / "lugh" / "src"
        if (candidate / "lugh" / "kft.py").exists():
            return candidate
    return None


def _handoff_jobs(canonical: dict[str, Any]) -> list[dict[str, Any]]:
    """The three jobs lugh refuses **to agora**, derived from lugh's own job fixture.

    Derived rather than authored: the base document is
    ``lugh/fixtures/kft/finetune-job.json``, so a change to the shape lugh considers canonical
    reaches this corpus (and the re-capture diff) instead of being shadowed by a copy here.

    Each case is a *structural* boundary of lugh's envelope, not an accident of its fixtures:

    * ``unsupported-dataset-plane`` — the media plane. lugh trains on the knowledge plane only
      (KGP packs); a job naming media assets is a multimodal job and routes here. lugh named
      this boundary ``unsupported-modality`` until 2026-08-22 and renamed it to say what it
      actually checks — the dataset's PLANE, not the job's modality.
    * ``unsupported-method`` — ``dpo``. A valid KFT §3.1 method lugh's SLM pipeline does not
      implement, and one this general provider's own table does serve.
    * ``unsupported-compute-class`` — a placement off the local machine. lugh owns **no**
      cross-boundary compute by design; the corpus must be all-exportable for the §4.2 gate to
      reach this refusal at all, which is why this case swaps the base model and the header.
    """

    def derive(**overrides: Any) -> dict[str, Any]:
        return {**json.loads(json.dumps(canonical)), **overrides}

    return [
        {
            "case": "unsupported-dataset-plane",
            "why": "the media plane — lugh trains on the knowledge plane only (KFT §3.1)",
            "job": derive(
                job="orchestrator:activity:ft-run/handoff-modality",
                modality="text-to-image",
                method="lora",
                dataset={"media": ["pinakes:asset:blake3-aa"]},
                export=["safetensors-adapter"],
            ),
        },
        {
            "case": "unsupported-method",
            "why": "`dpo` is a KFT §3.1 method lugh's SLM pipeline does not implement",
            "job": derive(job="orchestrator:activity:ft-run/handoff-method", method="dpo"),
        },
        {
            "case": "unsupported-compute-class",
            "why": "a cloud placement — lugh places only on the machine holding the data",
            "job": derive(
                job="orchestrator:activity:ft-run/handoff-compute",
                base_model="pinakes:model:qwen2.5-1.5b-instruct",
                dataset={
                    "knowledge": canonical["dataset"]["knowledge"],
                    "header": {
                        **canonical["dataset"]["header"],
                        "tier": "curated",
                        "license": "CC-BY-4.0",
                    },
                },
                compute={"class": "single-gpu-a100-80gb", "egress": "exportable"},
            ),
        },
    ]


def capture(src_dir: Path) -> dict[str, Any]:
    """Run lugh's admission over each handoff job and record its verbatim rejection report."""
    sys.path.insert(0, str(src_dir))
    from lugh import kft, kft_manifest  # noqa: PLC0415 — importable only once the path is set

    canonical = json.loads(
        (src_dir.parent / "fixtures" / "kft" / "finetune-job.json").read_text(encoding="utf-8")
    )
    handoffs = []
    for entry in _handoff_jobs(canonical):
        try:
            kft.admit(entry["job"])
        except kft.JobRejected as rejected:
            handoffs.append({**entry, "refusal": rejected.report})
            continue
        raise SystemExit(
            f"capture: lugh ADMITTED the {entry['case']!r} job — it is no longer a handoff. "
            "Re-derive the case against lugh's current envelope, or drop it."
        )
    return {
        "captured_from": {
            "provider": kft.PROVIDER_IDENTITY,
            "kft_version": kft.KFT_VERSION,
            "general_trainer": kft.GENERAL_TRAINER,
            "general_trainer_identity": kft_manifest.GENERAL_TRAINER_IDENTITY,
        },
        "handoffs": handoffs,
    }


def main() -> int:
    src_dir = lugh_src_dir()
    if src_dir is None:
        print(
            "capture: no lugh sibling checkout found (../lugh/src/lugh/kft.py); this corpus can "
            "only be regenerated beside one.",
            file=sys.stderr,
        )
        return 2
    json.dump(capture(src_dir), sys.stdout, indent=2, ensure_ascii=False)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
