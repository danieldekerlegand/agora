"""Autonomy posture across an ownership boundary — KCB §4.3, applying koine ADR-0013.

This module is the whole of agora's reading of that section, and it is deliberately small: an
**effect class** (§4.3a), a **posture** as a set of admitted classes (§4.3b), the
**monotone-restrictive intersection** that combines two of them (§4.3c), and the wire spelling
both travel in. What *uses* it lives elsewhere — :mod:`agora_trainer.manifest` declares the
`finetune` capability's class, :mod:`agora_trainer.app` reads the operand off a dispatch, and
:mod:`agora_trainer.bridge` is the caller half that refuses before dialling.

## Why koine has this at all, in one paragraph

A posture gates two things: **spend** and **irreversibility**. Spend was fully expressed and
enforced across an ownership boundary long before §4.3 — KCB §5 grants, the ``budget_units``
ceiling, KFT §7's admission-time estimate. Irreversibility was expressed **nowhere**: no field on
any capability or port in any of the six specs said what an invocation does that its caller cannot
undo. So a caller's posture across a boundary was not *weak*, it was **inapplicable** — there was
nothing on the wire for it to read. §4.3a mints that missing operand and nothing else.

## The four rules this module implements, quoted rather than paraphrased

1. **§4.3a — an absent class reads `unknown`, never harmless.** *"`unknown` is a class like any
   other and is admitted only where a posture names it explicitly … a default that reads as benign
   converts a missing declaration into a silent grant, and here it would convert it into a silent
   grant of permanence."* Here an undeclared class is :data:`UNKNOWN` (``None``), and
   :meth:`Posture.admits_class` answers ``False`` for it. §4.3b's operand shape states no spelling
   for naming `unknown` in an ``admits`` set, so this build cannot name it and therefore never
   admits it — which is the fail-safe half of the rule, implemented exactly, with the permissive
   half left unbuilt rather than invented here (ADR-0001 puts contract text in koine).

2. **§4.3b — a posture is a set, and there is NO total order over classes.** *"The two axes are
   independent, so two postures may each be stricter than the other on a different axis and
   neither is 'higher'. Ranking classes on a single ladder would silently discard one of two
   ordinary rules (AP-4)."* So :class:`Posture` is a frozenset and the only operations on it are
   membership and intersection. There is no ``<``, no rung name, and no ordering anywhere in this
   file — deliberately, because supplying one is the defect AP-4 records.

3. **§4.3c — monotone-restrictive intersection.** *"The effective posture of a dispatch is the
   intersection of the two, and each side enforces its own half against its own gates … A
   declaration a peer presents can only ever cause the reader to do less."* :func:`intersect` is
   that rule, and :data:`UNDECLARED` (``None``) is its identity element: a party that declares no
   posture removes no autonomy, so intersecting with it changes nothing. That is also what makes
   §4.3b's compatibility promise hold byte for byte — *"a dispatch carrying no `posture` operand
   gates on nothing and is served exactly as it was at 0.4.7"* — because with both sides
   undeclared, which is the shipped default, this module decides nothing at all.

4. **§4.3d — an unadmitted effect is a REFUSAL.** Never a silent proceed and never a silent
   substitution of a lesser effect. The refusal itself is :func:`refusal`, in KFT §8.1's graded
   vocabulary, because §4.3h says so: *"A posture refusal on a KFT job is `refused-policy` in KFT
   §8.1's table."*

## What a declaration is worth, stated plainly (§4.3i)

A declared class is an **assertion by its declarant** and no mechanism here verifies it. This is
not a security control and must not be read as one. What separates it from an advisory hint is
that silence costs the *declarant* — absent reads `unknown`, and `unknown` is not admitted, so a
participant that declines to classify loses the traffic.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from .validate import Problem

#: The KCB §4.3a ``reversibility`` axis, in the spec's own order: changes no state that outlives
#: the invocation; changes state inside the callee's own authority domain and the callee offers an
#: inverse reachable on this bus; has no inverse on this bus, by anyone. **Not a ladder** — the
#: order is the spec's presentation order and nothing in this module compares two values.
REVERSIBILITY: tuple[str, ...] = ("none", "local", "irreversible")

#: The KCB §4.3a ``visibility`` axis: observable only inside the callee's authority domain, or
#: observable outside it once made (publication, egress across an authority boundary, a dispatch
#: to a third participant, or an act with a referent off the fabric entirely).
VISIBILITY: tuple[str, ...] = ("internal", "external")

#: The separator between the two axes in the compact wire spelling (see :meth:`EffectClass.token`).
_AXIS_SEPARATOR = "/"

#: Where the KCB §4.3b posture operand rides on this build's HTTP surface. A header, for the two
#: reasons the §7 ceiling rides ``X-Agora-Budget-Units``: the ratified `finetune-job.schema.json`
#: closes the manifest (``additionalProperties: false``), so nothing new fits in the body; and an
#: operand is a property of the **verb**, not of what is being asked for. **Absent and empty are
#: different claims** — absent declares nothing and gates on nothing (§4.3b), while a present
#: header declares a set, possibly the empty one, which admits nothing unattended.
POSTURE_HEADER = "X-Agora-Posture"


@dataclass(frozen=True)
class EffectClass:
    """One KCB §4.3a effect class — ``reversibility`` × ``visibility``.

    Frozen and hashable because §4.3b's ``admits`` is a **set** of these and set membership is
    the only question ever asked of one. ``note`` is §4.3a's OPTIONAL informative field and is
    excluded from equality and hashing: two participants that classify the same way but word
    their notes differently declare the *same* class, and a posture that admits one admits both.
    """

    reversibility: str
    visibility: str
    #: §4.3a's optional, informative ``note``. Never read by a gate — see the class docstring.
    note: str = ""

    def __hash__(self) -> int:
        return hash((self.reversibility, self.visibility))

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, EffectClass):
            return NotImplemented
        return (self.reversibility, self.visibility) == (other.reversibility, other.visibility)

    @property
    def valid(self) -> bool:
        """True when both axes carry a value KCB §4.3a's table defines."""
        return self.reversibility in REVERSIBILITY and self.visibility in VISIBILITY

    def token(self) -> str:
        """The compact ``reversibility/visibility`` spelling used in headers and messages."""
        return f"{self.reversibility}{_AXIS_SEPARATOR}{self.visibility}"

    def describe(self) -> dict[str, Any]:
        """The §4.3a wire object, as it rides a capability in the KCB §2 manifest."""
        entry: dict[str, Any] = {
            "reversibility": self.reversibility,
            "visibility": self.visibility,
        }
        if self.note:
            entry["note"] = self.note
        return entry

    def __str__(self) -> str:
        return self.token()


