# provider-router

A gateway to **model backends** — OpenAI-compatible, always-completes. One leaf capability on
the KCB bus, **not** the path other participants route through (ADR-0001 decision 1).

The tier ladder is ported from a pre-existing media-pipeline "sacred ladder". Per modality,
in order:

1. **paid** — a configured API key
2. **mlx-serve** — `MLX_SERVE_BASE_URL`
3. **local** — Ollama / on-disk weights
4. **placeholder** — deterministic, free

An unavailable tier falls through to the next, so with no keys and no local servers every
modality still resolves — the ZERO-SPEND / always-completes invariant. It is a *test*, not a
comment: `tests/test_zero_spend.py` asserts that a bare environment resolves every modality to
the placeholder, that nothing is dialed, and that no call raises.

## Run it

Standalone — no repo-root Makefile, no sibling areas. From a checkout, `uv` runs it against the
source tree; either the console entry point or the module runner boots the FastAPI app under
uvicorn, reading `AGORA_HOST` (default `0.0.0.0`) and `AGORA_PORT` (default `8000`) from the
environment:

```sh
uv run agora-provider-router                # from provider-router/ — the [project.scripts] entry point
# equivalently:
uv run python -m agora_provider_router
```

Once a release is cut, `pip install agora-provider-router` installs the same two entry points
and they are on `PATH` unqualified.

> **Correction (2026-09-03) — this section opened with `pip install agora-provider-router`.**
> The distribution name is real (it is what `pyproject.toml` declares and what `uv build`
> writes) but **no release has been published**: PyPI answers 404 and the repository carries 0
> tags. Presenting it as the install path made the one command a new reader would run the one
> command that cannot work. The `uv run` form below the fold was always the working one and is
> now the lead.

**A fresh install is safe to run immediately.** With no API keys and no local servers
configured, every modality resolves to the deterministic placeholder tier — the
always-completes / ZERO-SPEND default. It answers requests and spends nothing; add a key
(below) only when you want a paid tier.

For development, uvicorn's reloader is one step further:

```sh
uv run uvicorn agora_provider_router.app:app --reload   # from provider-router/
curl localhost:8000/doctor                             # the resolved ladder per modality
curl localhost:8000/health                             # liveness + identity + kcb_version
```

### Build the wheel

```sh
uv build                                                 # from provider-router/ → dist/*.whl
```

The shipped price sheet (`prices.toml`) is packaged as data, so a wheel installed into a
clean venv prices the ladder without reaching back into the repo.

### Docker

`Dockerfile` is self-contained: its build context is `provider-router/` alone, so it depends on
neither the sibling TS areas (`schemas/`, `console/`, `registry/`) nor the repo-root Makefile. It
builds the wheel and runs the console entry point.

```sh
docker build -t agora-provider-router provider-router/
docker run -p 8000:8000 agora-provider-router
curl localhost:8000/doctor                               # every modality → placeholder, est 0
```

The container binds `AGORA_HOST=0.0.0.0` / `AGORA_PORT=8000` (override with `-e`). A bare run —
no keys, no local servers — resolves every modality to the placeholder tier: it answers `/doctor`
and the KCB manifest and spends nothing. Pass provider settings (below) with `-e` or `--env-file`
to opt into a paid or local tier.

## Surface

| Route | What |
|---|---|
| `POST /v1/chat/completions` | OpenAI chat completions (modality `text`) |
| `POST /v1/images/generations` | modality `image` |
| `POST /v1/audio/speech` | modality `speech` |
| `POST /v1/audio/music-generations` | modality `music` |
| `POST /v1/video/generations` | modality `video` |
| `GET /v1/models` | every model the ladder can currently resolve to |
| `GET /v1/providers` | the vendor vocabulary (preference order, wire format) |
| `GET /doctor` | the resolved ladder per modality — dials nothing |
| `GET /health` | liveness + identity |
| `GET /.well-known/agent-card.json` | the A2A AgentCard, carrying the KCB capability manifest (KCB §2) |

