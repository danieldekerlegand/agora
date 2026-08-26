"""The reference DPO engine — a real preference-optimization run, in the standard library.

**This module is the engine, not the provider.** Nothing under ``agora_trainer`` that serves a
request imports it: it is executed as a *separate process* by
:mod:`agora_trainer.launcher`, which is what agora ADR-0001 means by "``run_source`` *is* the
boundary". Run it directly and it behaves like any trainer a launcher drives — a JSON run config
on stdin, newline-delimited progress on stdout, weights on disk::

    python -m agora_trainer.reference_dpo < run.json

**Why `dpo`, and why an engine at all.** KFT §9 names two providers with a division of labour, and
the narrow one refuses `dpo` with a graded code that routes the job *here* (KFT §3.1's method
table: `dpo` is the one **preference** objective in the vocabulary). Until this module existed the
general trainer answered that handoff with ``engine-not-configured``, so the contract described a
round trip whose second half did not exist. This closes the smallest honest piece of it: the one
`modality × method` pair the specialized provider structurally cannot take.

**What it actually trains.** The DPO objective (Rafailov et al. 2023) over a **unigram log-linear
language model** — parameters ``θ ∈ R^|V|``, one logit per vocabulary token, with
``log π_θ(y) = Σ_t log softmax(θ)[y_t]``. Small enough that its gradient is exact in closed form
and a run finishes on a laptop CPU in milliseconds; the *objective*, the reference-policy
subtraction, the implicit reward and the reported metrics are the real ones::

    L(θ) = -log σ( β · [ (log π_θ(y_w) - log π_ref(y_w)) - (log π_θ(y_l) - log π_ref(y_l)) ] )

``π_ref`` is the frozen initial policy — this run's starting checkpoint, exactly as DPO defines it
— so step 1 begins at ``-log σ(0) = ln 2`` and every later step measures real movement away from
it. The gradient is analytic:

    ``∂ log π_θ(y) / ∂θ_v = count_y(v) − |y| · softmax(θ)_v``

**What it is not.** It is not a transformer, it does not read `base_model`'s weights (there are
none to read offline), and its `hyperparams.lr` lives on this model's parameter scale rather than a
3B model's. It trains a real policy on real preference data with a real objective, and that is the
whole of the claim. What a full general trainer would additionally do is written down in
``docs/reference/reference-dpo-engine-gap.md``.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import struct
import sys
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

#: The engine's stable name — surfaced in telemetry, provenance and the manifest's ``engine``.
ENGINE_NAME = "agora-reference-dpo"

#: The module a launcher spawns (``python -m …``). Named as a string so nothing in the serving
#: process ever imports the engine (agora ADR-0001).
ENGINE_MODULE = "agora_trainer.reference_dpo"

#: DPO's inverse temperature — how hard the objective pushes away from the reference policy. TRL's
#: `DPOTrainer` default; read from ``hyperparams.dpo.beta`` when a job states one. KFT §3.1's
#: `hyperparams` is deliberately permissive ("engine adapters own the detail", §9), so β is an
#: engine-owned knob rather than a contract field.
DEFAULT_BETA = 0.1

#: Full-batch gradient steps when the job states no ``hyperparams.epochs``.
DEFAULT_EPOCHS = 12

#: The step size on *this* model's parameter scale. A logit vector under a softmax over a few
#: hundred tokens takes steps orders of magnitude larger than a 3B transformer's `2e-4`. A job that
#: states an `lr` has it honoured **verbatim** rather than rescaled onto this scale, because
#: silently reinterpreting a caller's hyperparameter is exactly the quiet substitution this provider
#: refuses to make: such a run trains and barely moves, which the telemetry shows rather than hides.
DEFAULT_LR = 50.0

#: Tokens per response after truncation when the job states no ``hyperparams.max_seq_len``.
DEFAULT_MAX_SEQ_LEN = 512

#: The weights file every run writes into its run directory — a real safetensors file (KFT §5.3,
#: ``application/vnd.koine.model+safetensors``), readable by the `safetensors` library.
WEIGHTS_FILENAME = "adapter.safetensors"

#: The single tensor it holds: the trained per-token logits of the policy.
TENSOR_NAME = "policy.token_logits"

#: The §5.3 export token this artifact answers to (``lineage.PRIMARY_ARTIFACT``).
ARTIFACT_TOKEN = "safetensors-adapter"

#: The stdout record discriminators. One line per training step, then exactly one artifact line.
STEP_RECORD = "step"
ARTIFACT_RECORD = "artifact"

_TOKEN_RE = re.compile(r"[a-z0-9']+")


class EngineError(Exception):
    """The run cannot start — a malformed config or an empty preference set."""


@dataclass(frozen=True)
class Pair:
    """One preference row: the prompt, the preferred continuation, and the rejected one."""

    prompt: str
    chosen: str
    rejected: str


@dataclass(frozen=True)
class Hyperparams:
    """The knobs this engine reads off a KFT ``hyperparams`` block (KFT §3.1, §9)."""

    epochs: int = DEFAULT_EPOCHS
    lr: float = DEFAULT_LR
    beta: float = DEFAULT_BETA
    max_seq_len: int = DEFAULT_MAX_SEQ_LEN

    @classmethod
    def parse(cls, raw: Mapping[str, Any]) -> Hyperparams:
        """Read the block permissively — an absent or unreadable knob takes this engine's default.

        Permissive by contract: `hyperparams` is ``additionalProperties: true`` and KFT §9 puts the
        detail in the engine, so an unknown key is another engine's business, not an error here.
        """
        dpo = raw.get("dpo")
        beta = dpo.get("beta") if isinstance(dpo, Mapping) else None
        return cls(
            epochs=max(1, _int(raw.get("epochs"), DEFAULT_EPOCHS)),
            lr=_float(raw.get("lr"), DEFAULT_LR),
            beta=_float(beta, DEFAULT_BETA),
            max_seq_len=max(1, _int(raw.get("max_seq_len"), DEFAULT_MAX_SEQ_LEN)),
        )


@dataclass(frozen=True)
class Step:
    """One completed gradient step, as this engine reports it (the shape a launcher parses)."""

    step: int
    ts: str
    metrics: dict[str, float]

    def line(self) -> str:
        return json.dumps(
            {"record": STEP_RECORD, "step": self.step, "ts": self.ts, "metrics": self.metrics},
            sort_keys=True,
        )


@dataclass(frozen=True)
class Artifact:
    """The weights this run wrote — a real file, its real size, and its real digest."""

    artifact: str
    path: str
    bytes: int
    sha256: str
    vocab_size: int

    def line(self) -> str:
        return json.dumps(
            {
                "record": ARTIFACT_RECORD,
                "artifact": self.artifact,
                "path": self.path,
                "bytes": self.bytes,
                "sha256": self.sha256,
                "vocab_size": self.vocab_size,
            },
            sort_keys=True,
        )


def tokenize(text: str, max_seq_len: int = DEFAULT_MAX_SEQ_LEN) -> tuple[str, ...]:
    """Lowercase word tokens, truncated to ``max_seq_len`` — deterministic, dependency-free.

    A real tokenizer belongs to a real base model, which this engine has no way to load offline.
    Naming what it does instead of borrowing the word "BPE" is the point.
    """
    return tuple(_TOKEN_RE.findall(text.lower()))[:max_seq_len]


def vocabulary(pairs: Iterable[Pair], max_seq_len: int = DEFAULT_MAX_SEQ_LEN) -> tuple[str, ...]:
    """Every token the preference set mentions, sorted — the run's parameter index."""
    seen: set[str] = set()
    for pair in pairs:
        for text in (pair.prompt, pair.chosen, pair.rejected):
            seen.update(tokenize(text, max_seq_len))
    return tuple(sorted(seen))