#: An **undeclared** effect class. §4.3a: *"An absent `effect` reads as `unknown`, never as
#: harmless."* Spelled as ``None`` rather than as a sentinel class so it cannot accidentally be
#: put in an ``admits`` set — this build has no spelling for admitting it (see the module
#: docstring, rule 1), so it is never admitted where a posture gates on class.
UNKNOWN: EffectClass | None = None


@dataclass(frozen=True)
class Posture:
    """A KCB §4.3b posture — the set of effect classes its declarant allows to proceed
    **without a person**.

    Named by what it GUARANTEES. There are no rung names here and there will not be: *"koine
    adopts no rung names — no `autonomous`, no `plan-first`, no `ask-first`. A product's ladder is
    a projection onto these classes."* An empty ``admits`` is a real, declarable posture — it
    admits nothing unattended — and is what a peer that declares an unreadable operand is held to.
    """

    admits: frozenset[EffectClass]

    @classmethod
    def of(cls, classes: Iterable[EffectClass]) -> Posture:
        """A posture admitting exactly ``classes``."""
        return cls(admits=frozenset(classes))

    def admits_class(self, effect: EffectClass | None) -> bool:
        """True when ``effect`` may proceed unattended under this posture (§4.3a/§4.3d).

        ``None`` — an undeclared class — is **never** admitted: *"An undeclared class is not
        admitted wherever a posture gates on class."*
        """
        return effect is not None and effect in self.admits

    def tokens(self) -> list[str]:
        """The admitted classes in a stable order, for messages and headers."""
        return sorted(effect.token() for effect in self.admits)

    def describe(self) -> dict[str, Any]:
        """The §4.3b operand object — ``{"admits": [{reversibility, visibility}, …]}``."""
        return {
            "admits": [
                {"reversibility": effect.reversibility, "visibility": effect.visibility}
                for effect in sorted(self.admits, key=lambda e: e.token())
            ]
        }

    def __str__(self) -> str:
        return "{" + ", ".join(self.tokens()) + "}"


#: A party that declared **no** posture. Not the same as an empty :class:`Posture`: an empty one
#: admits nothing, this one restricts nothing. §4.3c makes a posture *only* able to remove
#: autonomy, so the absence of one removes none — which is why this is :func:`intersect`'s
#: identity element and why the shipped default (both sides undeclared) decides nothing.
UNDECLARED: Posture | None = None


def intersect(caller: Posture | None, callee: Posture | None) -> Posture | None:
    """The **effective posture** of a dispatch — KCB §4.3c, the load-bearing rule.

    *"The caller's posture bounds what the caller will dispatch. The callee's posture bounds what
    the callee will execute. The effective posture of a dispatch is the intersection of the two,
    and each side enforces its own half against its own gates. No posture presented by a peer may
    widen any gate."*

    Which is why this is set intersection and not a negotiation: **the restriction wins, always**,
    because neither side is asked to honour the other's declaration — each reads it and withholds.
    There is no arbitration, no third party, and nothing here for a peer to lie its way into more
    autonomy with; a declaration a peer presents can only ever make the reader do less.

    ``None`` on either side is the identity (see :data:`UNDECLARED`), so an undeclared peer never
    narrows and never widens.
    """
    if caller is None:
        return callee
    if callee is None:
        return caller
    return Posture(admits=caller.admits & callee.admits)