Every generation response is the backend's body **verbatim** plus an `agora` key — the resolved
tier, provider, model, the rungs that were tried, and the projected/actual cost — mirrored into
`X-Agora-Tier` / `X-Agora-Provider` / `X-Agora-Model` / `X-Agora-Cost-Units`. An OpenAI client
ignores the extra key; the conformance console (US-AG5) reads it to show which tier served a
request and what it cost.

## Budget ceilings

A request may carry a spend ceiling in KCB **budget units** (`capability-bus.md` §5) — as
`budget_units` in the body, or as `X-Agora-Budget-Units` for a stock OpenAI SDK that will not let
you add an unknown body key. The body wins; the key is stripped before dispatch so it never
reaches an upstream provider.

```sh
curl localhost:8000/v1/chat/completions -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"hi"}],"max_tokens":1000,"budget_units":0}'
# → served by the placeholder; the paid rung was never contacted
```

The ladder order is a **preference**; the ceiling is a **constraint**. Each rung is priced before
it is dialed, and one projected over budget is refused *without being contacted* — so the walk
falls through to a cheaper, ultimately zero-cost rung. A ceiling of `0` therefore cannot spend at
all. Where the ladder expresses no preference — two usable paid vendors — the cheaper one wins
(KCB §3, "path search prefers zero-cost routes").

Rates live in `cost.py`, denominated in budget units (anchored at 1 unit = US$0.00001) because a
grant travels between projects that share no billing account. They are **conservative estimates,
not quotes**; override any of them with `AGORA_PRICE_<MODALITY>_<PROVIDER>` (e.g.
`AGORA_PRICE_VIDEO_RUNWAY=4000`). Two rules the code enforces:

- **An unpriceable rung never passes a ceiling.** A vendor with no published rate is flagged
  `unpriced` and refused whenever a ceiling is set — "we don't know" must not read as "free", or
  an unknown vendor becomes the cheapest route in the ladder.
- **A ceiling only ever fails safe.** A negative one clamps to zero; an unreadable one is a `422`,
  not a silently-unbudgeted request. Dropping it would turn a typo into unlimited spend authority.

## Tier declarations (`accept_tiers`)

A ceiling bounds what a request may **cost**; it says nothing about where the computation
happens. A request states that separately, as `accept_tiers` in the body or
`X-Agora-Accept-Tiers` in a header — the tokens are `paid`, `mlx`, `local`, `placeholder`, plus
the group alias `local-only` (= `mlx,local`). Body wins, and the key is stripped before dispatch,
exactly as the ceiling is.

```sh
curl localhost:8000/v1/chat/completions -H 'content-type: application/json' \
  -H 'X-Agora-Accept-Tiers: local-only' \
  -d '{"messages":[{"role":"user","content":"a local-only fact"}],"max_tokens":256}'
# → served by mlx-serve or Ollama, or REFUSED 503 if this host has neither
```

The ladder still decides which acceptable rung is tried first; the two operands compose by
intersection and the tighter wins. When the intersection is empty the request is **refused**, and
the refusal names the declared set and every tier's configured status — never downgraded to a
hosted rung, and never quietly answered by the placeholder.

**A zero budget is not a privacy control.** `budget_units: 0` lands on the placeholder, which is
a deterministic stand-in rather than a model running on this host — and a hosted rung that
happens to be free satisfies a zero ceiling while crossing exactly the boundary the caller meant
to keep. Say which tiers you accept, and read what this deployment can honour off `/doctor` (per
modality) or the operand's declaration on the AgentCard. The whole contract, both declarations
and the caveat that `local-only` names a tier rather than a network:
[docs/reference/router-tier-declarations.md](../docs/reference/router-tier-declarations.md).

## Borrowed vendor adapters (optional)

