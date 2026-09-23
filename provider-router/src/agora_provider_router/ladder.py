"""The sacred ladder — per-modality tier ordering.

Ported from a pre-existing media-pipeline implementation of the same idea. Two things
carry over verbatim in spirit:

* The order is **configuration, not hardcode**: ``AGORA_<MODALITY>_LADDER`` names a
  comma-separated tier order and ``AGORA_PREFER_LOCAL=1`` fronts the zero-spend tiers.
* The **placeholder is not a ladder token**. It is the unconditional terminal tier every
  modality ends on, so a configured ladder can narrow *which* backends are tried but can
  never break the always-completes contract (:mod:`agora_provider_router.router`).

What changed in the port: upstream the tokens were vendor names (``veo``, ``runway``, …)
because the ladder lived inside each media skill. Here the router *is* the ladder, so the
tokens are the four tiers ADR-0001 names — ``paid`` → ``mlx`` → ``local`` → placeholder —
and the per-modality vendor preference moves into :data:`PAID_PROVIDERS`.

This module also owns the tier vocabulary's *request* side (:func:`parse_accept_tiers`):
a deployment configures the order, and one request may narrow the set it will be served
from. Both halves read the same tokens, which is why they live in one file — and so does
the third, how each is discovered (:func:`accept_declaration` for the manifest,
:func:`honoured_tiers` for ``/doctor``).

Pure stdlib; :func:`resolve_all` never raises, so ``/doctor`` always answers.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

#: The modalities the router ladders. ``speech`` is Analyzer's ``tts`` modality, renamed to
#: match the mlx-serve endpoint vocabulary it shares with ``image``/``music``/``video``.
MODALITIES: tuple[str, ...] = ("text", "image", "speech", "music", "video")

#: Configurable tier tokens, cheapest-last. ``placeholder`` is deliberately absent — see
#: the module docstring.
TIERS: tuple[str, ...] = ("paid", "mlx", "local")

#: The terminal tier. Always appended, never configurable away.
PLACEHOLDER = "placeholder"

#: The zero-spend tiers ``AGORA_PREFER_LOCAL`` moves to the front, in lead order.
LOCAL_TIERS: tuple[str, ...] = ("mlx", "local")

PREFER_LOCAL_ENV = "AGORA_PREFER_LOCAL"

#: modality → default tier order. Cloud-first, matching Analyzer's shipped defaults.
DEFAULT_LADDERS: dict[str, tuple[str, ...]] = dict.fromkeys(MODALITIES, TIERS)

#: modality → the env var naming its ladder override.
LADDER_ENV: dict[str, str] = {m: f"AGORA_{m.upper()}_LADDER" for m in MODALITIES}


def ladder_env_var(modality: str) -> str:
    return LADDER_ENV[modality]


def default_ladder(modality: str) -> tuple[str, ...]:
    return DEFAULT_LADDERS[modality]


#: The env spellings that mean "on". A flag is set by saying one of these and by nothing else:
#: an unset variable, an empty one and ``0`` all read false, so a typo never silently enables.
TRUTHY = ("1", "true", "yes", "on")


def truthy(value: Any) -> bool:
    """Whether an environment value means "on". Shared with ``config.py``, which reads the
    same spellings out of a provider block and had grown its own copy of this."""
    return str(value or "").strip().lower() in TRUTHY


def resolve_ladder(modality: str, env: Mapping[str, str]) -> tuple[str, ...]:
    """The configured tier order for ``modality``, WITHOUT the terminal placeholder.

    Raises ``ValueError`` on an unknown modality or an unknown tier token — the message
    names the offending variable and lists the valid tokens. Duplicates keep their first
    position; ``AGORA_PREFER_LOCAL`` fronting applies on top of either order.
    """
    if modality not in DEFAULT_LADDERS:
        raise ValueError(
            f"unknown ladder modality {modality!r} "
            f"(expected one of {', '.join(sorted(DEFAULT_LADDERS))})"
        )
    default = DEFAULT_LADDERS[modality]
    var = LADDER_ENV[modality]
    raw = str(env.get(var) or "").strip()
    tiers: list[str] = []
    for token in raw.split(","):
        name = token.strip().lower()
        if not name:
            continue
        if name == PLACEHOLDER:
            # Not a rejection: the placeholder is always the last tier anyway, so naming
            # it is redundant rather than wrong. Dropping it keeps the token list honest.
            continue
        if name not in default:
            raise ValueError(
                f"{var}: unknown {modality} tier {name!r} — valid tiers: {', '.join(default)}"
            )
        if name not in tiers:
            tiers.append(name)
    if not tiers:
        tiers = list(default)
    if truthy(env.get(PREFER_LOCAL_ENV)):
        local = [t for t in LOCAL_TIERS if t in tiers]
        tiers = local + [t for t in tiers if t not in local]
    return tuple(tiers)


def safe_resolve(modality: str, env: Mapping[str, str]) -> tuple[tuple[str, ...], str | None]:
    """``(tiers, error)`` — never raises for a known modality.

    A bad ladder variable degrades to the default order (``AGORA_PREFER_LOCAL`` still
    honoured) and returns the rejection string, so the caller can warn loudly. A bad env
    var must never abort a run.
    """
    try:
        return resolve_ladder(modality, env), None
    except ValueError as exc:
        clean = {PREFER_LOCAL_ENV: str(env.get(PREFER_LOCAL_ENV) or "")}
        return resolve_ladder(modality, clean), str(exc)


def resolve_all(env: Mapping[str, str]) -> dict[str, dict[str, Any]]:
    """Every modality's configured ladder for the doctor report. Never raises."""
    report: dict[str, dict[str, Any]] = {}
    for modality, var in LADDER_ENV.items():
        tiers, error = safe_resolve(modality, env)
        entry: dict[str, Any] = {
            "ladder": [*tiers, PLACEHOLDER],
            "source": "env" if str(env.get(var) or "").strip() and error is None else "default",
            "prefer_local": truthy(env.get(PREFER_LOCAL_ENV)),
        }
        if error:
            entry["error"] = error
        report[modality] = entry
    return report


