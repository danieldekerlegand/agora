"""The spend ledger: one declared ceiling, enforced across providers and across calls.

:mod:`agora_provider_router.cost` prices *one* request and refuses *one* rung that would
exceed a ceiling. That bounds a call. It does not bound a **caller**: ten dispatches each
declaring the same 1000-unit ceiling spend ten thousand units, because nothing remembers
the previous nine. KCB §5 means the other thing — a grant's ``budget_units`` bounds "a
cross-participant chain (knowledge producer → media producer → paid model)", and
``koine/specs/conformance-scenario.md`` says so in as many words: ``cost_within_ceiling`` is
"a KCB property **accumulated across a chain of invocations**". This module is that
accumulation.

The router is the only component that sees every paid call *across providers*, so it is the
only place the sum can be taken. A consumer that meters itself is metering one leg.

The operand
-----------
A ceiling accumulates against a **budget id** the caller declares beside it, the same three
ways ``budget_units`` travels: the ``budget_id`` request key, the
:data:`BUDGET_ID_HEADER` header, or an A2A message-metadata entry. A dispatch that declares
no id is bounded exactly as it was before this module existed — per request, nothing
remembered — so the unbudgeted surface is byte-identical to the pre-ledger router.

**This operand is an agora extension.** KCB §5 gives the ceiling a scope (the grant) but no
way to *name* that scope on an ``invoke``, so nothing on the wire says "these two calls
spend the same money". See ``docs/reference/uncontracted-surfaces.md`` §1.4, which already
holds the request- and response-side halves of the same gap.

Exhaustion is an outcome, not an error
--------------------------------------
Reaching the ceiling is a thing that *happened*, not a thing that *failed* — the same
distinction cuneiform/361 draws for a run that spends its token budget. So a dispatch under
an exhausted budget still completes: the paid rungs are refused undialed, the ladder falls
through to the free tier, the response is a 200, and the routing report carries a
:class:`BudgetOutcome` naming the numbers. ``budget exhausted`` sends an operator nowhere;
``1200 of 1000 budget units over 4 completed dispatches`` sends them somewhere.

``exhausted`` is the *ledger's* fact — nothing is left — and not "this dispatch was
downgraded". A budget with 3 units left and a 100-unit rung in front of it reports ``within``
while landing on the free tier; what says so is the refused attempt, which names the budget
and what remained of it. The two are deliberately different questions: the first is whether a
consumer should stop asking, the second is what happened to one call.

The three fail-safe rules
-------------------------
* **A ceiling cannot be widened by re-declaring it.** The ledger keeps the *tightest*
  ceiling ever declared for an id, and enforcement uses that. KFT §7 states the rule for a
  grant — "a provider cannot widen an already-issued ceiling" — and a caller that could
  raise its own by sending a bigger number on the next call has a suggestion, not a ceiling.
* **Spend is reserved before it is dialed.** Two concurrent dispatches under one budget must
  not both read the same "spent" figure and both dial; the projected cost is held against
  the ledger for the duration of the dial and replaced by the settled cost afterwards.
* **A budget the ledger cannot track is a budget it cannot enforce.** The table is bounded
  (:data:`MAX_TRACKED_BUDGETS`); a new id arriving at a full table gets a *zero* remaining
  ceiling rather than an untracked one. That is fail-closed and it is free — the walk still
  completes on the zero-cost tier — and it makes filling the table useless as an attack:
  the only thing it buys is the free tier.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from threading import Lock
from typing import Any

#: The request-body key and header naming the ledger a dispatch spends against.
BUDGET_ID_KEY = "budget_id"
BUDGET_ID_HEADER = "X-Agora-Budget-Id"

#: Longest budget id the ledger will admit. An id is a caller's own label, so it is bounded
#: for the same reason the table is: it is stored, and unbounded storage from the wire is
#: not storage, it is an invitation.
MAX_BUDGET_ID_LENGTH = 128

#: How many distinct budgets one router process tracks. Past this, a *new* id is refused a
#: ceiling (see the module docstring); ids already tracked are unaffected.
MAX_TRACKED_BUDGETS = 4096


@dataclass(frozen=True)
class BudgetOutcome:
    """What a budget had spent, and what it had completed, at the end of one dispatch.

    Reported on every dispatch that declared an id — not only the exhausting one — because a
    consumer that renders "exhausted" wants to render "800 of 1000" the call before, and
    because the router is otherwise the only party that knows.
    """

    budget_id: str
    ceiling: float | None
    spent_units: float
    remaining_units: float | None
    completed: int
    exhausted: bool
    #: Set when the id could not be admitted to a full ledger — the fail-closed case.
    untracked: bool = False

    @property
    def outcome(self) -> str:
        """``exhausted`` once no paid rung can be dialed under this budget, else ``within``."""
        return "exhausted" if self.exhausted else "within"

    def message(self) -> str:
        """The outcome in one sentence, with the numbers in it.

        cuneiform/361's fifth criterion, one layer down: a halt message that does not name
        the figure it halted at tells an operator that something happened, not what.
        """
        spent = (
            f"{self.spent_units:g} budget units spent over {self.completed} completed dispatches"
        )
        if self.untracked:
            return (
                f"budget {self.budget_id!r} is not tracked: this router already tracks "
                f"{MAX_TRACKED_BUDGETS} budgets, so no paid rung may be dialed under it"
            )
        if self.ceiling is None:
            return f"budget {self.budget_id!r}: {spent}, no ceiling declared"
        if self.exhausted:
            return (
                f"budget {self.budget_id!r} exhausted: {self.spent_units:g} of "
                f"{self.ceiling:g} budget units spent over {self.completed} completed "
                f"dispatches — no further paid rung will be dialed under it"
            )
        remaining = self.remaining_units if self.remaining_units is not None else 0.0
        return (
            f"budget {self.budget_id!r}: {self.spent_units:g} of {self.ceiling:g} budget "
            f"units spent over {self.completed} completed dispatches, {remaining:g} remaining"
        )

    def describe(self) -> dict[str, object]:
        return {
            "budget_id": self.budget_id,
            "outcome": self.outcome,
            "budget_units": self.ceiling,
            "spent_units": self.spent_units,
            "remaining_units": self.remaining_units,
            "completed": self.completed,
            "exhausted": self.exhausted,
            "untracked": self.untracked,
            "message": self.message(),
        }


@dataclass
class _Entry:
    """One budget's running total. Mutable and lock-guarded; never handed out."""

    ceiling: float | None = None
    spent: float = 0.0
    reserved: float = 0.0
    completed: int = 0


