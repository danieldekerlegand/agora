# The router streams a completion — the flag, the events, and where the report rides

> **Status:** Current · **Updated:** 2026-09-23 · **Owner:** agora

**Status:** the contract for `POST /v1/chat/completions` when a caller opts into SSE.
**Applies to:** `provider-router/src/agora_provider_router/streaming.py` and the ladder walk in
`router.py` that shares its tier selection with the whole-body path.

**Reads with:** [the local backend posture](local-backend-posture.md), which governs how the
local rungs this streams from are addressed and authenticated.

Every consumer of this router used to fake a stream, because the router had none. It answered
whole JSON bodies on all five generation routes; the MCP `GET` stream is refused `405` by
design, and A2A serves only `message/send`. A chat surface is tokens arriving, so a turn that
lands all at once after thirty seconds reads as a hang — and downstream seams implemented a
streaming interface that yielded exactly one chunk and said so in a comment.

The alternative to streaming *here* is a second model client downstream holding vendor keys,
which is the expensive mistake ADR-0001 exists to prevent. So the stream belongs at the router,
once. What must survive it — and does — is the ladder's tier selection, the budget ledger's
tightest-ceiling rule, and the routing report.

## The flag

OpenAI's own, on the request body:

```jsonc
{ "model": "…", "messages": [ … ], "stream": true }
```

Only a literal `true` opts in. `"stream": false` and no `stream` key at all are the same request
this route has always taken, relayed byte for byte as before — pinned by
`tests/test_streaming.py`, which replays a capture taken from the commit before streaming
existed (`tests/data/pre-streaming-chat-completions.json`) and compares the exact bytes.

Streaming is a **text-ladder** capability. The four media routes ignore the flag and answer
whole bodies, because an image or a video is an artifact, not a sequence of tokens.

The flag never travels verbatim. It is stripped from the body the ladder carries and re-added
only on a rung being dialed *as a stream*; a rung dialed for the whole-body fallback below is
sent the request without it.

## Finding out before you ask

A capability nobody can discover is a capability nobody uses, so the flag above is declared on
the two surfaces a caller already reads. They answer different questions and are deliberately
not the same document.

**The card** — `GET /.well-known/agent-card.json`, the KCB manifest extension's `params` — says
the capability may stream, and how. It is on `generate.text` alone, because that is the one
capability that serves it:

```jsonc
{ "name": "generate.text", …,
  "streaming": {
    "supported": true,
    "request_key": "stream",
    "media_type": "text/event-stream",
    "event_object": "chat.completion.chunk",
    "terminator": "[DONE]",
    "report": "trailing-chunk"          // where the routing report rides — see below
  } }
```

Every key is a fact a client needs *before* it dials, and the block is the same wherever this
router runs: it describes the surface, not the deployment.

It is **not** spelled as A2A's own `capabilities.streaming` on the surrounding card. That flag
means `message/stream`, which this router refuses (`-32601`) — setting it because the OpenAI
route streams would be advertising an absent surface in the one field a peer reads without
unpacking the KCB extension. Streaming is on the OpenAI route, not on the KCB §4 transports.

**`/doctor`** answers the other half: what *this host's* ladder would do with the ask, per
**ready** tier.

```jsonc
"text":  { …, "streaming": { "supported": true,
                             "tiers": { "paid": "native", "placeholder": "synthetic" } } },
"image": { …, "streaming": { "supported": false, "reason": "only chat completions stream" } }
```