# --- the per-request half ---------------------------------------------------------------
#
# Everything above is a *deployment's* ladder: ``AGORA_<MODALITY>_LADDER`` and
# ``AGORA_PREFER_LOCAL`` are process-wide, so a caller holding restricted data could not say
# "this one request may not leave the host" — the only per-request lever was a zero
# ``budget_units``, which lands on the free PLACEHOLDER rung. That is a coincidence, not a
# contract: a zero budget asks for no spend, and the stand-in text it gets is not an answer
# computed on this machine.
#
# So a request may declare the tier set it will accept, and the ladder selects only within
# it. The declaration is a CONSTRAINT, not a preference: the configured order still decides
# which acceptable rung is tried first, exactly as the ceiling never reorders the ladder
# either. The two compose by intersection and the tighter one wins.

#: The request-body key and header naming the tiers a request will accept.
ACCEPT_TIERS_KEY = "accept_tiers"
ACCEPT_TIERS_HEADER = "X-Agora-Accept-Tiers"

#: The tokens a *request* may name. Unlike :data:`TIERS`, ``placeholder`` is one of them —
#: on the env side naming it is redundant because it is appended anyway, but on the request
#: side it is the whole question: a set that omits it is a caller saying the deterministic
#: stand-in is not an acceptable answer, and that refusing is better than pretending.
ACCEPTABLE_TIERS: tuple[str, ...] = (*TIERS, PLACEHOLDER)

#: Group aliases a declaration may name instead of spelling a set out. One entry, because a
#: group is only worth a name when a caller would otherwise have to know which tiers happen
#: to run on this host: ``local-only`` is "computed on this machine", which is
#: :data:`LOCAL_TIERS` and deliberately NOT the placeholder.
#:
#: It names a **tier**, not a network. A local rung an operator pointed at a non-loopback
#: address is still reached over one (:func:`~agora_provider_router.backends.local_bind`,
#: ``docs/reference/local-backend-posture.md``) — reported on ``/doctor`` and not judged,
#: here as everywhere. That gap between the name and what a KGP §7.2 caller wants is why the
#: whole operand is a finding: ``docs/reference/uncontracted-surfaces.md`` §1.7.
TIER_GROUPS: dict[str, tuple[str, ...]] = {"local-only": LOCAL_TIERS}


def accept_vocabulary() -> str:
    """Every token a declaration may name, for a refusal message."""
    return ", ".join((*ACCEPTABLE_TIERS, *sorted(TIER_GROUPS)))