class Ledger:
    """Cumulative spend per budget id, for one router process.

    In-process by design: a router is the boundary a caller dials, and a ceiling that
    needed a shared store to be enforced would be a ceiling no deployment could enforce
    without one. A horizontally-scaled deployment gets a per-instance bound, which is a
    smaller number than no bound and is stated rather than implied.
    """

    def __init__(self, capacity: int = MAX_TRACKED_BUDGETS) -> None:
        self._capacity = capacity
        self._lock = Lock()
        self._entries: dict[str, _Entry] = {}

    def declare(self, budget_id: str, ceiling: float | None) -> float | None:
        """Record ``ceiling`` against ``budget_id`` and return the one that now binds.

        The tightest ever declared wins, so a later, larger number cannot widen what an
        earlier call already bound. An id that cannot be admitted to a full ledger binds at
        zero — it is not tracked, so it may not spend.
        """
        with self._lock:
            entry = self._entries.get(budget_id)
            if entry is None:
                if len(self._entries) >= self._capacity:
                    return 0.0
                entry = _Entry()
                self._entries[budget_id] = entry
            if ceiling is not None:
                entry.ceiling = ceiling if entry.ceiling is None else min(entry.ceiling, ceiling)
            return entry.ceiling

    def tracked(self, budget_id: str) -> bool:
        """Whether the ledger has room for — and is keeping — this budget."""
        with self._lock:
            return budget_id in self._entries

    def remaining(self, budget_id: str) -> float | None:
        """What is left of the binding ceiling, after spend and outstanding reservations.

        ``None`` when no ceiling was ever declared for this id: an id on its own is a label
        to accumulate under, not a constraint.
        """
        with self._lock:
            entry = self._entries.get(budget_id)
            if entry is None:
                return 0.0
            if entry.ceiling is None:
                return None
            return max(entry.ceiling - entry.spent - entry.reserved, 0.0)

    def reserve(self, budget_id: str, units: float) -> float:
        """Hold ``units`` against the budget for the duration of a dial. Returns what was held.

        Holding the *projection* is what makes the ceiling hold under concurrency: the
        second dispatch reads a remaining figure that already accounts for the first one's
        outstanding call, rather than the figure that was true before it started.
        """
        held = units if math.isfinite(units) and units > 0 else 0.0
        if held:
            with self._lock:
                entry = self._entries.get(budget_id)
                if entry is not None:
                    entry.reserved += held
        return held

    def release(self, budget_id: str, reserved: float) -> None:
        """Give back a reservation whose dial never became a completion."""
        if not reserved:
            return
        with self._lock:
            entry = self._entries.get(budget_id)
            if entry is not None:
                entry.reserved = max(entry.reserved - reserved, 0.0)

    def charge(self, budget_id: str, reserved: float, actual: float) -> None:
        """Replace a reservation with what the call cost, WITHOUT counting a completion.

        This is the rung that was dialed and did not answer. It was contacted, so it may
        well have billed — the same reasoning ``Attempt.dialed`` exists for — and a spend
        the router cannot rule out is charged rather than forgiven, at the projection,
        which is the only figure there is when no response came back.
        """
        with self._lock:
            entry = self._entries.get(budget_id)
            if entry is None:
                return
            entry.reserved = max(entry.reserved - reserved, 0.0)
            if math.isfinite(actual) and actual > 0:
                entry.spent = round(entry.spent + actual, 6)

    def settle(self, budget_id: str, reserved: float, actual: float) -> None:
        """Replace a reservation with what the call actually cost, and count the dispatch."""
        self.charge(budget_id, reserved, actual)
        with self._lock:
            entry = self._entries.get(budget_id)
            if entry is not None:
                entry.completed += 1

    def outcome(self, budget_id: str) -> BudgetOutcome:
        """The budget as it stands — what it has spent, and what it has completed."""
        with self._lock:
            entry = self._entries.get(budget_id)
            if entry is None:
                return BudgetOutcome(
                    budget_id=budget_id,
                    ceiling=0.0,
                    spent_units=0.0,
                    remaining_units=0.0,
                    completed=0,
                    exhausted=True,
                    untracked=True,
                )
            ceiling = entry.ceiling
            spent = entry.spent
            remaining = None if ceiling is None else max(ceiling - spent, 0.0)
            return BudgetOutcome(
                budget_id=budget_id,
                ceiling=ceiling,
                spent_units=spent,
                remaining_units=remaining,
                completed=entry.completed,
                exhausted=ceiling is not None and spent >= ceiling,
            )

    def forget(self, budget_id: str) -> None:
        """Drop a budget's running total. For a caller that is done, and for tests."""
        with self._lock:
            self._entries.pop(budget_id, None)


