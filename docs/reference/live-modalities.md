# Which modalities dial, and where — the live matrix

> **Status:** Current · **Updated:** 2026-08-18 · **Owner:** agora

**Status:** the standing answer to *"can the canonical router actually reach a vendor for this
modality?"*, so a consumer repo can **check rather than assume**.
**Applies to:** `provider-router-erl/` — the canonical router (ADR-0004). The superseded Python
router dials only its OpenAI-wire vendors itself and hands the rest to LiteLLM behind
`AGORA_LITELLM=1`.

**Reads with:** [the transport decision record](../explanation/canonical-router-transport-decision.md)
— §6 for why *coverage* and *dispatch* are two different questions, §3 for the boundary a
transport is not allowed to cross.

Until `chief/73` the honest answer for every row of this table was *no*: the router rendered
requests and sent none. That is fixed, and this page exists because the fix is easy to
over-read in the other direction. **A modality is live when three separate things are true**,
and they can be true one without the other:

1. **The route exists** — the router serves the POST (`apr_routes.erl`).
2. **The wire is rendered** — the request can be put into the vendor's own format, either
   because the vendor speaks OpenAI's (`wire => openai`) or because the Rust codec converts it
   (`wire => native`, `translation/crates/wire`).
3. **Something sends it** — `apr_transport:dial/2`, the shipped `apr_router:default_transport/0`.

---

## 1. The matrix

Vendors are listed in the ladder's own preference order (`apr_backends:paid_providers/1`), which
is the order a request tries them in.

| Modality | Vendor | Wire | Dialed at | Needs a translator | Proven over the wire |
|---|---|---|---|---|---|
| **text** | `openai` | openai | `…/chat/completions` | no | `apr_transport_SUITE` |
| | `anthropic` | native | `…/messages` | **yes** | `apr_transport_SUITE` |
| | `groq` | openai | `…/chat/completions` | no | — (same path as `openai`) |
| | `gemini` | native | `…/models/…:generateContent` | **yes** | — (codec: `apr_translate_SUITE`) |
| | `replicate` | native | `…/models/{model}/predictions` | **yes** | — (codec only) |
| **image** | `openai` | openai | `…/images/generations` | no | `apr_media_SUITE` |
| | `replicate` | native | `…/models/{model}/predictions` | **yes** | `apr_media_SUITE` |
| | `gemini` | native | `…/models/…:generateContent` | **yes** | — (codec only) |
| | `runway` | native | `…/text_to_image` | **yes** | — (codec only) |
| | `luma` | native | `…/generations/image` | **yes** | — (codec only) |
| **speech** | `elevenlabs` | native | `…/text-to-speech/{voice}/with-timestamps` | **yes** | `apr_media_SUITE` |
| | `openai` | openai | `…/audio/speech` | no | `apr_media_SUITE` |
| | `replicate` | native | `…/models/{model}/predictions` | **yes** | — (codec only) |
| | `minimax` | native | `…/t2a_v2` | **yes** | — (codec only) |
| **music** | `replicate` | native | `…/models/{model}/predictions` | **yes** | — (codec only) |
| | `minimax` | native | `…/music_generation` | **yes** | — (codec only) |
| **video** | `runway` | native | `…/text_to_video` | **yes** | — (codec only) |
| | `luma` | native | `…/generations` | **yes** | — (codec only) |
| | `minimax` | native | `…/video_generation` | **yes** | — (codec only) |
| | `replicate` | native | `…/models/{model}/predictions` | **yes** | — (codec only) |

Sixteen of those rows are native (agora:52 widened the codec from eight pairs and this ladder
with it), and the set is checked rather than claimed: `apr_translate_tests` reads the codec's own
`COVERAGE` table out of `translation/crates/wire/src/lib.rs` and asserts it is exactly
`apr_backends:native_wire_coverage/0`, so a pair added to one tree and not the other fails the
gate instead of becoming a rung that dials and then cannot convert.

**What is deliberately NOT here**, because the codec cannot render it as one synchronous JSON
request/response and a rendered request nobody verified is a fake rung: `anthropic` beyond text
(no such API), `gemini` video (Veo is `:predictLongRunning` — the first answer is an operation
name, never an artifact, and this router does not poll), and `elevenlabs` music (`/music`
answers a raw audio stream, not the JSON body the router relays).

Every modality also has the two keyless local rungs (`mlx-serve`, `ollama`) and the terminal
placeholder. The local rungs are dialed by the same transport at the address an operator
configured and **never at a default one** — see
[the local backend posture](local-backend-posture.md).

"Needs a translator" means the pair is `pending-adapter` on a node built without
`priv/agora-translation-port`: it is *reported and skipped*, and the ladder walks to the next
rung. That is a supported deployment, not a failure.

## 2. What "proven over the wire" means