The three values are the three modes the report itself uses — `native` (chunks relayed),
`fallback` (a whole body re-emitted as one chunk) and `synthetic` (the floor's stand-in text) —
so the prediction and the answer are in one vocabulary. A tier with no backend is
**unconfigured and therefore unnamed**: "would it stream" has no answer about a rung that is not
there. `tests/test_stream_discovery.py` dials both a local rung and the floor and asserts the
mode `/doctor` predicted is the mode the stream then reported, because a prediction nothing
checks is a comment.

## The events

`text/event-stream`, one `data:` frame per OpenAI `chat.completion.chunk`, terminated by
`data: [DONE]`:

```
data: {"id":"…","object":"chat.completion.chunk","created":0,"model":"…","choices":[{"index":0,"delta":{"content":"he"}}]}

data: {"id":"…","object":"chat.completion.chunk","created":0,"model":"…","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}

data: {"id":"…","object":"chat.completion.chunk","created":0,"model":"…","choices":[],"agora":{…}}

data: [DONE]
```

SSE comments (`:` keepalives) and `event:`/`id:` fields from an upstream are framing, not
content, and are not relayed. Neither is a data frame that is not a JSON object — a rung that
answers with something the ladder cannot read has not answered.

## Where the routing report rides

**On the stream, as the last chunk before `[DONE]`.** It is a well-formed
`chat.completion.chunk` with an empty `choices` array — the shape OpenAI itself uses for a
usage-only trailer, so a stock client constructs it and ignores the unknown key — carrying the
same `agora` object a whole-body response carries: the modality, the tier that answered, the
provider, the model, every rung attempted, and the cost.

The report is **not optional when streaming is on**; that is what makes the ladder auditable.

Three of its fields also ride response headers, because they are known before the first byte of
body goes out: `X-Agora-Tier`, `X-Agora-Provider`, `X-Agora-Model`. The **cost** does not. It is
not known until the last chunk has landed, which is exactly why the whole report is delivered on
the stream rather than being split across headers a caller would have to reassemble. A streamed
response therefore carries **no** `X-Agora-Cost-Units` header, unlike a whole-body one.

The report gains one block a whole-body response does not have:

```jsonc
"stream": { "requested": true, "mode": "native", "chunks": 12 }
```

`mode` is also mirrored into `X-Agora-Stream`, and is one of:

| `mode` | what happened |
|---|---|
| `native` | the rung spoke SSE and its chunks were relayed |
| `fallback` | the rung would not stream, so the whole body was fetched and re-emitted as one chunk; `reason` names why |
| `synthetic` | the placeholder floor emitted its deterministic stand-in text as one chunk |

`chunks` counts what was actually delivered to the client, and it is what the cost is settled
against — see [what a stream is charged for](#what-a-stream-is-charged-for). The block gains a
`stop` field when the stream ended before the upstream did: `budget_exhausted`, or
`client_disconnected`.

## An upstream that cannot stream is not a failure

The ladder is walked to completion **before** the response begins — the winning rung has been
chosen *and* has produced a first chunk by the time a `200 text/event-stream` goes out, because
a status already sent cannot fall through to a cheaper rung.

Within that walk, a rung gets two chances:

1. **The stream.** Dialed with the opt-in. An upstream that answers anything but a
   `text/event-stream` content type is a whole body wearing a stream's request, and believing it
   would strand the caller waiting for frames that never come.
2. **The whole body.** On the *same* rung, dialed without the opt-in — byte for byte the call a
   non-streaming request would have made — and re-emitted as a single chunk plus the trailing
   report and `[DONE]`.

Only a rung that answers neither way is a rung that did not answer, and the ladder continues to
the next one. The attempt log names both halves of such a refusal: why it would not stream, and
why it would not answer.

This is the path the **native-wire** paid vendors take. Anthropic, Gemini, Replicate and the
rest are dialable only through a borrowed adapter, and an adapter's streaming surface is not
this router's to assume — so they are refused *before a socket is opened* and answer whole-body.

## The local rungs stream natively; the floor stays the floor

mlx-serve and Ollama both serve OpenAI SSE at `/v1/chat/completions`, so they are relayed
chunk for chunk (`mode: "native"`) at the same address and with the same credential — or absence
of one — the whole-body transport uses. Nothing about the local posture changes for a stream.

The placeholder floor is offline, free and a pure function of the request. It emits its
stand-in text as one chunk (`mode: "synthetic"`). Because the opt-in is stripped before the
ladder sees the request, a streamed placeholder answer is the *same deterministic text* the
whole-body call produces for the same request — a property `tests/test_streaming.py` asserts by
posting both and comparing.

## The ceiling is unchanged

A streamed request declares its `budget_units` and `budget_id` the same three ways a whole-body
one does (body key, `X-Agora-Budget-Units`, `X-Agora-Budget-Id`), and they bind identically: the
tightest ceiling ever declared for a budget id binds, rungs are priced before they are dialed,
and one projected over the ceiling is refused **without being contacted**. Tier selection and
the ceiling are one piece of code shared by both delivery shapes rather than two that drift.

A zero ceiling therefore cannot spend on a stream either: the paid rungs are refused undialed
and the floor answers, which is the zero-spend guarantee holding in a new shape.

What a stream adds is that the ceiling is also checked **while the answer is arriving**. A
whole-body call is priced once, before it is dialed, and the request's own size is the bound; a
stream can run past that size, because a rung keeps generating until it stops. So each chunk is
priced before it goes out, against what has already been delivered, and a chunk that would cross
the ceiling is not delivered.

### A crossed ceiling ends the stream by name

Never silently. A stream that simply stopped producing text is indistinguishable from a finished
answer, so the last content event a cut-short stream sends is a named one:

```
event: budget_exhausted
data: {"id":"…","object":"chat.completion.chunk","created":0,"model":"…","choices":[{"index":0,"delta":{},"finish_reason":"budget_exhausted"}],"agora":{"stop":"budget_exhausted","detail":"projected … exceeds the …-unit ceiling"}}

data: {…,"choices":[],"agora":{…,"stream":{"requested":true,"mode":"native","chunks":2,"stop":"budget_exhausted"}}}

data: [DONE]
```

The name is on the SSE `event:` field *and* on the chunk's `finish_reason`, because the two
kinds of client read different things: a stock OpenAI client reads `data:` frames and branches
on `finish_reason`, and an SSE-aware one dispatches on the event name. `agora.stop.detail`
carries the same refusal sentence a whole-body request would have been given. The routing report
and `[DONE]` still follow — the stream **ends**, it is not truncated.

The first chunk is exempt: it is what made the rung an answer at all, it was already produced
when the ladder chose that rung, and on the whole-body fallback and the placeholder floor it
*is* the entire answer — which the ceiling admitted before the rung was dialed.

## Cancellation: a client that hangs up stops the upstream

A reader that goes away mid-stream does not leave a call running. When the server reports the
disconnect, the router closes the upstream stream — the HTTP connection to the rung is torn
down, not merely stopped being read — and settles the ledger for what had been delivered at that
moment, recording `"stop": "client_disconnected"` in its own report.

Two things drive that close, because a disconnect can land in two places: inside the router
while it waits for the next chunk (where the cancellation reaches the body generator directly),
and while the router is *writing* to a slow reader (where the generator is abandoned mid-yield
and the response's background task does it). It is idempotent, so whichever gets there first
settles, and the other is a no-op. `tests/test_stream_accounting.py` drives a real ASGI
disconnect for both and asserts the **upstream's own** teardown ran — a test that only checked
the router had stopped reading would pass against a leak.

## What a stream is charged for

What was delivered, not what was asked for.

Where the upstream reported its own `usage`, that number is the settlement, exactly as on a
whole-body response. Where it did not — which on a stream is every chunk before the last, and on
some providers every chunk at all — the quantity is measured off the assistant text that
actually arrived, rather than falling back to the request's declared `max_tokens`. A stream cut
short by a ceiling or by a disconnect therefore costs less than the completion it would have
been, which is both the honest figure and the one that makes the mid-stream ceiling check
possible at all: a stream metered by the request's own size could never cross a ceiling it was
admitted under.

## The Erlang router does not stream — and says so

`provider-router-erl/` is the canonical router (ADR-0004) and is byte-pinned to the Python one
by `apr_conformance_SUITE`. It does **not** serve SSE. A corpus cannot pin bytes nobody emits,
so the gap is declared instead, in `apr_routes:divergences/0` and checked by
`apr_divergence_tests`: that router takes the opt-in off the body and answers the whole JSON
body this route has always answered, reporting the ask as `agora.stream.mode = "unsupported"`.

**The two declaration surfaces above are the part a corpus *can* reach**, and there the mirror
answers differently on purpose. `apr_streaming` publishes the same member in the same place on
both the card and `/doctor`, carrying this build's answer — `"supported": false` and why —
because copying the Python value would break `manifest.py`'s own rule that nothing is
advertised that is not served, on the exact field a peer reads to decide whether to ask.

So those two entries in `apr_routes:divergences/0` carry a `substitute`: the JSON member that
knowingly differs, and the bytes the Erlang router answers with. `apr_conformance_SUITE` rewrites
that one member in the pinned Python body and goes on comparing every other byte exactly — and
a substitution that rewrote **nothing** fails the replay, because a declaration whose member has
left the corpus has rotted into a description of a body nobody emits.

Forwarding the flag instead would fetch an SSE body its ladder reads as no answer, and the
request would downshift to the placeholder with nothing saying why. The declaration closes when
SSE lands there, or when this surface is withdrawn — not by being deleted.