Seven paid vendors are declared with `wire="native"` — their HTTP surface is not OpenAI-shaped, so
the router names, ranks and reports them but resolves them to `pending-adapter` rather than sending
them a wire format they do not speak. Some of those adapters can be **borrowed** from
[LiteLLM](https://github.com/BerriAI/litellm) instead of written:

```sh
uv sync --extra litellm                    # from provider-router/; `pip install 'agora-provider-router[litellm]'` once published
export AGORA_LITELLM=1
export ANTHROPIC_API_KEY=sk-ant-...        # or GEMINI_API_KEY / GOOGLE_API_KEY
export RUNWAY_API_KEY=key-...              # image and video, through LiteLLM's `runwayml` provider
export REPLICATE_API_TOKEN=r8_...          # text
```

Four vendors then resolve to real rungs: Anthropic (text), Gemini (text and image), Replicate
(text) and Runway (image and video). Each has a default model, overridable with
`AGORA_PROVIDER_<NAME>_MODEL`. Every other pair stays `pending-adapter`: LiteLLM does not cover it
*in the modality this router routes it for*, or answers in a shape the route cannot relay, and an
honest refusal beats a translation nobody verified. LiteLLM always sends Replicate
requests, and polls for Runway images, at the vendor's own address, so with
`AGORA_PROVIDER_REPLICATE_BASE_URL` or `AGORA_PROVIDER_RUNWAY_BASE_URL` set to another one that rung
is refused rather than sent somewhere you did not choose. The gaps are listed at the top of
[`litellm_dispatch.py`](src/agora_provider_router/litellm_dispatch.py).

Only ordinary request fields such as `messages` and `size` reach LiteLLM (`REQUEST_FIELDS`). The
rest of the body is dropped:

- `api_base`, `fallbacks` and the like, which LiteLLM would read as instructions about where to send
  your key.
- `n` and `reasoning_effort` on a text request, and a vendor's own tools such as web search. They cost
  money the ceiling did not count. Your own `function` tools are passed through.

A request always states the length it was priced at: yours, or 1024 tokens of text or 5 seconds of
video. A Runway image is always made at 720p, the size its rate is for, in the shape nearest the `size`
you asked for. Replicate is sent plain text, with each turn under its role when there are several.

Keep LiteLLM's default HTTP transport. With its own `DISABLE_AIOHTTP_TRANSPORT` set, it resends a call
after a dropped connection, so one ceiling could be paid twice.

**Images and files given as a URL** can be fetched by the router itself: always for Gemini images, and
for Anthropic with an `http://` image or a file URL. LiteLLM refuses an address inside your network, and no key is sent. If callers should
not be able to make the router fetch public URLs either, leave the adapter off.

It is **off by default and optional** for two reasons: 86 dependencies and ~166 MB is a
deployment's call to make, and the canonical router is Erlang (ADR-0004), whose conformance suite
asserts the two surfaces answer with identical bytes — so the Python router's default surface has
to stay exactly what it was. Both are checked rather than promised: unswitched, every rung stays
`pending-adapter` and is absent from `/v1/models`; installing the extra without setting the
variable changes the surface by zero bytes and does not even *import* the library; and the
byte-for-byte corpus is re-captured — including under an ambient `AGORA_LITELLM=1` — and diffed
by `tests/test_python_surface_corpus.py`. Set the variable without installing the extra and the
rung fails with the install line and the walk continues: an uninstalled optional dependency
degrades the ladder, it never denies service.

The adapter is a `Transport`, nothing more. It can add rungs the router could not dial before; it
cannot reorder the ladder, relax a ceiling, or displace the placeholder, because a rung over
budget is refused *before* the transport is reached. Everything in "Budget ceilings" above holds
identically with it on, and `tests/test_litellm_dispatch.py` asserts that by counting the calls
the vendor adapter received — zero, for a zero-ceiling request — **once per rung**, over a table
derived from the adapter's own, so a vendor added later is held to the same guards without anyone
remembering to widen a list. The spike behind the decision is
[`docs/explanation/spike-litellm-leaf.md`](../docs/explanation/spike-litellm-leaf.md).

### Borrowed rates (also optional)

The same extra carries LiteLLM's maintained **price map**, which can be switched on separately as
a *source of rates* underneath the cost model:

```sh
export AGORA_PRICE_LITELLM=1
```

With it on, a rung is priced by the map's entry for the **model** the ladder actually chose —
which is what the shipped sheet cannot do, holding one conservative estimate per *provider*. Point
`AGORA_PROVIDER_OPENAI_MODEL` at a model an order of magnitude dearer and the projection follows.

It only ever fills rates in. `AGORA_PRICE_TABLE` and `AGORA_PRICE_<MODALITY>_<PROVIDER>` still win
over it, the zero-spend tiers are still free ahead of it, and a model the map does not price falls
back to the shipped sheet and then to `unpriced` — never to zero. That last one is the whole
reason the map is read directly rather than through `litellm.cost_per_token`, which answers
`(0, 0)` for some models it has no price for: *free* where it means *unknown*. It is a source of
numbers, not a cost model — the `budget_units` denomination, the `unpriced` rule and the
non-text `measure()` all stay in `cost.py`.

## Capability manifest

The router's KCB manifest (§2) rides on its AgentCard, `GET /.well-known/agent-card.json`, which is
what the registry crawls. (`/.well-known/kcb-manifest.json`, the file KCB 0.5.0 removed, redirects
there.) It declares the KINP identity, the
endpoints it serves, the ports it produces/consumes across planes (§2.1: text in, media out), and
one invocable capability per modality carrying a `cost`.

That cost is advertised for the tier that is **currently resolved**: a keyless router publishes
`{"tier": "placeholder", "est_units": 0}`, the same binary with a key publishes the paid rate.
Publishing a static price list would make the registry's zero-cost preference a lie on exactly
the deployments where it matters most. Each figure is priced against a fixed nominal request,
stated in `cost.basis`, so two providers' numbers are comparable.

No endpoint is advertised that is not served — MCP and A2A addresses are absent until they exist,
because a manifest address is a promise the registry hands to peers who then dial it **directly**
(ADR-0001 decision 3), and a dead one is worse than an absent one.

## Deploy contract — the standalone config surface

Everything below is read from the process environment (no repo, no Makefile). **With none of
it set the router runs zero-spend:** no keys and no local servers means every modality resolves
to the deterministic placeholder tier — it answers requests and spends nothing, so a fresh
deployment is safe to start immediately. Add a variable only to opt *into* a paid or local tier.

**Provider settings** use the package-neutral `AGORA_PROVIDER_<NAME>_<FIELD>` shape (`FIELD` is
`API_KEY`, `BASE_URL`, `MODEL`, or `ENABLED`) — one namespace, owned by the router rather than
by whoever configures it. The common non-namespaced spellings (`OPENAI_API_KEY`,
`MLX_SERVE_BASE_URL`, `OLLAMA_HOST`, …) are accepted as fallbacks, and the namespaced form beats
them. Settings are read from the process environment and, under it, the env file named by
`AGORA_ENV_FILE` (default `./.env`) — an explicit `export` beats the file.

> The caller-named `CUNEIFORM_PROVIDER_*` / `CUNEIFORM_ENV_FILE` spelling this ladder was first
> configured through was carried as an alias through agora:50 and **dropped**: an env namespace
> named after one participant is the coupling a commons must not have. Migrate an `.env` by
> renaming the prefix — the `<NAME>_<FIELD>` half is unchanged.

| Variable | Effect |
|---|---|
| `AGORA_PROVIDER_OPENAI_API_KEY` | enables the paid tier for the modalities OpenAI serves |
| `MLX_SERVE_BASE_URL` | enables the mlx-serve tier |
| `OLLAMA_BASE_URL` / `OLLAMA_HOST` | enables the local tier |
| `AGORA_<MODALITY>_LADDER` | narrows/reorders that modality's tiers, e.g. `local,mlx` |
| `AGORA_PREFER_LOCAL=1` | fronts the zero-spend tiers everywhere |
| `AGORA_PRICE_TABLE` | path to a replacement price sheet (TOML/JSON) — swaps the whole shipped rate table |
| `AGORA_PRICE_<MODALITY>_<PROVIDER>` | overrides a single rate, in budget units per unit — wins over the file and the shipped defaults |
| `AGORA_LITELLM=1` | dials the native-wire vendors LiteLLM covers, instead of leaving them `pending-adapter` — needs the `[litellm]` extra (see **Borrowed vendor adapters**) |
| `AGORA_PRICE_LITELLM=1` | prices a rung from LiteLLM's per-model price map where it has one — under both overrides above, over the shipped sheet; needs the same extra (see **Borrowed rates**) |
| `AGORA_ROUTER_IDENTITY` | overrides the KINP identity `/health` and the KCB manifest report (default `agora:agent:provider-router`) |
| `AGORA_PUBLIC_BASE_URL` | the address the KCB manifest publishes for itself |
| `AGORA_ALLOWED_ORIGINS` | the web origins whose pages may use this router, comma-separated and exact, e.g. `http://localhost:5173` — default none, no wildcard, and read from the process environment only. A `POST` with any other `Origin` is refused with a `403`, because a page could otherwise spend the router's keys. That includes the Python router's own `/docs` page, which needs this router's address listed before it can try a request. Callers that are not web pages send no `Origin` and need nothing here |
| `AGORA_ENV_FILE` | the env file to read provider settings from |
| `AGORA_HOST` / `AGORA_PORT` | the uvicorn bind address for the entry point (default `0.0.0.0:8000`) |

The rate layers, most specific first: `AGORA_PRICE_<MODALITY>_<PROVIDER>` wins over everything,
then the zero-spend tiers (mlx-serve, Ollama and the placeholder are priced 0.0 ahead of any
table, so nothing can un-free the ladder), then a replacement `AGORA_PRICE_TABLE` sheet, then the
optional LiteLLM price map, and last the shipped `prices.toml`. A provider none of them prices is
`unpriced`, and an unpriceable rung still never passes a ceiling (see **Budget ceilings**).

Three rules the code enforces rather than documents:

- **The placeholder is not a ladder token.** `AGORA_TEXT_LADDER` can narrow *which* backends are
  tried; it can never remove the terminal tier. A bad value degrades to the default order and is
  reported by `/doctor` instead of aborting.
- **Secrets never leak.** Keys are `SecretStr` and a config keeps only the `AGORA_*` variables,
  so no repr, log line or response body can carry one — including the failure reasons on
  `/doctor`, which have the backend's own key redacted out.
- **A key on disk is 0600.** An env file holding secrets at looser permissions is tightened in
  place on load, and the fact is reported by `/doctor`.

A local tier is used only when its base URL is **configured** — the router never probes a
default localhost port, because "no local servers" must not depend on what happens to be
listening on the box.

Paid vendors whose HTTP surface is not OpenAI-shaped (Anthropic, Gemini, Replicate, ElevenLabs,
the video houses) are recognised and ranked but resolve to `pending-adapter`: they are reported
by `/doctor` and fall through rather than being dialed with a wire format they do not speak. Four
of them (Anthropic, Gemini, Replicate, Runway) can borrow an adapter from LiteLLM — see **Borrowed vendor adapters**;
the rest stay an honest refusal.

## Gate

```sh
make check-provider-router      # from the repo root
```

which is:

```sh
uv sync --extra dev --extra litellm
uv run ruff check .
uv run mypy
uv run pytest -q
```

### Standalone (no sibling areas)

Some tests are cross-area pins that reach up to sibling areas — the KCB version against
`schemas/`, the captured session/manifest fixtures the `console/` and `registry/` gates
replay, and the byte-for-byte corpus `provider-router-erl/`'s conformance suite holds the
canonical router to. In the full monorepo they RUN and hold those guards; in an extracted
checkout that contains only `provider-router/` they **skip cleanly** (they never error or
fail) because the sibling paths are absent. To prove the package suite is green on its own —
built, installed into a clean venv, and run with no sibling area present:

```sh
provider-router/scripts/standalone-test.sh    # builds the wheel, installs it, runs pytest
```

It installs the `litellm` extra too, at the locked version, so the only skips are the cross-area
guards above.

## Status

The ladder, the OpenAI-compatible surface and `/doctor` are in (US-AG2); budget ceilings and the
KCB capability manifest are in (US-AG3). Next: the registry indexes this manifest (US-AG4) and the
conformance console runs a round-trip through it (US-AG5).
