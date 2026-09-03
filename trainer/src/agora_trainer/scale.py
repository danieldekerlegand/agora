"""The scale bound — what *small* means for the engine agora actually ships (KFT §8.1).

``engine-not-configured`` was the whole story while nothing was wired: every job that reached the
§9 ladder was refused because there was no engine, and one code said so. An engine **is** wired now
(:mod:`agora_trainer.reference_dpo`, out of process behind :class:`agora_trainer.launcher
.ReferenceLauncher`), and it is a *small* one — pure Python, one CPU, no accelerator. So the
provider's honest answer splits in two, and this module holds the half that is about **size**:

* the job is inside the bound → it runs, here, now;
* the job is outside it → it is refused for **scale**, not for configuration.

**The bound is declared, and it is a ceiling on admitted jobs — never a description of a typical
one.** :data:`SMALL_JOB` names every axis a job is measured on, each in the job's own vocabulary so
a caller can check its own document against it before dispatching:

===================  ==============================================  ==========================
axis                 bound                                           read from
===================  ==============================================  ==========================
method               `text-generation` × `dpo`                        ``modality`` / ``method``
placement            local tier only (never a rented/cloud class)     ``compute.class``
step count           :data:`MAX_STEPS` full-batch gradient steps      ``hyperparams.epochs``
sequence length      :data:`MAX_SEQ_LEN` tokens per response          ``hyperparams.max_seq_len``
training rows        :data:`MAX_ROWS` preference pairs                resolved ``dataset.records``
model size           :data:`MAX_PARAMETERS` trained parameters        rows × 3 × sequence length
===================  ==============================================  ==========================

**Model size is a real ceiling here, not a slogan.** The reference engine's policy carries one
parameter per vocabulary token (:func:`agora_trainer.reference_dpo.vocabulary`), and each
preference row contributes at most three truncated texts, so ``rows × 3 × max_seq_len`` bounds the
parameter count from above without the provider ever tokenizing the corpus — which it must not do,
because the provider does not import the engine (agora ADR-0001). A job whose *worst case* exceeds
the ceiling is outside the bound even if its actual vocabulary would have fitted: over-refusing is
graded ``out-of-envelope`` and re-routable, whereas admitting a job this host cannot finish would
hang a caller that was told it would run.

**Why these numbers.** The engine evaluates the DPO objective over the full batch on every step, and
its gradient touches the whole parameter vector once per row whenever a pair's two responses differ
in length — so the work is ``steps × rows × parameters`` of interpreted arithmetic. At the corner of
this bound that is a few minutes of one CPU: a *job*, not a *deployment*. Widening any row is a
deployment decision that comes with the compute to back it, which is why the bound is a value a
rung is constructed with rather than a constant baked into the engine.

What is **outside** this bound is not outside the capability: the large-scale tier is a funded GPU
deployment behind the same ``run_source`` seam (see ``docs/reference/reference-dpo-engine-gap.md``),
and a job refused here is refused with the grade that says another provider may take it.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .cost import epochs_of
from .placement import LOCAL_TIER, is_local_class

#: Texts a preference row contributes to the engine's vocabulary — the prompt, the chosen response
#: and the rejected one, each truncated to ``max_seq_len`` (``reference_dpo.vocabulary``). The
#: multiplier in the model-size ceiling, named rather than spelled ``3`` at the arithmetic.
TEXTS_PER_ROW = 3

#: The trained-parameter ceiling: one logit per vocabulary token, and the vocabulary is what the
#: corpus mentions. 2^16 is a *small model* by any reading — four orders of magnitude below the
#: 3B-class bases a portable KFT job names (KFT §3.3) — which is the point of saying it out loud.
MAX_PARAMETERS = 65_536

#: Full-batch gradient steps (``hyperparams.epochs``). The engine reports one line per step, so
#: this is also the length of the §6 telemetry stream a caller subscribes to.
MAX_STEPS = 100

#: Preference pairs the run optimizes over, counted **after** resolution — complete rows only, not
#: the header's ``recordCount`` (KFT §4.1/FT-P).
MAX_ROWS = 256

#: Tokens per response after truncation (``hyperparams.max_seq_len``).
MAX_SEQ_LEN = 2048

#: The sequence length assumed when a job states none — mirrored **by value** from the engine's own
#: ``DEFAULT_MAX_SEQ_LEN``, because the provider never imports the engine (agora ADR-0001).
#: ``tests/test_scale.py`` pins the two against each other so the mirror cannot rot.
DEFAULT_SEQ_LEN = 512


@dataclass(frozen=True)
class ScaleBound:
    """The size of job one wired engine will take — the published half of "it runs here".

    Held by the rung rather than by the engine module, because it is a statement about *this
    deployment's* compute: the same engine behind a launcher with a GPU under it has a different
    bound, and it says so by constructing its rung with one.
    """

    #: The engine the bound is about, as it appears in telemetry and the manifest's ``engine``.
    engine: str
    #: The KFT §3.1 methods it covers. Declared, not measured: `select_adapter` already refuses a
    #: method no rung serves (``unsupported-method``), and two codes for one fact help nobody.
    methods: tuple[str, ...]
    #: Trained parameters, bounded from above by ``rows × TEXTS_PER_ROW × max_seq_len``.
    max_parameters: int
    #: Full-batch gradient steps (``hyperparams.epochs``).
    max_steps: int
    #: Resolved training rows (preference pairs).
    max_rows: int
    #: Tokens per response after truncation (``hyperparams.max_seq_len``).
    max_seq_len: int
    #: The placement tiers this engine runs on (:mod:`agora_trainer.placement`).
    tiers: tuple[str, ...] = (LOCAL_TIER,)

    def describe(self) -> dict[str, Any]:
        """The bound as the manifest publishes it — the same numbers a refusal quotes."""
        return {
            "max_parameters": self.max_parameters,
            "max_steps": self.max_steps,
            "max_rows": self.max_rows,
            "max_seq_len": self.max_seq_len,
            "tiers": list(self.tiers),
        }


#: The bound the shipped reference engine runs under — agora's small end, stated.
SMALL_JOB = ScaleBound(
    engine="agora-reference-dpo",
    methods=("dpo",),
    max_parameters=MAX_PARAMETERS,
    max_steps=MAX_STEPS,
    max_rows=MAX_ROWS,
    max_seq_len=MAX_SEQ_LEN,
)


@dataclass(frozen=True)
class Overrun:
    """One axis on which a job is bigger than the bound — the fact a scale refusal reports."""

    #: The axis name, as the bound's table calls it.
    axis: str
    #: The job path that carries the offending figure, for the §8.1 problem report.
    path: str
    #: What the job asks for on this axis — a figure, or the token it named.
    requested: int | str
    #: What the bound allows on it.
    allowed: int | str

    def __str__(self) -> str:
        return f"{self.axis} {self.requested!r} is outside this engine's bound of {self.allowed!r}"


def seq_len_of(job: dict[str, Any]) -> int:
    """The job's ``hyperparams.max_seq_len``, floored at 1 for an absent or malformed value.

    An absent knob takes :data:`DEFAULT_SEQ_LEN` — the same value the engine would — because the
    ceiling has to be computed on what the run will actually do, not on nothing.
    """
    hyperparams = job.get("hyperparams", {}) or {}
    raw = hyperparams.get("max_seq_len", DEFAULT_SEQ_LEN)
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return DEFAULT_SEQ_LEN
    return value if value > 0 else 1


def compute_class_of(job: dict[str, Any]) -> str:
    """The requested ``compute.class`` (KFT §3.2); empty when the job names none."""
    compute = job.get("compute", {}) or {}
    return str(compute.get("class", ""))


def measure(bound: ScaleBound, job: dict[str, Any], *, rows: int | None) -> Overrun | None:
    """The first axis on which ``job`` outgrows ``bound``, or ``None`` when it fits.

    ``rows`` is the **resolved** training-row count — what
    :attr:`agora_trainer.engine.PreparedData.cardinality` holds after the rung fetched the job's
    record files — because the header's declared count is a claim and the ceiling is enforced on
    the rows that will actually be trained on. ``None`` means *not resolved yet*, and the two
    row-dependent axes are then skipped rather than guessed: that is the **first** of the two
    passes a run makes. The job states its own placement, step count and sequence length, so those
    are measurable before a byte of corpus is fetched — and a job refused on one of them is refused
    without the provider reading data it was never going to train on, and without the fetch's own
    failure (``preference-pairs-unavailable``) standing in front of the real reason.

    First rather than all: §8.1 asks a refusal to name a problem a caller can repair, and the axes
    are ordered so the structural one (a placement this engine has no compute for) is reported
    ahead of the arithmetic ones. A job that overruns two axes gets the second answer after it
    repairs the first, which is one more round trip and no ambiguity.
    """
    requested_class = compute_class_of(job)
    if not is_local_class(requested_class):
        return Overrun(
            "placement", "/compute/class", requested_class, " or ".join(bound.tiers) + " tier"
        )
    steps = epochs_of(job)
    if steps > bound.max_steps:
        return Overrun("step count", "/hyperparams/epochs", steps, bound.max_steps)
    seq_len = seq_len_of(job)
    if seq_len > bound.max_seq_len:
        return Overrun("sequence length", "/hyperparams/max_seq_len", seq_len, bound.max_seq_len)
    if rows is None:
        return None  # first pass: the row-dependent axes wait for the resolved corpus.
    if rows > bound.max_rows:
        return Overrun("training rows", "/dataset/records", rows, bound.max_rows)
    parameters = rows * TEXTS_PER_ROW * seq_len
    if parameters > bound.max_parameters:
        return Overrun("model size", "/dataset/records", parameters, bound.max_parameters)
    return None