def _counts(tokens: Sequence[str], index: Mapping[str, int]) -> dict[int, int]:
    counts: dict[int, int] = {}
    for token in tokens:
        position = index.get(token)
        if position is not None:
            counts[position] = counts.get(position, 0) + 1
    return counts


def _log_softmax(theta: Sequence[float]) -> list[float]:
    ceiling = max(theta)
    exps = [math.exp(value - ceiling) for value in theta]
    log_z = ceiling + math.log(sum(exps))
    return [value - log_z for value in theta]


def _softmax(theta: Sequence[float]) -> list[float]:
    ceiling = max(theta)
    exps = [math.exp(value - ceiling) for value in theta]
    total = sum(exps)
    return [value / total for value in exps]


def _sequence_logprob(counts: Mapping[int, int], log_p: Sequence[float]) -> float:
    return sum(count * log_p[position] for position, count in counts.items())


@dataclass(frozen=True)
class _Row:
    """A pair compiled to token counts once, so the training loop is arithmetic only."""

    chosen: dict[int, int]
    rejected: dict[int, int]
    chosen_len: int
    rejected_len: int


def _compile(pairs: Sequence[Pair], index: Mapping[str, int], max_seq_len: int) -> list[_Row]:
    rows: list[_Row] = []
    for pair in pairs:
        chosen = tokenize(f"{pair.prompt} {pair.chosen}", max_seq_len)
        rejected = tokenize(f"{pair.prompt} {pair.rejected}", max_seq_len)
        rows.append(
            _Row(
                chosen=_counts(chosen, index),
                rejected=_counts(rejected, index),
                chosen_len=len(chosen),
                rejected_len=len(rejected),
            )
        )
    return rows


