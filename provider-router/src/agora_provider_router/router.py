"""The router: walk the ladder, dispatch to the first rung that answers, always complete.

**The invariant.** :meth:`Router.complete` does not raise *on runtime state*. Every rung
that is unconfigured, unreachable, over budget, or errors is recorded as an attempt and the
walk continues; the placeholder is terminal, offline and free, so the walk always terminates
in a response. With no keys and no local servers every modality resolves to the placeholder
and nothing spends — the ZERO-SPEND guarantee, asserted in ``tests/test_zero_spend.py``. The
only ``ValueError`` it raises is for a malformed *request* (an unknown modality, an
unreadable ``budget_units``), which is a caller bug rather than a state to fall down from.

**The budget.** A request may carry a ``budget_units`` ceiling (KCB §5). Each rung is priced
before it is dialed (:mod:`agora_provider_router.cost`); one that would exceed the ceiling is
refused *without being contacted* and the walk falls through to a cheaper — ultimately
zero-cost — rung. A ceiling of ``0`` therefore cannot spend at all, and no paid tier is ever
so much as connected to.

**The budget across calls.** That bounds one request. A request that *also* carries a
``budget_id`` has its ceiling enforced against the running total of every dispatch sharing
that id, whichever provider served them (:mod:`agora_provider_router.budget`) — which is
what KCB §5's "a cross-participant chain … cannot exceed the caller's authorized spend"
asks for, and what no single consumer can do for itself. Each rung is then priced against
what is *left*, and once nothing is left the paid rungs are refused undialed and the walk
completes on the free tier. Exhaustion is reported, not raised: the routing report carries
a ``budget`` block naming what was spent and how many dispatches completed under it.

**The tier set.** The budget bounds what a request may *spend*; it says nothing about where
the computation happens. A request may therefore also declare ``accept_tiers`` — the tiers it
will be served from — and the ladder selects only within it
(:func:`~agora_provider_router.ladder.parse_accept_tiers`). This is the per-request half of a
setting that was otherwise process-wide: ``AGORA_PREFER_LOCAL`` and ``AGORA_<MODALITY>_LADDER``
configure a deployment, and a caller holding restricted data needs to say "not this one call".
It composes with the ceiling by intersection — both are honoured, the tighter wins — and when
the intersection is empty the request is REFUSED (:class:`TierRefusal`) rather than quietly
downgraded to a hosted rung or answered by the placeholder. That refusal is the single
exception to the invariant above, and it is deliberate: see :class:`TierRefusal`.

**Streaming.** :meth:`Router.open_stream` is the same walk with a different delivery shape:
one ``_begin``/``_rungs`` pair resolves the ladder and applies the ceiling for both, so a
streamed request is routed by exactly the ladder a whole-body one is. What it adds is that a
rung gets two chances before it counts as unanswered — the stream, then the whole body on that
same rung, re-emitted as a single chunk — and that the walk finishes *before* the response
begins, since a ``200 text/event-stream`` already sent cannot fall through
(:mod:`agora_provider_router.streaming`).

Dispatch is one code path for all four tiers because every dialable backend speaks the
OpenAI wire format (see :mod:`agora_provider_router.backends`). Transport is injected, so
tests exercise fallthrough without a network and without patching internals — and so the
optional LiteLLM adapter (:mod:`agora_provider_router.litellm_dispatch`, off unless
``AGORA_LITELLM`` is set) is a *transport*, not a fork in this module. It can add rungs the
router could not dial before; it cannot reorder the ladder, relax a ceiling, or displace the
placeholder, because none of those live below the transport boundary.
"""

from __future__ import annotations

import logging
from collections.abc import (
    AsyncGenerator,
    AsyncIterator,
    Awaitable,
    Callable,
    Iterator,
    Mapping,
    Sequence,
)
from dataclasses import dataclass, field
from typing import Any

import httpx

from .backends import (
    Backend,
    Rank,
    TierResolution,
    dispatch_headers,
    dispatch_url,
    placeholder_backend,
    resolve_tier,
)
from .budget import BudgetOutcome, Ledger, take_budget_id
from .config import RouterConfig
from .cost import Cost, meter, project, refusal, settle, take_ceiling, within
from .ladder import (
    MODALITIES,
    PLACEHOLDER,
    honoured_tiers,
    parse_accept_tiers,
    safe_resolve,
    take_accept_tiers,
)
from .litellm_dispatch import enabled as litellm_enabled
from .litellm_dispatch import transport as litellm_transport
from .placeholder import complete as placeholder_complete
from .streaming import (
    BUDGET_EXHAUSTED,
    CLIENT_GONE,
    STREAM_KEY,
    Delivered,
    StreamMode,
    StreamOutcome,
    StreamTransport,
    availability,
    close_stream,
    done,
    event,
    http_stream_transport,
    named_event,
    report_chunk,
    single_chunk,
    stop_chunk,
    without_stream,
)

logger = logging.getLogger(__name__)

#: An injected transport: dial ``backend`` with ``payload``, return the decoded response.
#: Raising is how it reports "this rung did not answer" — the router falls through. So is
#: returning anything that is not a JSON object: an answer the ladder cannot read is an
#: answer it did not get (:func:`_malformed`).
Transport = Callable[[Backend, dict[str, Any]], Awaitable[dict[str, Any]]]

