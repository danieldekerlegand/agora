# A request declares where it may be computed — `accept_tiers`, and why a zero budget is not it

> **Status:** Current · **Updated:** 2026-09-23 · **Owner:** agora

**Status:** the contract for the per-request tier set on every generation route, on all three
transports.
**Applies to:** `provider-router/src/agora_provider_router/ladder.py` (the vocabulary, the
parser and both declarations) and the ladder walk in `router.py` that enforces it.

**Reads with:** [the local backend posture](local-backend-posture.md), which governs where a
"local" rung actually is — the difference this operand can name and cannot guarantee — and
[the uncontracted-surfaces register](uncontracted-surfaces.md) §1.7, which argues that the
question this answers belongs in koine.

A spend ceiling bounds what a request may **cost**. It says nothing about where the computation
happens. A caller holding restricted data needs the second thing: KGP §7.2 classes a fact
`exportable` or `local-only`, and a `local-only` fact must not cross a boundary — so a consumer
that has classified its content before building a prompt needs a way to say so **on the call**.

Tier preference was otherwise process-wide: `AGORA_PREFER_LOCAL=1` fronts the zero-spend rungs
and `AGORA_<MODALITY>_LADDER` reorders the ladder for the whole service. Both are the operator's
knobs, set once for every caller. This is the per-request half.

## A zero budget is not a privacy control

Before this operand the only per-request lever was `budget_units: 0` (or
`X-Agora-Budget-Units: 0`), which lands on the free **placeholder** rung. That looks like the
answer and is not:

- the placeholder is a *deterministic stand-in*, not a model. It is not "your prompt, computed
  here" — it is text derived from a digest of the request, so a caller that wanted a real answer
  computed on this host gets no answer at all;
- it is a coincidence of *this* gateway's price list. A rung that is free and hosted — a vendor
  trial tier, a free-tier key — satisfies a ceiling of zero and crosses the boundary anyway;
- and it cannot fail. A ceiling always has somewhere to land, so a caller that spelled "may not
  leave the host" as "may not spend" is never told when the host could not honour it.