def parse_class(token: str) -> EffectClass | None:
    """Read one compact ``reversibility/visibility`` token, or ``None`` if it is not one.

    Unreadable is **not** permissive: a caller of this function drops what it cannot read, and
    dropping an admitted class can only ever make a posture narrower (§4.3c), so a garbled operand
    fails closed by construction rather than by a special case.
    """
    reversibility, separator, visibility = token.strip().partition(_AXIS_SEPARATOR)
    if not separator:
        return None
    effect = EffectClass(reversibility.strip(), visibility.strip())
    return effect if effect.valid else None


def parse_posture(raw: str | None) -> Posture | None:
    """Read a posture operand off the wire — the header/env spelling of §4.3b's ``admits`` set.

    ``None`` (the operand is absent) is :data:`UNDECLARED` — *"a dispatch carrying no `posture`
    operand gates on nothing and is served exactly as it was at 0.4.7"*. A **present** operand
    always yields a :class:`Posture`, even when nothing in it could be read: a peer that declared
    something unreadable declared *something*, and reading that as "declared nothing" would let a
    typo widen a gate, which is the one thing §4.3c forbids outright.

    The spelling is a comma-separated list of ``reversibility/visibility`` tokens, e.g.
    ``none/internal, local/internal``. It is agora's transport spelling of §4.3b's operand, not a
    koine coinage — the classes and the axes are koine's, the punctuation is this build's, exactly
    as the §7 ceiling rides ``X-Agora-Budget-Units`` rather than a shape KCB spells.
    """
    if raw is None:
        return UNDECLARED
    parsed = (parse_class(token) for token in raw.split(",") if token.strip())
    return Posture.of(effect for effect in parsed if effect is not None)


#: The KFT §8.1 grade a posture refusal carries. **Not a new code** — §4.3h: *"A posture refusal
#: on a KFT job is `refused-policy` in KFT §8.1's table"*, whose row reads *"a normative gate
#: refused it here"* and whose re-route column reads *"only where the same gate would pass"*.
REFUSAL_GRADE = "refused-policy"

#: The §8.1 problem code for a class the effective posture does not admit. The gate is named by
#: the message (KCB §4.3), which §4.3h requires: *"It MUST name which gate refused — this section
#: — and which class was not admitted."*
PROBLEM_CODE = "posture-not-admitted"


def problem(
    *,
    effect: EffectClass | None,
    effective: Posture,
    capability: str,
    path: str,
    where: str,
) -> Problem:
    """The one structured problem a posture refusal carries — §4.3h's required content.

    It names **which gate refused** (KCB §4.3, in the message), **which class was not admitted**
    (the declared one, or `unknown` where the peer declared none), and nothing behind the class:
    *"It MUST NOT disclose the contents behind the class. Naming the class is enough"* — the same
    rule KFT §8.1 states for a `local-only` corpus.
    """
    named = (
        effect.token()
        if effect is not None
        else "unknown (it declares none, and KCB §4.3a reads an absent class as unknown, "
        "never as harmless)"
    )
    return Problem(
        code=PROBLEM_CODE,
        path=path,
        message=(
            f"{where}: the `{capability}` capability's declared effect class is {named}, and the "
            f"effective posture of this dispatch admits {effective} (KCB §4.3c — the intersection "
            "of the caller's and the callee's, the restriction always winning). KCB §4.3d makes "
            "an unadmitted class a REFUSAL, never a silent proceed and never a silent "
            "substitution of a lesser effect; graded `refused-policy` per §4.3h over KFT §8.1. "
            "No route is offered: a route MUST NOT breach the gate it just enforced"
        ),
    )


def refusal(
    *,
    effect: EffectClass | None,
    effective: Posture,
    capability: str,
    path: str,
    where: str,
) -> dict[str, Any]:
    """The §4.3h refusal report for a class the effective posture does not admit.

    Three things it says, and one it does not:

    * **which gate refused** — KCB §4.3, named in the message;
    * **which class was not admitted** — the declared class, or `unknown` where the peer declared
      none (§4.3a);
    * **what the refuser can offer** — the effective posture's admitted set, which is a
      declaration both sides already hold, so naming it discloses nothing.

    What it does not say is anything *behind* the class: *"It MUST NOT disclose the contents
    behind the class. Naming the class is enough"* — the same rule KFT §8.1 states for a
    `local-only` corpus.

    ``route_to`` is **empty, and empty is the point**. KFT §8.1's standing rule is *"a route MUST
    NOT breach the gate it just enforced"*, and §4.3h reads it over posture without amendment: a
    `route_to[]` naming a provider whose posture is **wider** than the one that just refused
    converts a correct refusal into the breach it prevented. This build indexes no peer's posture,
    so it can name no provider it has checked — and an empty route is a truthful answer where a
    wrong one is worse than none.
    """
    return {
        "ok": False,
        "status": "refused",
        "code": REFUSAL_GRADE,
        "route_to": [],
        "posture": {
            "effective": effective.describe(),
            "not_admitted": None if effect is None else effect.describe(),
        },
        "problems": [
            problem(
                effect=effect,
                effective=effective,
                capability=capability,
                path=path,
                where=where,
            ).describe()
        ],
    }