#: Seconds a single rung gets before it counts as unavailable. A slow paid tier must not
#: hold a request hostage when a free one is one rung down.
DEFAULT_TIMEOUT = 30.0


@dataclass(frozen=True)
class Attempt:
    """One rung the router tried, and what came back.

    ``dialed`` separates the two ways a rung can fail: it was contacted and did not answer,
    or it was refused on price and never contacted at all. A budget audit needs to tell
    those apart — only the first could have spent anything.
    """

    tier: str
    provider: str
    ok: bool
    reason: str | None = None
    dialed: bool = True
    projected: Cost | None = None

    def describe(self) -> dict[str, object]:
        entry: dict[str, object] = {
            "tier": self.tier,
            "provider": self.provider,
            "ok": self.ok,
            "dialed": self.dialed,
        }
        if self.reason:
            entry["reason"] = self.reason
        if self.projected is not None:
            entry["projected"] = self.projected.describe()
        return entry


@dataclass(frozen=True)
class Completion:
    """A completed request: the response, the routing story, and what it cost."""

    modality: str
    backend: Backend
    response: dict[str, Any]
    projected: Cost
    actual: Cost
    budget_units: float | None = None
    attempts: list[Attempt] = field(default_factory=list)
    #: The running total this dispatch spent against, when the caller named one. ``None``
    #: for a request that declared no ``budget_id`` — which is every request that predates
    #: the ledger, so the report is unchanged for them.
    budget: BudgetOutcome | None = None
    #: How the response was delivered, when it was streamed. ``None`` for a whole-body
    #: request — which is every request that predates SSE, so their report is unchanged.
    stream: StreamOutcome | None = None
    #: The tier set the request declared it would accept, when it declared one. ``None``
    #: for a request that named none — which is every request that predates the operand.
    accept_tiers: tuple[str, ...] | None = None

    @property
    def tier(self) -> str:
        return self.backend.tier

    def routing(self) -> dict[str, object]:
        """The out-of-band routing report attached to every response."""
        report: dict[str, object] = {
            "modality": self.modality,
            "tier": self.backend.tier,
            "provider": self.backend.provider,
            "model": self.backend.model,
            "attempts": [a.describe() for a in self.attempts],
            "cost": self.cost(),
        }
        if self.accept_tiers is not None:
            # Beside ``tier``, because the pair is the audit: an auditor reading "this
            # answered on mlx" needs "and the caller would have taken nothing else".
            report["accept_tiers"] = list(self.accept_tiers)
        if self.budget is not None:
            report["budget"] = self.budget.describe()
        if self.stream is not None:
            report["stream"] = self.stream.describe()
        return report

    def cost(self) -> dict[str, object]:
        """Projected vs actual spend, in KCB budget units (KCB §3: surface it to the caller)."""
        return {
            "currency": "budget_units",
            "budget_units": self.budget_units,
            "projected_units": self.projected.units,
            "actual_units": self.actual.units,
            "projected": self.projected.describe(),
            "actual": self.actual.describe(),
        }


class TierRefusal(RuntimeError):
    """A request declared a tier set this host cannot serve it from.

    **The one exception to the always-completes invariant, and it is the point.** Every
    other ladder outcome falls through to the placeholder, because a caller that asked for
    an answer would rather have a deterministic stand-in than an error. A caller that
    declared ``accept_tiers`` asked for something else: an answer from a *named* set of
    rungs. Handing it the placeholder would be answering a question it did not ask, and
    handing it a hosted rung would be the boundary crossing it declared against — so the
    honest outcome is a refusal that names the set it declared and what this host has.

    Raised rather than reported, for the same reason ``ValueError`` is: there is no
    completion to hang a report off. The caller gets the numbers anyway —
    :meth:`describe` carries the declared set, every tier's configured status, and the
    attempt log, so "why not" is answerable without a second request to ``/doctor``.
    """

    def __init__(
        self,
        modality: str,
        declared: tuple[str, ...],
        resolutions: Sequence[TierResolution],
        attempts: Sequence[Attempt],
    ) -> None:
        self.modality = modality
        self.declared = tuple(declared)
        #: Every tier of this modality's ladder and how this host resolved it — the "what is
        #: configured" half. Taken from the walk's own resolutions rather than re-resolved,
        #: so the refusal describes the ladder the request actually walked.
        self.resolutions = list(resolutions)
        self.attempts = list(attempts)
        super().__init__(self.message())

    @property
    def configured(self) -> tuple[str, ...]:
        """The tiers this host could have served the modality from, in ladder order."""
        return tuple(r.tier for r in self.resolutions if r.status == "ready")

    def message(self) -> str:
        """The refusal in one sentence, with both sets in it.

        Same rule as :meth:`~agora_provider_router.budget.BudgetOutcome.message`: a refusal
        that does not name the figures it refused on sends an operator nowhere.
        """
        declared = ", ".join(self.declared)
        have = ", ".join(f"{r.tier} ({r.status})" for r in self.resolutions) or "no tiers at all"
        return (
            f"no {self.modality} rung is available within the tier set this request declared "
            f"({declared}): this host has {have}. Refused rather than served by a tier the "
            f"request did not accept — a zero budget would have landed on the placeholder, "
            f"which is a stand-in and not a privacy control."
        )

    def describe(self) -> dict[str, object]:
        return {
            "refusal": "accept_tiers",
            "modality": self.modality,
            "accept_tiers": list(self.declared),
            "configured": [r.describe() for r in self.resolutions],
            "ready": list(self.configured),
            "attempts": [a.describe() for a in self.attempts],
            "message": self.message(),
        }