Expressing a boundary as a budget is a coincidence, not a contract. The two operands are
independent and **both are honoured** — see [Composing with the ceiling](#composing-with-the-ceiling).

## The operand

A set of tiers the request will be served from, in the body or in a header:

```jsonc
{ "model": "…", "messages": [ … ], "accept_tiers": "local-only" }
```

```sh
curl localhost:8000/v1/chat/completions -H 'content-type: application/json' \
  -H 'X-Agora-Accept-Tiers: local-only' \
  -d '{"messages":[{"role":"user","content":"a local-only fact"}],"max_tokens":256}'
```

The body key wins over the header — the same rule `budget_units` and `budget_id` follow — and it
is **stripped before dispatch**, so no upstream provider ever sees an agora extension. A2A
carries no headers, so it reads both spellings out of the message metadata.

| | |
|---|---|
| Body key | `accept_tiers` — a comma-separated string or an array of tokens |
| Header | `X-Agora-Accept-Tiers` — comma-separated |
| Tokens | `paid`, `mlx`, `local`, `placeholder` |
| Group aliases | `local-only` → `mlx`, `local` (**not** the placeholder) |

Three things the parser does on purpose:

- **An unknown token is a `422`, never a dropped one.** A typo that was ignored would silently
  widen the set the request thought it had narrowed.
- **An empty declaration is a `422` too** (`X-Agora-Accept-Tiers:` with nothing after it). The
  reading that makes it absent is the reading that removes the constraint. Omit the operand
  entirely to accept every tier.
- **`placeholder` is nameable here** even though it is not a ladder token on the env side. On the
  request side it is the whole question: a set that omits it is a caller saying the stand-in is
  not an answer, so the walk can genuinely end with nothing — and then it refuses.

The declaration is a **constraint, not a preference**: the configured ladder still decides which
acceptable rung is tried first, exactly as a ceiling never reorders the ladder either.

## The refusal

When no rung inside the declared set is configured on this host, the request is **refused**. Not
downgraded to a hosted rung, and not quietly answered by the placeholder — this is the single
exception to the router's always-completes invariant, and it is the point of the operand.

| Transport | Refusal |
|---|---|
| `POST /v1/*` | **503**, the report under `detail` (a streamed request is refused before the first byte) |
| MCP `tools/call` | an `isError` tool result carrying the report in `_meta` |
| A2A `message/send` | a task in state `rejected` — rejected, not failed: nothing went wrong |

`503` rather than a `4xx`: the request is well formed, and a host that had configured one of the
tiers it named would serve it. What is wrong is this deployment's configuration.

The report names both sets — what was declared, and every tier of this host's ladder with its
status — so "why not" is answerable without a second call:

```jsonc
{
  "refusal": "accept_tiers",
  "modality": "text",
  "accept_tiers": ["mlx", "local"],
  "ready": ["paid", "placeholder"],
  "configured": [ { "tier": "paid", "status": "ready", … }, … ],
  "message": "no text rung is available within the tier set this request declared (mlx, local): this host has paid (ready), mlx (unconfigured), local (unconfigured), placeholder (ready). Refused rather than served by a tier the request did not accept — a zero budget would have landed on the placeholder, which is a stand-in and not a privacy control."
}
```

## Composing with the ceiling

They compose by **intersection**: a rung must be both acceptable and affordable, and the tighter
of the two wins. Neither replaces the other.

| Declared | Ceiling | What happens |
|---|---|---|
| — | — | the whole ladder, in order |
| — | `0` | paid rungs refused undialed; the placeholder answers |
| `local-only` | — | mlx, then local; price is not consulted inside the set |
| `local-only` | `0` | the same — the local rungs are free, so the ceiling binds nothing |
| `paid,mlx` | tight | paid is refused **undialed** on price, the walk continues to mlx |
| `paid` | `0` | **refused** — the intersection is empty, and the free placeholder is outside the set |

That last row is the one that matters: a caller may not declare a set and then be silently given
the floor because the floor was free.

## Finding out before you ask

The two questions are declared in the two places that can answer them.

**The card** — `GET /.well-known/agent-card.json`, in the KCB manifest extension's `params` at
body level, because every capability here honours it:

```jsonc
"accept_tiers": {
  "supported": true,
  "request_key": "accept_tiers",
  "header": "X-Agora-Accept-Tiers",
  "tiers": ["paid", "mlx", "local", "placeholder"],
  "groups": { "local-only": ["mlx", "local"] },
  "unserved": "refused"
}
```

That is the same wherever this router runs — it describes the surface. `unserved: "refused"` is
the part a caller cannot guess and the reason the operand is worth declaring at all.

**`/doctor`** — per modality, because the ladder is per modality — answers *this host's* half:
which of those tokens it can honour, and which are tokens it understands and has no rung for.

```jsonc
"accept_tiers": {
  "supported": true,
  "honoured": ["paid", "local", "placeholder"],
  "unconfigured": ["mlx"],
  "groups": { "local-only": { "tiers": ["mlx", "local"], "honoured": true, "ready": ["local"] } }
}
```

A group is honourable when **any** of its members resolved: the declaration asks to be served
*within* the set, not from all of it. The prediction is held to the behaviour — a test declares
every token against several deployments and asserts that what `/doctor` called honourable is what
the route served, and what it called unconfigured is what the route refused.

## It names a tier, not a network

`local-only` means "the mlx-serve and Ollama rungs". It does **not** mean loopback. An operator
may point a local rung at a non-loopback address, and a request served by it is then local in
*kind* and still reached over a network — see [the local backend posture](local-backend-posture.md),
which is where that classification lives and why it is reported rather than judged.

So `/doctor` says it out loud rather than counting such a rung silently:

```jsonc
"bind": { "local": "remote" },
"caveat": "a local rung on this host is bound off-box, so a request that declares local-only is served by a tier that is local in kind and still reached over a network — see docs/reference/local-backend-posture.md"
```

The operator reading `/doctor` is the one who can act on that. The gap between what the operand
is *called* and what a KGP §7.2 caller *wants* is exactly why the whole surface is filed as a
finding against koine — [uncontracted-surfaces](uncontracted-surfaces.md) §1.7.

## A declared divergence: the Erlang router does not read it

The canonical router (`provider-router-erl/`, ADR-0004) mirrors the Python one's external
surface byte for byte, and it has **not** implemented this operand. It therefore declares the
opposite of what it mirrors, on both surfaces:

```jsonc
"accept_tiers": { "supported": false, "reason": "this build routes by the configured ladder only — a request that declares accept_tiers is served as if it had not, …" }
```

Copying the Python value would tell a caller holding `local-only` material that a declaration
will be honoured, and honour nothing — so the value diverges, the shape does not, and the
difference is written down in `apr_routes:divergences/0` where `apr_conformance_SUITE` applies it
as a substitution and goes on comparing every other byte exactly. The entry closes when the
parser, the ladder filter and the refusal land there. **Until they do, read the `accept_tiers`
block off the card before sending a deployment anything you hold under a not-this-host rule.**