def initial_policy(size: int, seed: int) -> list[float]:
    """The starting logits — the checkpoint this run fine-tunes, and DPO's frozen ``π_ref``.

    Derived from ``seed`` alone (KFT §5.2 makes the seed part of the reproducibility anchor), by
    hashing rather than by :mod:`random`, so the same seed reproduces the same weights on every
    interpreter and platform. Small, non-uniform values: a genuinely uniform start would make the
    two responses in a pair indistinguishable for tokens they share.
    """
    digest = hashlib.sha256(str(seed).encode()).digest()
    stream = (digest * (size // len(digest) + 1))[:size]
    return [(byte / 255.0 - 0.5) * 0.1 for byte in stream]


@dataclass(frozen=True)
class Batch:
    """One evaluation of the DPO objective over the whole preference set."""

    loss: float
    margin: float
    accuracy: float
    gradient: list[float]

    @property
    def grad_norm(self) -> float:
        return math.sqrt(sum(value * value for value in self.gradient))


def evaluate(
    theta: Sequence[float], rows: Sequence[_Row], ref_log_p: Sequence[float], beta: float
) -> Batch:
    """The DPO loss, its implicit-reward statistics, and ∂L/∂θ over the full batch.

    Exact, not estimated: with ``log π_θ(y) = Σ_t log softmax(θ)[y_t]`` the policy gradient is
    ``count_y(v) − |y|·softmax(θ)_v``, so the whole objective differentiates in closed form and the
    reported ``grad_norm`` is the norm of the step actually taken.
    """
    log_p = _log_softmax(theta)
    p = _softmax(theta)
    size = len(theta)
    gradient = [0.0] * size
    total_loss = 0.0
    total_margin = 0.0
    correct = 0
    for row in rows:
        delta_chosen = _sequence_logprob(row.chosen, log_p) - _sequence_logprob(
            row.chosen, ref_log_p
        )
        delta_rejected = _sequence_logprob(row.rejected, log_p) - _sequence_logprob(
            row.rejected, ref_log_p
        )
        margin = beta * (delta_chosen - delta_rejected)
        total_margin += margin
        total_loss += -_log_sigmoid(margin)
        if margin > 0:
            correct += 1
        # dL/dmargin = -(1 - σ(margin)); dmargin/dθ_v = β[c_w(v) - c_l(v) - (|y_w| - |y_l|)·p_v].
        scale = -(1.0 - _sigmoid(margin)) * beta
        length_delta = row.chosen_len - row.rejected_len
        for position, count in row.chosen.items():
            gradient[position] += scale * count
        for position, count in row.rejected.items():
            gradient[position] -= scale * count
        if length_delta:
            for position in range(size):
                gradient[position] -= scale * length_delta * p[position]
    count = len(rows)
    return Batch(
        loss=total_loss / count,
        margin=total_margin / count,
        accuracy=correct / count,
        gradient=[value / count for value in gradient],
    )


def train(
    pairs: Sequence[Pair], params: Hyperparams, seed: int, *, clock: Iterator[str] | None = None
) -> tuple[list[float], tuple[str, ...], list[Step]]:
    """Run the optimization, returning the trained logits, the vocabulary, and the step log.

    Full-batch gradient descent with a linearly decayed step size — the schedule a trainer reports
    as ``lr`` — and one reported step per update. Each step's ``train_loss`` is measured *after* its
    update, so the last line of the log describes the weights that were exported.
    """
    if not pairs:
        raise EngineError("a DPO run needs at least one preference pair; none were resolved")
    vocab = vocabulary(pairs, params.max_seq_len)
    if not vocab:
        raise EngineError("the preference pairs carry no tokens; nothing can be trained")
    index = {token: position for position, token in enumerate(vocab)}
    rows = _compile(pairs, index, params.max_seq_len)
    theta = initial_policy(len(vocab), seed)
    ref_log_p = _log_softmax(theta)
    ticks = clock if clock is not None else _wall_clock()
    log: list[Step] = []
    for number in range(1, params.epochs + 1):
        rate = params.lr * (1.0 - (number - 1) / params.epochs)
        batch = evaluate(theta, rows, ref_log_p, params.beta)
        theta = [value - rate * grad for value, grad in zip(theta, batch.gradient, strict=True)]
        after = evaluate(theta, rows, ref_log_p, params.beta)
        log.append(
            Step(
                step=number,
                ts=next(ticks),
                metrics={
                    "train_loss": round(after.loss, 6),
                    "reward_margin": round(after.margin, 6),
                    "reward_accuracy": round(after.accuracy, 6),
                    "grad_norm": round(batch.grad_norm, 6),
                    "lr": rate,
                },
            )
        )
    return theta, vocab, log


def write_weights(
    directory: Path, theta: Sequence[float], vocab: Sequence[str], metadata: Mapping[str, str]
) -> Artifact:
    """Write the trained logits as a real ``.safetensors`` file and describe what was written.

    The format is written out by hand (a little-endian ``u64`` header length, a JSON header, then
    the raw ``F32`` buffer) rather than by importing `safetensors`: this engine's dependency set is
    the standard library, and the resulting bytes are the format's, not an approximation of it.
    """
    directory.mkdir(parents=True, exist_ok=True)
    payload = struct.pack(f"<{len(theta)}f", *theta)
    header: dict[str, Any] = {
        "__metadata__": {
            **{key: str(value) for key, value in metadata.items()},
            "format": "pt",
            "engine": ENGINE_NAME,
            "vocab": json.dumps(list(vocab), separators=(",", ":")),
        },
        TENSOR_NAME: {"dtype": "F32", "shape": [len(theta)], "data_offsets": [0, len(payload)]},
    }
    encoded = json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    encoded += b" " * (-len(encoded) % 8)  # the format's 8-byte header alignment
    blob = struct.pack("<Q", len(encoded)) + encoded + payload
    path = directory / WEIGHTS_FILENAME
    path.write_bytes(blob)
    return Artifact(
        artifact=ARTIFACT_TOKEN,
        path=str(path),
        bytes=len(blob),
        sha256=f"sha256:{hashlib.sha256(blob).hexdigest()}",
        vocab_size=len(vocab),
    )


def read_pairs(rows: Iterable[Mapping[str, Any]]) -> tuple[Pair, ...]:
    """The complete preference rows in ``rows``; a row missing a side is not a pair, and is skipped.

    The same discipline :func:`agora_trainer.pairing.paired_samples` keeps for the FT-I media join:
    only a complete join trains, and an incomplete row is dropped rather than half-read.
    """
    pairs: list[Pair] = []
    for row in rows:
        prompt, chosen, rejected = row.get("prompt"), row.get("chosen"), row.get("rejected")
        if isinstance(chosen, str) and chosen and isinstance(rejected, str) and rejected:
            pairs.append(
                Pair(
                    prompt=prompt if isinstance(prompt, str) else "",
                    chosen=chosen,
                    rejected=rejected,
                )
            )
    return tuple(pairs)


def run(config: Mapping[str, Any], out: Any) -> Artifact:
    """Execute one run described by ``config``, streaming NDJSON to ``out``. Returns the artifact.

    The config is what a launcher builds from an admitted KFT job: the resolved preference rows,
    the job's ``hyperparams`` and ``seed``, and the run directory to write weights into. This
    function never reads a job document — the provider owns admission, the engine owns training.
    """
    pairs = read_pairs(config.get("pairs") or ())
    params = Hyperparams.parse(config.get("hyperparams") or {})
    seed = _int(config.get("seed"), 0)
    theta, vocab, log = train(pairs, params, seed)
    for step in log:
        out.write(step.line() + "\n")
        out.flush()
    artifact = write_weights(
        Path(str(config.get("out_dir") or ".")),
        theta,
        vocab,
        {
            "run": str(config.get("run") or ""),
            "seed": str(seed),
            "epochs": str(params.epochs),
            "beta": str(params.beta),
            "pairs": str(len(pairs)),
        },
    )
    out.write(artifact.line() + "\n")
    out.flush()
    return artifact


def main(argv: Sequence[str] | None = None) -> int:
    """``python -m agora_trainer.reference_dpo`` — config on stdin, NDJSON on stdout.

    Exit 0 on a completed run, 1 on a run that could not start (an empty or unreadable preference
    set). A launcher turns a non-zero exit into a failed run; a *refusal* is the provider's word,
    decided before the engine is ever spawned, and this process is not the place to grade one.
    """
    parser = argparse.ArgumentParser(description="The agora reference DPO engine (KFT §9).")
    parser.add_argument(
        "--config",
        default="-",
        help="path to the run config JSON; '-' (the default) reads stdin",
    )
    args = parser.parse_args(argv)
    raw = sys.stdin.read() if args.config == "-" else Path(args.config).read_text(encoding="utf-8")
    try:
        config = json.loads(raw)
        if not isinstance(config, Mapping):
            raise EngineError("the run config must be a JSON object")
        run(config, sys.stdout)
    except (EngineError, ValueError) as failure:
        print(f"{ENGINE_NAME}: {failure}", file=sys.stderr)
        return 1
    return 0


def _wall_clock() -> Iterator[str]:
    while True:
        yield datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _sigmoid(value: float) -> float:
    if value >= 0:
        return 1.0 / (1.0 + math.exp(-value))
    exp = math.exp(value)
    return exp / (1.0 + exp)


def _log_sigmoid(value: float) -> float:
    if value >= 0:
        return -math.log1p(math.exp(-value))
    return value - math.log1p(math.exp(value))


def _int(value: Any, fallback: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        return fallback
    try:
        return int(value)
    except (TypeError, ValueError):
        return fallback


def _float(value: Any, fallback: float) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        return fallback
    try:
        return float(value)
    except (TypeError, ValueError):
        return fallback


if __name__ == "__main__":  # pragma: no cover - exercised out of process by the launcher
    raise SystemExit(main())