async def http_transport(backend: Backend, payload: dict[str, Any]) -> dict[str, Any]:
    """The real transport: POST the OpenAI-shaped payload at the backend's endpoint.

    The endpoint comes from :func:`~agora_provider_router.backends.dispatch_url`, which
    refuses an address nobody configured rather than reaching for a default one — a local
    rung that got this far without an operator's base URL raises here, and raising is just
    "the next rung, please". The headers come from
    :func:`~agora_provider_router.backends.dispatch_headers`, which carries a credential
    when one was configured — for a local rung as much as a paid one — and fabricates none
    when it was not.
    """
    url = dispatch_url(backend)
    headers = dispatch_headers(backend)
    async with httpx.AsyncClient(timeout=DEFAULT_TIMEOUT) as client:
        response = await client.post(url, json=payload, headers=headers)
        response.raise_for_status()
        decoded: dict[str, Any] = response.json()
        return decoded


def default_transport(config: RouterConfig) -> Transport:
    """The transport a router uses when none is injected.

    Plain HTTP, unless the LiteLLM dispatch adapter is switched on — in which case the
    native-wire paid vendors it covers go through LiteLLM and every other rung still takes
    the direct POST (:mod:`agora_provider_router.litellm_dispatch`). Choosing here rather
    than inside the dispatch loop keeps the loop one code path: the ladder, the ceiling and
    the placeholder do not know which vendor adapters happen to be installed.
    """
    if litellm_enabled(config.env):
        return litellm_transport(http_transport, timeout=DEFAULT_TIMEOUT)
    return http_transport


def default_stream_transport(config: RouterConfig) -> StreamTransport:
    """The streaming transport a router uses when none is injected.

    Plain SSE over HTTP, for every rung whose wire it can speak — which is the OpenAI-wire
    paid vendors and both local tiers, since mlx-serve and Ollama serve OpenAI SSE natively.
    The borrowed adapter is deliberately *not* wrapped here: a native-wire vendor dialed
    through LiteLLM refuses the stream before a socket is opened
    (:func:`~agora_provider_router.streaming.streamable`) and answers through the whole-body
    fallback instead, which is that rung honestly reporting what it can do rather than this
    module guessing at a library's streaming surface.
    """
    return http_stream_transport


@dataclass
class _Walk:
    """One ladder walk in progress: the request as resolved, and what has been tried.

    Shared by :meth:`Router.complete` and :meth:`Router.open_stream` so that tier selection,
    the tightest-ceiling rule and the attempt log are one piece of code rather than two that
    drift — a streamed request is routed by exactly the ladder a whole-body one is.
    """

    modality: str
    payload: dict[str, Any]
    declared: float | None
    budget: str | None
    ceiling: float | None
    resolutions: list[TierResolution]
    #: The tiers this request will accept, or ``None`` for "any". A constraint, not an
    #: order: ``resolutions`` still decides which acceptable rung is tried first.
    accept: tuple[str, ...] | None = None
    attempts: list[Attempt] = field(default_factory=list)