A vendor column entry names a `common_test` suite that stands a **real HTTP server on
loopback** ([`apr_vendor.erl`](../../provider-router-erl/test/apr_vendor.erl)), configures the
rung at it, and **injects nothing** — the shipped `default_transport/0` does the dialing. It
asserts the method, the path, the credential header and the rendered body the router actually
sent, and that the vendor's own answer came back to the caller having settled the actual cost.

For image and speech that is `apr_media_SUITE`, which dials each modality twice — once at its
OpenAI-wire vendor and once, through the translator, at its native one — and re-proves per
modality the two properties that make dialing safe:

- **a ceiling refuses the rung before the socket** (an image is the most expensive unit on the
  rate table, and the vendor receives nothing), and
- **always-completes survives a failing vendor** (a 503 is one recorded attempt; the request
  still lands on the free placeholder with `image.generation` in the envelope).

A dash means nothing has been dialed at that pair yet. For `groq` that is a formality — it is
the same OpenAI-wire path as `openai`, differing only in the base URL. For every other dashed
row it is real: the codec renders them (`apr_translate_SUITE`) and nothing has yet sent one.

The router also reports this itself, so it can be read off a running node rather than off this
page:

| Question | Where to read it |
|---|---|
| Can this node dial at all? | `apr_router:dispatch_state/0` → `sender`, `can_dial` |
| Which pairs can be rendered? | `apr_router:dispatch_state/0` → `renders` (16 pairs) |
| Which rung would serve modality M *here*? | `GET /doctor` → `modalities.M.tiers[].status` |

## 3. Honest limits — what a real vendor additionally needs

Loopback proves the router's half of the conversation: the bytes it sends and the address it
sends them to. It cannot prove a vendor's own gate, and two of these pairs have one the router
does not yet satisfy.

**A translated request carries a path and a body — and no headers.** The codec's
`NativeRequest` is `{path, body}`, and every backend is dialed with exactly
`content-type: application/json` plus `authorization: Bearer <key>` where a key was configured
(`apr_backends:dispatch_headers/1`, stated identically in both routers). A vendor that wants a
differently-*named* credential header, or a per-request control header, cannot be asked for one
through this seam today.

Two consequences, both worth knowing before a consumer repo deletes its own adapter:

- **`elevenlabs` (speech)** — measured against the live API on 2026-08-18 with a deliberately
  invalid credential: `authorization: Bearer …` is answered
  `401 invalid_authorization_header` ("Provided authorization header was invalid"), while
  `xi-api-key: …` is answered `401 invalid_api_key`. The two header forms are **not equivalent
  at the vendor** — the first is rejected on its *form*, the second on its *value*. Whether a
  valid key over `Bearer` is accepted was not tested (that needs a real key and a real charge).
- **`replicate` (all five modalities — one prediction API serves everything it hosts)** —
  creating a prediction is asynchronous: the answer carries
  `status` and a null `output` until the model finishes, and the router neither asks it to wait
  nor polls. The codec reads `output`, so a not-yet-finished prediction converts as *"the
  vendor's image response carried no artifact"* — a recorded, dialed attempt, and the ladder
  walks on. A dial whose answer already carries `output` converts correctly, which is what
  `apr_media_SUITE` pins.

Both are wire-format breadth, which is [`chief/52`](../../ROADMAP.md)'s column, not the
transport's: `NativeRequest` gaining headers is a change to the codec contract in Rust and
Erlang together. They are recorded here rather than there because the party who needs to know
is the consumer choosing a vendor, not the party widening the codec.

**A third: the eight pairs `chief/52` added are `unpriced`.** `apr_cost:rates/1` (and
`cost.py`'s `RATES`) carry a rate for the eight pairs that predate it and for nothing else, and a
vendor absent from the table prices as `unpriced` — which `apr_cost:within/2` refuses **whenever a
ceiling is set** ("we do not know what this costs" is not "it is free"). So a request that states
`budget_units` will walk past a new pair rather than dial it. That is the rule working, not a bug:
a rate nobody sourced would be an invented number the ladder then spends against. Price one for a
deployment with `AGORA_PRICE_<MODALITY>_<VENDOR>` — the refusal names the variable — or state no
ceiling. Sourcing the eight rates into both routers' tables is its own change, because a rate is
part of the cost contract the conformance corpus compares byte for byte.

## 4. For a consumer repo

If you are replacing your own provider ladder with this router:

- **image and speech dial.** `openai` serves both end to end with no translator; `replicate`
  and `elevenlabs` dial through one, subject to §3.
- **Nothing about the failure shape changed.** An unreachable, over-budget, unconfigured or
  refusing rung is one recorded attempt and the walk continues to a free, terminal placeholder.
  Your caller gets a placeholder artifact, never an error — check the `agora` key (or the
  `X-Agora-Tier` header) if a placeholder must not be mistaken for a generation.
- **Keep your own registry until you have dialed this router yourself**, once per modality you
  depend on. `apr_router:dispatch_state/0` answers "can it dial"; only your own request answers
  "can it dial *my* vendor with *my* key".