def parse_accept_tiers(raw: Any) -> tuple[str, ...] | None:
    """The tier set a request declared. ``None`` passes through; junk raises ``ValueError``.

    Spelled as a comma-separated string (the header, and a body key a shell can set) or as a
    list of tokens (a body key a JSON client would rather send). Group aliases expand in
    place. Duplicates keep their first position — the tuple is reported back to the caller,
    so it echoes what was declared, but its ORDER CARRIES NO PREFERENCE: the ladder decides
    that.

    Two refusals, both fail-closed. An unknown token is rejected rather than dropped, or a
    typo would quietly widen the set the request thought it had narrowed. And a declaration
    that names nothing at all — an empty header, ``accept_tiers: ""`` — is an error rather
    than an absent declaration, because the reading that makes it absent is the reading that
    silently removes the constraint.
    """
    if raw is None:
        return None
    if isinstance(raw, str):
        tokens: list[Any] = list(raw.split(","))
    elif isinstance(raw, (list, tuple)):
        tokens = list(raw)
    else:
        raise ValueError(
            f"{ACCEPT_TIERS_KEY} must be a tier name, a comma-separated list of them, "
            f"or an array of them, got {raw!r}"
        )
    accepted: list[str] = []
    for token in tokens:
        if not isinstance(token, str):
            raise ValueError(f"{ACCEPT_TIERS_KEY} must name tiers as strings, got {token!r}")
        name = token.strip().lower()
        if not name:
            continue
        expansion = TIER_GROUPS.get(name)
        if expansion is None:
            if name not in ACCEPTABLE_TIERS:
                raise ValueError(
                    f"{ACCEPT_TIERS_KEY}: unknown tier {name!r} — "
                    f"valid tokens: {accept_vocabulary()}"
                )
            expansion = (name,)
        for tier in expansion:
            if tier not in accepted:
                accepted.append(tier)
    if not accepted:
        raise ValueError(
            f"{ACCEPT_TIERS_KEY} must name at least one tier — valid tokens: "
            f"{accept_vocabulary()}. Omit it entirely to accept every tier."
        )
    return tuple(accepted)


def take_accept_tiers(payload: Mapping[str, Any]) -> tuple[dict[str, Any], tuple[str, ...] | None]:
    """Split :data:`ACCEPT_TIERS_KEY` off the request body.

    Returns a *copy* without the key, for the reason
    :func:`~agora_provider_router.cost.take_ceiling` returns one: an agora extension must
    never be forwarded to an upstream provider that would reject it.
    """
    body = dict(payload)
    if ACCEPT_TIERS_KEY not in body:
        return body, None
    return body, parse_accept_tiers(body.pop(ACCEPT_TIERS_KEY))


# --- the discovery half -----------------------------------------------------------------
#
# An operand nobody can find is an operand nobody uses, and the alternative to finding it
# here is a caller sending ``accept_tiers: ["mlx"]`` at a deployment to see whether it comes
# back 503. The two questions split the way the streaming ones do
# (:func:`~agora_provider_router.streaming.declaration` / ``availability``): the manifest
# declares the operand — the same wherever this router runs, because it describes the
# surface — and ``/doctor`` answers this host's half, which tiers are configured and
# therefore which declarations can be honoured here.

#: What a caveated host is told about the gap between the tier and the network, on the one
#: report where an operator can act on it. ``local-only`` names a TIER; a local rung an
#: operator pointed at a non-loopback address is still reached over a network, so a host in
#: this shape honours the declaration in the tier sense and not in the boundary sense.
OFF_HOST_LOCAL = (
    "a local rung on this host is bound off-box, so a request that declares local-only is "
    "served by a tier that is local in kind and still reached over a network — see "
    "docs/reference/local-backend-posture.md"
)


def accept_declaration() -> dict[str, Any]:
    """What the capability manifest declares about the operand (KCB §2).

    Every key is a fact a client needs *before* it dials: both spellings, every token it may
    name, the group aliases it may name instead, and — the one that is not guessable — that
    a declaration this host cannot serve is REFUSED rather than downgraded. Deployment-
    independent by construction: which of these tokens *this* host can honour is a
    configuration fact, and that is ``/doctor``'s to answer, not the card's.
    """
    return {
        "supported": True,
        "request_key": ACCEPT_TIERS_KEY,
        "header": ACCEPT_TIERS_HEADER,
        "tiers": list(ACCEPTABLE_TIERS),
        "groups": {name: list(tiers) for name, tiers in TIER_GROUPS.items()},
        "unserved": "refused",
    }


def honoured_tiers(tiers: list[dict[str, Any]]) -> dict[str, Any]:
    """The ``/doctor`` report for one modality: which declarations this host can honour.

    Read off the *described* resolutions the same report already publishes, rather than
    re-resolved from the environment — so "which tiers are configured" and "which
    declarations can be honoured" cannot disagree inside one body.

    A tier is honourable when a rung for it resolved; every other acceptable token is named
    too, because a caller needs to know that ``mlx`` is a token this router understands and
    a rung this host has not got. A group is honourable when any of its members is — the
    declaration asks to be served *within* the set, not from all of it.
    """
    ready = [t["tier"] for t in tiers if t.get("status") == "ready"]
    report: dict[str, Any] = {
        "supported": True,
        "honoured": ready,
        "unconfigured": [t for t in ACCEPTABLE_TIERS if t not in ready],
        "groups": {
            name: {
                "tiers": list(members),
                "honoured": any(m in ready for m in members),
                "ready": [m for m in members if m in ready],
            }
            for name, members in TIER_GROUPS.items()
        },
    }
    off_box = {
        t["tier"]: t["bind"]
        for t in tiers
        if t.get("status") == "ready" and t.get("bind") == "remote"
    }
    if off_box:
        report["bind"] = off_box
        report["caveat"] = OFF_HOST_LOCAL
    return report