class Router:
    """Ladder resolution + dispatch over one configuration snapshot."""

    def __init__(
        self,
        config: RouterConfig,
        transport: Transport | None = None,
        ledger: Ledger | None = None,
        stream_transport: StreamTransport | None = None,
    ) -> None:
        self.config = config
        self._transport = transport or default_transport(config)
        #: The streaming half. Injected separately from ``transport`` because the two are
        #: different capabilities of the same rung: a backend can answer whole bodies and
        #: refuse to stream, and the router has to be able to exercise both in a test.
        self._stream_transport = stream_transport or default_stream_transport(config)
        #: Cumulative spend per declared ``budget_id``. Owned by the router because the
        #: router is the only thing that sees every paid call across providers; injectable
        #: so a test can start from an empty one rather than from the process's history.
        self.ledger = ledger if ledger is not None else Ledger()

    # --- resolution -------------------------------------------------------------

    def resolutions(
        self, modality: str, rank: Rank | None = None
    ) -> tuple[list[TierResolution], str | None]:
        """Every configured rung for ``modality`` in order, plus any ladder-config error.

        The placeholder is appended unconditionally, so the list is never empty and its
        last entry is always ``ready``. ``rank`` is the cost function used to choose among
        equally-usable paid vendors; see :meth:`complete`.
        """
        tiers, error = safe_resolve(modality, self.config.env)
        resolved = [resolve_tier(tier, modality, self.config, rank) for tier in tiers]
        resolved.append(
            TierResolution(tier=PLACEHOLDER, status="ready", backend=placeholder_backend(modality))
        )
        return resolved, error

    def resolve(self, modality: str) -> Backend:
        """The backend ``modality`` would dial first. Never fails: worst case, placeholder."""
        return self.candidates(modality)[0]

    def candidates(self, modality: str) -> list[Backend]:
        """The ready backends for ``modality``, in ladder order, placeholder last."""
        resolutions, _ = self.resolutions(modality)
        return [r.backend for r in resolutions if r.backend is not None]

    def doctor(self) -> dict[str, Any]:
        """The resolved ladder per modality — what ``/doctor`` reports. Never raises."""
        report: dict[str, Any] = {}
        for modality in MODALITIES:
            resolutions, error = self.resolutions(modality)
            described = [r.describe() for r in resolutions]
            entry: dict[str, Any] = {
                "ladder": [r.tier for r in resolutions],
                "tiers": described,
                "resolves_to": self.resolve(modality).describe(),
                # Per *ready* tier, how a stream on it would be produced — the host-specific
                # half of the manifest's declaration. The card says the capability may
                # stream; this says which of this deployment's rungs would relay chunks,
                # which would be re-emitted from a whole body, and which is the floor.
                "streaming": availability(
                    modality, [r.backend for r in resolutions if r.backend is not None]
                ),
                # …and the other host-specific half: which tier sets a request may declare
                # and be served from here (:class:`TierRefusal` is what a declaration
                # outside this gets). The card says the operand exists; this says whether
                # *this* deployment can honour a given declaration, which is the question
                # a caller holding restricted data has to answer before it dials.
                "accept_tiers": honoured_tiers(described),
            }
            if error:
                entry["error"] = error
            report[modality] = entry
        return report

    # --- dispatch ---------------------------------------------------------------

    async def complete(
        self,
        modality: str,
        payload: dict[str, Any],
        *,
        budget_units: float | None = None,
        budget_id: str | None = None,
        accept_tiers: str | Sequence[str] | None = None,
    ) -> Completion:
        """Dispatch ``payload`` down ``modality``'s ladder, under an optional spend ceiling.

        The ceiling comes from the body's ``budget_units`` key (which is stripped before
        dispatch — it is an agora extension an upstream provider would reject) or, failing
        that, from ``budget_units``, which is how the ``X-Agora-Budget-Units`` header
        reaches here for clients that cannot add body keys. ``budget_id`` travels the same
        two ways and says *which running total* the ceiling bounds
        (:mod:`agora_provider_router.budget`): with one, rungs are priced against what is
        left of the budget across every dispatch that has named it; without one, against
        the ceiling this request declared, exactly as before.

        The ladder order is a *preference* and the ceiling is a *constraint*: rungs are
        tried in ladder order and one that is projected over budget is skipped without
        being dialed. Because the ladder runs expensive → free, the first surviving rung is
        the best one the caller can afford. Where the ladder expresses no preference — two
        usable paid vendors — the cheaper is chosen (KCB §3).

        ``accept_tiers`` narrows the set of tiers the request will be served from — the body's
        ``accept_tiers`` key or the ``X-Agora-Accept-Tiers`` header, read by
        :func:`~agora_provider_router.ladder.parse_accept_tiers`. It composes with the ceiling
        by intersection: a rung must be *both* acceptable and affordable, so the tighter of the
        two decides and neither replaces the other. Where that intersection is empty the walk
        has nowhere to land and :class:`TierRefusal` is raised — see that class for why this is
        the one runtime state the ladder refuses rather than falls through.

        Otherwise does not raise on runtime state; ``ValueError`` means the *request* was
        malformed — and an exhausted budget is emphatically not one. It is an outcome: the walk
        lands on the free tier, answers 200, and reports what was spent.
        """
        walk = self._begin(modality, payload, budget_units, budget_id, accept_tiers)
        for backend, projected in self._rungs(walk):
            if backend.tier == PLACEHOLDER:
                response = placeholder_complete(walk.modality, walk.payload, backend.model)
                walk.attempts.append(Attempt(tier=backend.tier, provider=backend.provider, ok=True))
                return self._completed(walk, backend, response, projected)
            # Held for the duration of the dial, so a second dispatch under the same budget
            # reads a remaining figure that already accounts for this outstanding call.
            reserved = self.ledger.reserve(walk.budget, projected.units) if walk.budget else 0.0
            try:
                response = await self._transport(backend, {"model": backend.model, **walk.payload})
            except Exception as exc:  # noqa: BLE001 — any failure is just the next rung
                if walk.budget:
                    self.ledger.charge(walk.budget, reserved, projected.units)
                reason = _reason(exc, backend)
                # The backend, never the payload or the key: a request body can carry user
                # content and a header can carry a secret.
                logger.warning(
                    "tier %s (%s) unavailable for %s: %s",
                    backend.tier,
                    backend.provider,
                    walk.modality,
                    reason,
                )
                walk.attempts.append(
                    Attempt(
                        tier=backend.tier,
                        provider=backend.provider,
                        ok=False,
                        reason=reason,
                        projected=projected,
                    )
                )
                continue
            malformed = _malformed(response)
            if malformed is not None:
                if walk.budget:
                    self.ledger.charge(walk.budget, reserved, projected.units)
                logger.warning(
                    "tier %s (%s) answered %s for %s",
                    backend.tier,
                    backend.provider,
                    malformed,
                    walk.modality,
                )
                walk.attempts.append(
                    Attempt(
                        tier=backend.tier,
                        provider=backend.provider,
                        ok=False,
                        reason=malformed,
                        projected=projected,
                    )
                )
                continue
            walk.attempts.append(
                Attempt(tier=backend.tier, provider=backend.provider, ok=True, projected=projected)
            )
            return self._completed(walk, backend, response, projected, reserved)
        raise self._unserved(walk)

    # --- the shared walk --------------------------------------------------------

    def _begin(
        self,
        modality: str,
        payload: dict[str, Any],
        budget_units: float | None,
        budget_id: str | None,
        accept_tiers: str | Sequence[str] | None = None,
    ) -> _Walk:
        """Read the request's ceiling, budget and tier set, then resolve the ladder it walks.

        Everything in here is policy both delivery shapes share, which is why it is one
        function: the ceiling a streamed request declares binds exactly as it would on a
        whole-body one, the tier set it declares narrows the same ladder, and the ladder is
        ranked by the same cost function.

        All three operands travel the same two ways and are read by the same rule — a body
        key beats the header form, because a client that could set the key meant to.
        """
        if modality not in MODALITIES:
            raise ValueError(f"unknown modality {modality!r}")
        payload, body_ceiling = take_ceiling(payload)
        payload, body_budget_id = take_budget_id(payload)
        payload, body_accept = take_accept_tiers(payload)
        declared = body_ceiling if body_ceiling is not None else budget_units
        budget = body_budget_id if body_budget_id is not None else budget_id
        accept = body_accept if body_accept is not None else parse_accept_tiers(accept_tiers)
        if budget is None:
            ceiling = declared
        else:
            # The tightest ceiling ever declared for this id binds, and what is left of it
            # after the budget's own history is what this dispatch may spend.
            self.ledger.declare(budget, declared)
            ceiling = self.ledger.remaining(budget)
        env = self.config.env
        body = payload

        def rank(candidate: Backend) -> float:
            return project(modality, candidate.provider, body, env, model=candidate.model).units

        resolutions, _ = self.resolutions(modality, rank if ceiling is not None else None)
        return _Walk(
            modality=modality,
            payload=payload,
            declared=declared,
            budget=budget,
            ceiling=ceiling,
            resolutions=resolutions,
            accept=accept,
        )

    def _rungs(self, walk: _Walk) -> Iterator[tuple[Backend, Cost]]:
        """Each rung that survives configuration and the ceiling, in ladder order.

        The ones that do not are recorded on ``walk.attempts`` as they are passed over —
        unconfigured with ``dialed`` false, over-budget with ``dialed`` false *and* the
        projection that refused them, since a budget audit has to tell "never contacted"
        from "contacted and failed". A rung yielded from here has been priced and may be
        dialed; how it is dialed is the caller's business.

        A declared tier set is applied *first*, ahead of configuration and ahead of price:
        a rung the request will not accept is not this host's to price, and pricing it would
        put a projection for a boundary the caller ruled out into the report. It is still
        recorded, because "passed over, undialed, because you declared local-only" is
        precisely what makes the refusal at the end of the walk legible.
        """
        for resolution in walk.resolutions:
            if walk.accept is not None and resolution.tier not in walk.accept:
                walk.attempts.append(
                    Attempt(
                        tier=resolution.tier,
                        provider=resolution.backend.provider if resolution.backend else "-",
                        ok=False,
                        reason=(
                            f"tier {resolution.tier!r} is outside the tier set this request "
                            f"declared ({', '.join(walk.accept)})"
                        ),
                        dialed=False,
                    )
                )
                continue
            backend = resolution.backend
            if backend is None:
                walk.attempts.append(
                    Attempt(
                        tier=resolution.tier,
                        provider="-",
                        ok=False,
                        reason=resolution.reason or resolution.status,
                        dialed=False,
                    )
                )
                continue
            projected = project(
                walk.modality,
                backend.provider,
                walk.payload,
                self.config.env,
                model=backend.model,
            )
            if not within(projected, walk.ceiling):
                assert walk.ceiling is not None  # noqa: S101 — `within` only refuses under one
                reason = refusal(
                    projected, walk.ceiling, walk.modality, backend.provider, walk.budget
                )
                logger.info(
                    "tier %s (%s) refused for %s: %s",
                    backend.tier,
                    backend.provider,
                    walk.modality,
                    reason,
                )
                walk.attempts.append(
                    Attempt(
                        tier=backend.tier,
                        provider=backend.provider,
                        ok=False,
                        reason=reason,
                        dialed=False,
                        projected=projected,
                    )
                )
                continue
            yield backend, projected

    # --- streaming --------------------------------------------------------------

    async def open_stream(
        self,
        modality: str,
        payload: dict[str, Any],
        *,
        budget_units: float | None = None,
        budget_id: str | None = None,
        accept_tiers: str | Sequence[str] | None = None,
    ) -> StreamSession:
        """Walk the ladder for an opted-in request and hand back the stream, already opened.

        *Opened* means the winning rung has been chosen **and** has produced something — a
        first chunk, or a whole body to re-emit. That matters because an HTTP response's
        status and headers go out before its first byte of body: once the router has started
        answering ``200 text/event-stream`` there is no falling through to a cheaper rung, so
        the fallthrough happens here, before anything is sent.

        Same invariant as :meth:`complete`: it does not raise on runtime state. A rung that
        will not stream is answered whole-body on that same rung and re-emitted as one chunk
        (``mode: "fallback"``); a rung that answers neither way is the next rung; the
        placeholder floor emits its deterministic text as one chunk and is terminal.

        The one exception is the one :meth:`complete` has: a declared ``accept_tiers`` this
        host cannot serve is a :class:`TierRefusal`, raised here — before a byte of
        ``200 text/event-stream`` has gone out, which is the only moment at which a stream can
        still be refused honestly.
        """
        walk = self._begin(modality, without_stream(payload), budget_units, budget_id, accept_tiers)
        for backend, projected in self._rungs(walk):
            if backend.tier == PLACEHOLDER:
                body = placeholder_complete(walk.modality, walk.payload, backend.model)
                walk.attempts.append(Attempt(tier=backend.tier, provider=backend.provider, ok=True))
                return StreamSession(
                    router=self,
                    walk=walk,
                    backend=backend,
                    projected=projected,
                    mode="synthetic",
                    reason=None,
                    opening=[single_chunk(body, backend.model)],
                )
            reserved = self.ledger.reserve(walk.budget, projected.units) if walk.budget else 0.0
            source, first, refused = await self._open(backend, walk)
            if source is not None and first is not None:
                walk.attempts.append(
                    Attempt(
                        tier=backend.tier, provider=backend.provider, ok=True, projected=projected
                    )
                )
                return StreamSession(
                    router=self,
                    walk=walk,
                    backend=backend,
                    projected=projected,
                    mode="native",
                    reason=None,
                    opening=[first],
                    source=source,
                    reserved=reserved,
                )
            logger.info(
                "tier %s (%s) will not stream %s: %s",
                backend.tier,
                backend.provider,
                walk.modality,
                refused,
            )
            whole, failure = await self._whole_body(backend, walk)
            if whole is not None:
                walk.attempts.append(
                    Attempt(
                        tier=backend.tier, provider=backend.provider, ok=True, projected=projected
                    )
                )
                return StreamSession(
                    router=self,
                    walk=walk,
                    backend=backend,
                    projected=projected,
                    mode="fallback",
                    reason=refused,
                    opening=[single_chunk(whole, backend.model)],
                    reserved=reserved,
                )
            if walk.budget:
                self.ledger.charge(walk.budget, reserved, projected.units)
            logger.warning(
                "tier %s (%s) unavailable for %s: %s",
                backend.tier,
                backend.provider,
                walk.modality,
                failure,
            )
            walk.attempts.append(
                Attempt(
                    tier=backend.tier,
                    provider=backend.provider,
                    ok=False,
                    reason=f"{refused}; {failure}",
                    projected=projected,
                )
            )
        raise self._unserved(walk)

    async def _open(
        self, backend: Backend, walk: _Walk
    ) -> tuple[AsyncIterator[dict[str, Any]] | None, dict[str, Any] | None, str]:
        """Try to start a native stream on ``backend``; say why not when it did not start.

        The first chunk is pulled here rather than left to the delivery loop, because that is
        the only moment at which "this rung will not stream" is still a recoverable answer.
        An abandoned source is closed rather than left to a collector.
        """
        try:
            source = self._stream_transport(
                backend, {"model": backend.model, **walk.payload, STREAM_KEY: True}
            )
        except Exception as exc:  # noqa: BLE001 — any failure is just the whole body, then
            return None, None, _reason(exc, backend)
        try:
            first = await anext(source)
        except StopAsyncIteration:
            await close_stream(source)
            return None, None, f"{backend.provider} opened a stream and sent nothing"
        except Exception as exc:  # noqa: BLE001 — any failure is just the whole body, then
            await close_stream(source)
            return None, None, _reason(exc, backend)
        malformed = _malformed(first)
        if malformed is not None:
            await close_stream(source)
            return None, None, malformed
        return source, dict(first), ""

    async def _whole_body(self, backend: Backend, walk: _Walk) -> tuple[dict[str, Any] | None, str]:
        """The non-streaming call on a rung that would not stream. ``None`` means it failed.

        Dialed *without* the opt-in — the flag was stripped in :func:`.without_stream` and is
        only ever re-added by :meth:`_open` — so this is byte for byte the call
        :meth:`complete` would have made, and it is held to the same "a reply that is not a
        JSON object is not a reply" rule.
        """
        try:
            response = await self._transport(backend, {"model": backend.model, **walk.payload})
        except Exception as exc:  # noqa: BLE001 — any failure is just the next rung
            return None, _reason(exc, backend)
        malformed = _malformed(response)
        if malformed is not None:
            return None, malformed
        return response, ""

    def _unserved(self, walk: _Walk) -> Exception:
        """The end of a walk that yielded no rung at all — which only a declaration can cause.

        Without one this is unreachable: ``resolutions`` always ends with the ready
        placeholder, which is free and therefore survives every ceiling (a negative one having
        clamped to zero). With one, the placeholder may be outside the declared set or the
        acceptable rungs may all be unconfigured, and the refusal is the answer.
        """
        if walk.accept is None:
            return AssertionError("the placeholder tier is missing from the ladder")
        return TierRefusal(walk.modality, walk.accept, walk.resolutions, walk.attempts)

    def _completed(
        self,
        walk: _Walk,
        backend: Backend,
        response: dict[str, Any],
        projected: Cost,
        reserved: float = 0.0,
        stream: StreamOutcome | None = None,
        actual: Cost | None = None,
    ) -> Completion:
        """Settle the actual cost against the response and assemble the result.

        ``walk.declared`` is the ceiling *this request* stated, which is what the ``cost``
        block has always reported; when a budget was named, what the ledger now binds and
        what is left of it ride in the ``budget`` block instead. ``stream`` is set only for a
        streamed delivery, and on one the ``response`` settled against is the body the
        delivered chunks add up to — the ledger is charged for what actually arrived.

        ``actual`` is the already-priced cost, which only a stream passes: it is metered from
        what was delivered (:meth:`StreamSession._settle`) rather than settled from the
        request, because a stream that was cut short delivered less than the request asked
        for. Every whole-body call leaves it ``None`` and settles here exactly as before.
        """
        if actual is None:
            actual = settle(
                walk.modality,
                backend.provider,
                walk.payload,
                response,
                self.config.env,
                model=backend.model,
            )
        outcome: BudgetOutcome | None = None
        if walk.budget:
            self.ledger.settle(walk.budget, reserved, actual.units)
            outcome = self.ledger.outcome(walk.budget)
        return Completion(
            modality=walk.modality,
            backend=backend,
            response=response,
            projected=projected,
            actual=actual,
            budget_units=walk.declared,
            attempts=walk.attempts,
            budget=outcome,
            stream=stream,
            accept_tiers=walk.accept,
        )