def take_budget_id(payload: Mapping[str, Any]) -> tuple[dict[str, Any], str | None]:
    """Split ``budget_id`` off the request body.

    Returns a *copy* without the key, for the reason
    :func:`~agora_provider_router.cost.take_ceiling` returns one: an agora extension must
    never be forwarded to an upstream provider that would reject it.
    """
    body = dict(payload)
    if BUDGET_ID_KEY not in body:
        return body, None
    return body, parse_budget_id(body.pop(BUDGET_ID_KEY))


def parse_budget_id(raw: Any) -> str | None:
    """A budget id from a request value. ``None`` passes through; junk raises ``ValueError``.

    Refusing junk rather than ignoring it is :func:`~agora_provider_router.cost.parse_ceiling`'s
    rule: a caller that meant to accumulate against a budget and mistyped the field must not
    be billed as though it had asked for a fresh ceiling.
    """
    if raw is None:
        return None
    if not isinstance(raw, str):
        raise ValueError(f"{BUDGET_ID_KEY} must be a string naming a budget, got {raw!r}")
    value = raw.strip()
    if not value:
        return None
    if len(value) > MAX_BUDGET_ID_LENGTH:
        raise ValueError(
            f"{BUDGET_ID_KEY} must be at most {MAX_BUDGET_ID_LENGTH} characters, got {len(value)}"
        )
    return value