@dataclass
class StreamSession:
    """An opened stream: the rung that answered, and the events still to be delivered.

    Handed back by :meth:`Router.open_stream` *after* the ladder has settled, so the caller
    can put the tier, provider and model in response headers before the first byte of body
    goes out. What cannot ride a header is the cost, which is not known until the last chunk
    has arrived — so the whole routing report is delivered on the stream instead, as the
    trailing chunk :func:`~agora_provider_router.streaming.report_chunk` builds.
    """

    router: Router
    walk: _Walk
    backend: Backend
    projected: Cost
    mode: StreamMode
    reason: str | None
    #: Chunks already pulled before the response began — the first one of a native stream,
    #: or the single re-emission of a whole body. Always at least one: a session exists only
    #: because a rung produced something.
    opening: list[dict[str, Any]]
    source: AsyncIterator[dict[str, Any]] | None = None
    reserved: float = 0.0
    #: Set when the stream ends, by the same settlement a whole-body response goes through.
    completion: Completion | None = None
    #: What actually went out, accumulated chunk by chunk — what the ledger is charged for
    #: and what the running ceiling check is measured against.
    delivered: Delivered = field(default_factory=Delivered)
    #: Why the stream ended early, when it did: :data:`~agora_provider_router.streaming.
    #: BUDGET_EXHAUSTED` or :data:`~agora_provider_router.streaming.CLIENT_GONE`. ``None``
    #: means it ran to the upstream's own end.
    stop: str | None = None
    #: The sentence behind :attr:`stop` — for a ceiling, the same refusal a whole-body request
    #: would have been given.
    detail: str | None = None
    #: The upstream ran out of chunks of its own accord. Distinguishes "the answer ended" from
    #: "the reader left", which the ledger settles identically but the report must not.
    finished: bool = False
    #: :meth:`aclose` has run. Two callers race for it — see there.
    closed: bool = False

    async def events(self) -> AsyncGenerator[bytes, None]:
        """The SSE body: every chunk, the stop if there was one, the routing report, ``[DONE]``.

        Settlement happens in a ``finally`` and the trailers are emitted after it, which is the
        only ordering that survives a client hanging up: a disconnect closes this generator
        mid-loop, so the ledger must be charged where no further ``yield`` is possible. The
        upstream is closed on the same path rather than left for a collector — see
        :meth:`aclose`, which both this and the response's background task go through.

        The ceiling is checked **before each chunk goes out**, against the cost of delivering
        it (:func:`~agora_provider_router.cost.meter`). A stream that would cross it stops
        there and says so by name rather than simply ceasing to produce text
        (:func:`~agora_provider_router.streaming.stop_chunk`) — silence is indistinguishable
        from a finished answer, which is the failure that shape exists to prevent.
        """
        try:
            for chunk in self.opening:
                self.delivered.add(chunk)
                yield event(chunk)
            if self.source is not None:
                async for chunk in self.source:
                    if _malformed(chunk) is not None:
                        continue
                    crossed = self._crosses_ceiling(chunk)
                    if crossed is not None:
                        self.stop, self.detail = BUDGET_EXHAUSTED, crossed
                        break
                    self.delivered.add(chunk)
                    yield event(chunk)
            self.finished = self.stop is None
        finally:
            await self.aclose()
        completion = self.completion
        assert completion is not None  # noqa: S101 — `aclose` sets it on every path
        if self.stop is not None:
            yield named_event(
                self.stop,
                stop_chunk(completion.response, self.backend.model, self.stop, self.detail or ""),
            )
        yield event(report_chunk(completion.response, self.backend.model, completion.routing()))
        yield done()

    async def aclose(self) -> None:
        """Close the upstream and settle the ledger — once, whoever gets here first.

        Two callers race for this and both must be safe: the ``finally`` in :meth:`events`,
        and the background task the response carries
        (:func:`~agora_provider_router.app._stream`). The second exists because an abandoned
        async generator is finalised whenever the event loop gets around to it, and "whenever"
        is not a guarantee that an upstream provider stopped generating — a leaked stream is a
        call that keeps billing for a response nobody will read. The ASGI server tells us the
        client disconnected; this is the hook that acts on it.
        """
        if self.closed:
            return
        self.closed = True
        if self.source is not None:
            await close_stream(self.source)
        if self.stop is None and not self.finished:
            # Neither the upstream's own end nor a ceiling: the reader went away.
            self.stop, self.detail = CLIENT_GONE, "the client disconnected before the end"
        self.completion = self._settle()

    def _crosses_ceiling(self, chunk: Mapping[str, Any]) -> str | None:
        """The refusal sentence for a chunk that would put this stream over its ceiling.

        ``None`` when it fits, or when no ceiling was declared. ``walk.ceiling`` is the same
        number :meth:`Router._rungs` refused rungs against — the tightest of what this request
        declared and what is left of the budget it named — so the rule that bounds the ladder
        is the rule that bounds the stream, applied to what has actually been delivered.
        """
        if self.walk.ceiling is None:
            return None
        chars, usage = self.delivered.with_(chunk)
        spent = self._meter(chars, usage)
        if within(spent, self.walk.ceiling):
            return None
        return refusal(
            spent, self.walk.ceiling, self.walk.modality, self.backend.provider, self.walk.budget
        )

    def _meter(self, chars: float, usage: dict[str, Any] | None) -> Cost:
        return meter(
            self.walk.modality,
            self.backend.provider,
            self.walk.payload,
            chars,
            usage,
            self.router.config.env,
            model=self.backend.model,
        )

    def _settle(self) -> Completion:
        """Charge the ledger for the chunks that actually arrived, and build the report.

        Priced by :func:`~agora_provider_router.cost.meter` rather than by
        :func:`~agora_provider_router.cost.settle`: the projection a whole-body call falls back
        to is the size the *request* asked for, which is not what a stream that was cut short —
        by a ceiling or by a client hanging up — actually delivered. Where the provider reported
        its own ``usage`` the two agree, because both read it.
        """
        outcome = StreamOutcome(
            mode=self.mode,
            reason=self.reason or None,
            chunks=len(self.delivered.chunks),
            stop=self.stop,
        )
        return self.router._completed(
            self.walk,
            self.backend,
            self.delivered.body(self.backend.model),
            self.projected,
            self.reserved,
            outcome,
            actual=self._meter(self.delivered.chars, self.delivered.usage),
        )


def _reason(exc: Exception, backend: Backend) -> str:
    """A short, secret-free description of why a rung failed.

    A transport error's message can quote the URL it was dialing, and a base URL can carry
    an embedded credential — so the backend's own key is redacted out of it before the
    string reaches a log line or a response body.
    """
    if isinstance(exc, httpx.HTTPStatusError):
        return f"HTTP {exc.response.status_code}"
    reason = f"{type(exc).__name__}: {exc}".strip()
    if backend.api_key is not None:
        secret = backend.api_key.get_secret_value()
        if secret:
            reason = reason.replace(secret, "***")
    return reason


def _malformed(response: Any) -> str | None:
    """Why ``response`` is not an answer, or ``None`` if it is one.

    A rung that replies with something other than a JSON **object** did not answer. Every
    modality's response is read out of an object — ``usage`` for what a text call billed,
    ``data`` for the artifacts an image or music call returned — so a bare array, string or
    number would be settled, relayed and reported as though it were a completion. A local
    backend is the likeliest source (a proxy's error page, a half-implemented ``/v1`` shim
    in front of a model server), which is exactly the tier whose address the operator, not
    a vendor, is responsible for; and the ladder's answer to a rung that did not answer is
    the next rung. Reported like any other failed attempt, with ``dialed`` true — it was
    contacted, so it may well have billed.
    """
    if isinstance(response, Mapping):
        return None
    return f"malformed response: expected a JSON object, got {_json_type(response)}"


def _json_type(value: Any) -> str:
    """The JSON name for what a rung sent back, so both routers can say the same thing."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, (list, tuple)):
        return "array"
    return "a non-JSON value"
