# Spike — are preconditions 1-3 reachable through LiteLLM's PROXY?

> **Status:** Current · **Updated:** 2026-12-24 · **Owner:** agora

**Subject:** `litellm[proxy]==1.100.1` (the PyPI stable on the day), retrieved and measured
**2026-09-10**, on CPython 3.12 under macOS 15. Every verdict here is a reading of *that* version
on *that* date and is only as fresh as its date — the same pinning discipline as
[`§5`](../archive/router-hand-built-behaviours.md#5-what-would-have-to-change-for-this-decision-to-be-revisited)'s
other entries, so a future re-check can tell a changed fact from a changed mood.

**Evidence:** `docs/reference/spikes/litellm-proxy-wire/probe_proxy.py`, run with
[`run.sh`](../reference/spikes/litellm-proxy-wire/run.sh); the full, unedited transcript is
committed beside it as
[`transcript-1.100.1.txt`](../reference/spikes/litellm-proxy-wire/transcript-1.100.1.txt). Every
exchange below is quoted from that file — and a second run through the committed `run.sh`
reproduced it line for line, differing only in the loopback ports, the request ids and the
timings. Nothing in production changed and nothing here runs under `make check`.

> **Corrected 2026-12-24.** 1.100.1 *can* refuse a model it has no price for. Its proxy answers 403
> before the call when the operator sets `block_requests_for_models_without_pricing`, which shipped in
> 1.99.0 and is off by default. The probe never set it, so everything W4 shows is the default
> behaviour. Re-run it with the flag on before relying on the answer to precondition 3. Separately,
> `fail_closed_budget_enforcement` in row 2 makes the operator's cumulative budgets
> strict (since 1.101.0 it also refuses a request whose estimate does not fit). It is not a ceiling a
> caller sets.

**Reads with:** [the leaf spike](spike-litellm-leaf.md) (which asked the same questions of the
*library*), [the transport decision](canonical-router-transport-decision.md) §"What would re-open
this", and [`§5`](../archive/router-hand-built-behaviours.md) — where the verdict for precondition
4 is written down.

---

## The question, stated narrowly

Phase E precondition 4 reads: *"Something reachable from Erlang — a sidecar over the wire, not a
library import — or a reversal of ADR-0004."* It sat UNMET from 2026-08-13 on the grounds that
*"LiteLLM is still a Python library"*. That grounds is true and was never the question: LiteLLM
also ships an **OpenAI-compatible proxy server**, which is wire-reachable by construction.

So the question this spike answers is: **are preconditions 1-3's behaviours exposed THROUGH that
proxy, or only to a library caller?** It had been restated three times and measured zero times.

Two things it is not. It is not an adoption, and it is not a re-check of whether *LiteLLM has*
these behaviours — [the leaf spike](spike-litellm-leaf.md) and §5 own that question, and they
answer it against the library. Confusing the two is what let this sit for a month, so the table
below carries **both** columns and never collapses them: a behaviour LiteLLM lacks entirely is
`not-implemented-upstream`, which decays when upstream ships something; a behaviour it has but
does not expose on the wire is `unreachable`, which decays when it grows an endpoint.

## 1. The three answers

| Precondition | Upstream, as of `1.100.1` | Over the proxy's wire | Evidence |
|---|---|---|---|
| **1 — the terminal rung** that cannot fail | **`not-implemented-upstream`.** There is no terminal-rung concept; a chain that exhausts raises. | **REACHABLE, BUT NOT LITELLM'S.** A never-fails rung mounted through the config (`custom_provider_map`) answers over `/v1/chat/completions`, and a broken rung above it falls through to it — but the rung is agora's ~20 lines running inside the sidecar. | W1, W2 |
| **2 — the per-request, caller-supplied ceiling** | **Split.** The *deployment*-scoped ceiling exists (key / team / user / tag budgets, dollar-denominated, pre-call, `fail_closed_budget_enforcement`). The *caller-supplied, per-request* one does not. | **UNREACHABLE either way, for two different reasons.** The per-request form is not there to reach: three spellings of a ceiling in the request were accepted with `HTTP 200` and **silently ignored** — the call was made and charged. The deployment-scoped form is gated behind a database the probe did not stand up. | W3 |
| **3 — unknown ≠ free** | **Off by default, and not tried** (corrected 2026-12-24). By default an unmapped model prices at zero. | **REACHABLE, AND FAIL-OPEN.** The wire says an unmapped model cost `0.0` and accrued `0.0` spend, and `/model/info` publishes `input_cost_per_token: 0` for it. The only wire-level trace of *unknown* is a header that is **absent** rather than a refusal — and it arrives after the call. | W4 |

**The answer to the question as posed: nothing that preconditions 1-3 ask for is available to a
library caller and withheld from the wire.** What 1 and 3 want is absent on both sides; what 2
wants is absent per-request on both sides. The library/wire distinction — the thing precondition 4
is about — is not what blocks any of them.

## 2. The exchanges

The probe starts the proxy itself, plus a stub OpenAI vendor on loopback, so it needs no API key
and spends nothing. `/ok` answers; `/broken` is a rung that is down. Port numbers differ per run
and are the only part of the transcript a re-run will not reproduce.

```
$ GET http://127.0.0.1:57977/health/readiness
< HTTP 200
< {
  "status": "healthy",
  "db": "Not connected"
}
```

### W0 — the sidecar is wire-reachable at all

The uncontested half of precondition 4, measured rather than assumed: an OpenAI-shaped request
over HTTP, answered, with the proxy's own metadata on the response headers. Nothing about this
exchange requires the caller to be Python.

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}]}
< HTTP 200
< x-litellm-attempted-fallbacks: 0
< x-litellm-attempted-retries: 0
< x-litellm-call-id: 0cd31b31-1a06-4146-8e3e-2ef1b1288f15
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 5.85e-06
< x-litellm-model-api-base: http://127.0.0.1:57976/ok
< x-litellm-model-group: mapped-rung
< x-litellm-model-id: 732116a5df5daeb23cbfca5ab7884b4c7756d2282b0ac6ad8f2b5b5035226123
< x-litellm-model-name: openai/gpt-4o-mini
< x-litellm-overhead-duration-ms: 7.17
< x-litellm-response-cost: 5.85e-06
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 1.6499999999999999e-06
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 5.85e-06
< x-litellm-response-cost-output: 4.2e-06
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 239.035
< x-litellm-version: 1.100.1
< {
  "id": "chatcmpl-stub",
  "created": 1757462400,
  "model": "mapped-rung",
  "object": "chat.completion",
  "choices": [
    {
      "finish_reason": "stop",
      "index": 0,
      "message": {
        "content": "stub answer",
        "role": "assistant",
        "provider_specific_fields": {
          "refusal": null
        }
      },
      "provider_specific_fields": {}
    }
  ],
  "usage": {
    "completion_tokens": 7,
    "prompt_tokens": 11,
    "total_tokens": 18
  }
}
```

### W1 — precondition 1: an exhausted chain ends in an ERROR

`broken-rung` falls back to `also-broken-rung`; both are down.

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "broken-rung", "messages": [{"role": "user", "content": "hello"}]}
< HTTP 500
< x-litellm-call-id: d6370fdc-d1c8-4172-bf45-1e0ebe3ec6ee
< x-litellm-key-spend: 0.0
< x-litellm-response-cost: 0
< x-litellm-timeout: 20
< {
  "error": {
    "message": "litellm.InternalServerError: InternalServerError: OpenAIException - stub vendor is down. Received Model Group=broken-rung\nAvailable Model Group Fallbacks=['also-broken-rung']\nError doing the fallback: litellm.InternalServerError: InternalServerError: OpenAIException - stub vendor is downNo fallback model group found for original model_group=also-broken-rung. Fallbacks=[{'broken-rung': ['also-broken-rung']}, {'broken-above-terminal': ['terminal-placeholder']}]. Received Model Group=also-broken-rung\nAvailable Model Group Fallbacks=None\nError doing the fallback: litellm.InternalServerError: InternalServerError: OpenAIException - stub vendor is downNo fallback model group found for original model_group=also-broken-rung. Fallbacks=[{'broken-rung': ['also-broken-rung']}, {'broken-above-terminal': ['terminal-placeholder']}]",
    "type": null,
    "param": null,
    "code": "500"
  }
}
```

That is `HTTP 500` with an error body — the caller gets no answer. It is the same finding the leaf
spike recorded against the library (exp 3: *"the chain is terminal only because the LAST entry
cannot fail"*), now measured on the wire: a fallback **chain** is not a terminal **rung**, and the
proxy has no notion of one.

### W2 — precondition 1: a never-fails rung is mountable, and it is agora's code

`terminal-placeholder` is [`terminal_rung_handler.py`](../reference/spikes/litellm-proxy-wire/terminal_rung_handler.py)
— ~20 lines of agora's, loaded **inside** the proxy through `litellm_settings.custom_provider_map`.
Called directly it answers:

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "terminal-placeholder", "messages": [{"role": "user", "content": "hello"}]}
< HTTP 200
< x-litellm-attempted-fallbacks: 0
< x-litellm-attempted-retries: 0
< x-litellm-call-id: 1e003be0-30b5-4761-89b5-834db0bab302
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 0.0
< x-litellm-model-group: terminal-placeholder
< x-litellm-model-id: b1ece5e0e5ac8b627badb28cb51ea5575863c67ce9888fecadcc7ae8e9303174
< x-litellm-model-name: agora-terminal/placeholder
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 0.0
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 0.0
< x-litellm-response-cost-output: 0
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 0.722
< x-litellm-version: 1.100.1
< {
  "id": "chatcmpl-18316297-6701-4263-8ab0-6e15c9c0cd59",
  "created": 1789088707,
  "model": "terminal-placeholder",
  "object": "chat.completion",
  "choices": [
    {
      "finish_reason": "stop",
      "index": 0,
      "message": {
        "content": "placeholder: this rung is deterministic, offline and free.",
        "role": "assistant"
      }
    }
  ],
  "usage": {
    "completion_tokens": 0,
    "prompt_tokens": 0,
    "total_tokens": 0
  }
}
```

And a broken rung configured above it falls through to it — note
`x-litellm-attempted-fallbacks: 1` and the `HTTP 200`:

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "broken-above-terminal", "messages": [{"role": "user", "content": "hello"}]}
< HTTP 200
< x-litellm-attempted-fallbacks: 1
< x-litellm-attempted-retries: 0
< x-litellm-call-id: 20e4c5fd-899c-4fef-bd93-785e99124025
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 0.0
< x-litellm-model-group: terminal-placeholder
< x-litellm-model-id: b1ece5e0e5ac8b627badb28cb51ea5575863c67ce9888fecadcc7ae8e9303174
< x-litellm-model-name: agora-terminal/placeholder
< x-litellm-overhead-duration-ms: -0.237
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 0.0
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 0.0
< x-litellm-response-cost-output: 0
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 0.7010000000000001
< x-litellm-version: 1.100.1
< {
  "id": "chatcmpl-babe7add-66a0-4a40-8c09-498b4f37badc",
  "created": 1789088707,
  "model": "placeholder",
  "object": "chat.completion",
  "choices": [
    {
      "finish_reason": "stop",
      "index": 0,
      "message": {
        "content": "placeholder: this rung is deterministic, offline and free.",
        "role": "assistant"
      }
    }
  ],
  "usage": {
    "completion_tokens": 0,
    "prompt_tokens": 0,
    "total_tokens": 0
  }
}
```

**Read this carefully, because it is the finding most easily overstated.** The *mechanism* is
wire-reachable: a caller in any language gets an always-answers rung out of the proxy. The
*guarantee* is not LiteLLM's — the rung that cannot fail is code the deployment supplies, mounted
in a sidecar it operates, and the ladder ordering that reaches it last is agora's config. Swapping
to this proxy would not retire that behaviour; it would relocate it into a Python process on the
request path, which is exactly what
[the transport decision](canonical-router-transport-decision.md) §4 declined for unrelated reasons.

### W3 — precondition 2: no per-request ceiling exists on the wire

Three spellings, all accepted, all ignored, all charged. First, the ceiling in the request body:

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}], "max_budget": 0}
< HTTP 200
< x-litellm-attempted-fallbacks: 0
< x-litellm-attempted-retries: 0
< x-litellm-call-id: d4083aad-52b0-4357-ab64-1ed6abda80af
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 5.85e-06
< x-litellm-model-api-base: http://127.0.0.1:57976/ok
< x-litellm-model-group: mapped-rung
< x-litellm-model-id: 732116a5df5daeb23cbfca5ab7884b4c7756d2282b0ac6ad8f2b5b5035226123
< x-litellm-model-name: openai/gpt-4o-mini
< x-litellm-overhead-duration-ms: 0.597
< x-litellm-response-cost: 5.85e-06
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 1.6499999999999999e-06
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 5.85e-06
< x-litellm-response-cost-output: 4.2e-06
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 1.578
< x-litellm-version: 1.100.1
< {
  "id": "chatcmpl-stub",
  "created": 1757462400,
  "model": "mapped-rung",
  "object": "chat.completion",
  "choices": [
    {
      "finish_reason": "stop",
      "index": 0,
      "message": {
        "content": "stub answer",
        "role": "assistant",
        "provider_specific_fields": {
          "refusal": null
        }
      },
      "provider_specific_fields": {}
    }
  ],
  "usage": {
    "completion_tokens": 7,
    "prompt_tokens": 11,
    "total_tokens": 18
  }
}
```

`HTTP 200`, and `x-litellm-response-cost: 5.85e-06` — `max_budget: 0` did not refuse the rung, did
not fall through, and was not rejected as an unknown parameter. **Silently accepted and ignored is
the worst of the three possible answers**: a caller reading only the status code would believe a
ceiling applied.

The same for a header, and for agora's own denomination (bodies identical to the exchange above;
the full transcript has them):

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> x-litellm-max-budget: 0
> {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}]}
< HTTP 200
< x-litellm-attempted-fallbacks: 0
< x-litellm-attempted-retries: 0
< x-litellm-call-id: dedfac3e-3acb-4a1b-a2a5-9eb2fa16ef83
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 5.85e-06
< x-litellm-model-api-base: http://127.0.0.1:57976/ok
< x-litellm-model-group: mapped-rung
< x-litellm-model-id: 732116a5df5daeb23cbfca5ab7884b4c7756d2282b0ac6ad8f2b5b5035226123
< x-litellm-model-name: openai/gpt-4o-mini
< x-litellm-overhead-duration-ms: 0.515
< x-litellm-response-cost: 5.85e-06
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 1.6499999999999999e-06
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 5.85e-06
< x-litellm-response-cost-output: 4.2e-06
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 1.3339999999999999
< x-litellm-version: 1.100.1
```

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}], "budget_units": 0}
< HTTP 200
< x-litellm-attempted-fallbacks: 0
< x-litellm-attempted-retries: 0
< x-litellm-call-id: 7126b05e-774a-4fbe-ac4b-d867ad0bafe9
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 5.85e-06
< x-litellm-model-api-base: http://127.0.0.1:57976/ok
< x-litellm-model-group: mapped-rung
< x-litellm-model-id: 732116a5df5daeb23cbfca5ab7884b4c7756d2282b0ac6ad8f2b5b5035226123
< x-litellm-model-name: openai/gpt-4o-mini
< x-litellm-overhead-duration-ms: 0.522
< x-litellm-response-cost: 5.85e-06
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 1.6499999999999999e-06
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 5.85e-06
< x-litellm-response-cost-output: 4.2e-06
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 1.57
```

The ceiling LiteLLM *does* have is minted onto a key, not supplied by the caller — and on this
deployment it is unreachable for a second reason:

```
$ POST http://127.0.0.1:57977/key/generate
> {"max_budget": 0.0001, "models": ["mapped-rung"]}
< HTTP 500
< {
  "error": {
    "message": "{'error': 'DB not connected. This endpoint needs a database; set DATABASE_URL to a PostgreSQL connection string (postgresql://...) to enable it. See https://docs.litellm.ai/docs/proxy/virtual_keys'}",
    "type": "internal_server_error",
    "param": "None",
    "code": "500"
  }
}
```

So the pre-call, fail-closed budget enforcement that
[§5 precondition 2](../archive/router-hand-built-behaviours.md) records as *advanced* is real but
**was not exercised here**: it needs a PostgreSQL instance, and it is key/team-scoped in any case,
which is the deployment's ceiling and not the caller's. Corroborating the shape rather than
measuring it: `litellm/proxy/litellm_pre_call_utils.py` reads every budget it enforces off the
authenticated key object (`user_api_key_max_budget`, `user_api_key_team_max_budget`,
`user_api_key_user_max_budget`, `end_user_max_budget`, `model_max_budget`) and the header surface
it parses is timeouts, retries, trace ids and spend-log metadata — there is no budget header among
them. That is a reading, marked as one; W3 is the measurement.

### W4 — precondition 3: the wire charges zero for an unmapped model

Same stub, same tokens (`prompt_tokens: 11`, `completion_tokens: 7`), two rungs. The mapped one:

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}]}
< HTTP 200
< x-litellm-attempted-fallbacks: 0
< x-litellm-attempted-retries: 0
< x-litellm-call-id: bf6f2160-773b-411a-826b-3ad93c91f868
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 5.85e-06
< x-litellm-model-api-base: http://127.0.0.1:57976/ok
< x-litellm-model-group: mapped-rung
< x-litellm-model-id: 732116a5df5daeb23cbfca5ab7884b4c7756d2282b0ac6ad8f2b5b5035226123
< x-litellm-model-name: openai/gpt-4o-mini
< x-litellm-overhead-duration-ms: 0.713
< x-litellm-response-cost: 5.85e-06
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 1.6499999999999999e-06
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 5.85e-06
< x-litellm-response-cost-output: 4.2e-06
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 1.6700000000000002
```

The unmapped one — `openai/agora-probe-unmapped-model-v0`, a name no price map can know:

```
$ POST http://127.0.0.1:57977/v1/chat/completions
> {"model": "unmapped-rung", "messages": [{"role": "user", "content": "hello"}]}
< HTTP 200
< x-litellm-attempted-fallbacks: 0
< x-litellm-attempted-retries: 0
< x-litellm-call-id: e0e94237-405b-4f45-a131-043de6a2bbd2
< x-litellm-callback-duration-ms: 0.0
< x-litellm-key-spend: 0.0
< x-litellm-model-api-base: http://127.0.0.1:57976/ok
< x-litellm-model-group: unmapped-rung
< x-litellm-model-id: b31daf0daa6cca803027a0c60a595e22203fb9623a6b847429a4d25d86c6479c
< x-litellm-model-name: openai/agora-probe-unmapped-model-v0
< x-litellm-overhead-duration-ms: 0.756
< x-litellm-response-cost-discount-amount: 0.0
< x-litellm-response-cost-input: 0.0
< x-litellm-response-cost-margin-amount: 0.0
< x-litellm-response-cost-margin-percent: 0.0
< x-litellm-response-cost-original: 0.0
< x-litellm-response-cost-output: 0.0
< x-litellm-response-cost-tool-usage: 0.0
< x-litellm-response-duration-ms: 2.238
< x-litellm-version: 1.100.1
< {
  "id": "chatcmpl-stub",
  "created": 1757462400,
  "model": "unmapped-rung",
  "object": "chat.completion",
  "choices": [
    {
      "finish_reason": "stop",
      "index": 0,
      "message": {
        "content": "stub answer",
        "role": "assistant",
        "provider_specific_fields": {
          "refusal": null
        }
      },
      "provider_specific_fields": {}
    }
  ],
  "usage": {
    "completion_tokens": 7,
    "prompt_tokens": 11,
    "total_tokens": 18
  }
}
```

`x-litellm-key-spend: 0.0`, `x-litellm-response-cost-original: 0.0`, and the aggregate
`x-litellm-response-cost` header is **not present at all** where the mapped rung carried
`5.85e-06`. That absence is the only wire-level trace that the price was *unknown* rather than
*zero* — it is not an error, not a refusal, and it arrives with the response, after the vendor has
already been dialed. A ceiling cannot be enforced with it.

What the proxy publishes about the same rung before anyone calls it is unambiguous:

```
$ GET http://127.0.0.1:57977/model/info
< HTTP 200
< {
  "data": [
    {
      "model_name": "mapped-rung",
      "input_cost_per_token": 1.5e-07,
      "output_cost_per_token": 6e-07
    },
    {
      "model_name": "unmapped-rung",
      "input_cost_per_token": 0,
      "output_cost_per_token": 0
    }
  ]
}
```

`input_cost_per_token: 0` — *free* where it means *unknown*, on the wire, exactly as
`cost_per_token` reports it to a library caller (leaf spike exp 6) and as
[`BerriAI/litellm#30198`](https://github.com/BerriAI/litellm/issues/30198) reports it upstream.

## 3. What was not measured

Named so the next re-check knows what it inherits rather than re-deriving it.

* **Key/team/tag budgets, and `fail_closed_budget_enforcement` with them.** They require
  `DATABASE_URL` pointing at PostgreSQL (W3's last exchange is the refusal). They are
  deployment-scoped, so they cannot answer precondition 2's *caller-supplied* half whatever they
  do — but *how* they fail closed is unmeasured here.
* **Streaming, the non-text modalities, and the `/v1/audio/music-generations` route** agora
  ladders. The leaf spike's N7 (music has no LiteLLM surface at all) was not re-checked.
* **Anything about performance, the sidecar's failure domain, or operating it.**
  [The transport decision](canonical-router-transport-decision.md) §1 and §2 own those, and this
  spike does not revisit them.
* **The other three preconditions' upstream state.** §5 owns that and was re-checked on
  2026-09-10; this spike deliberately did not re-litigate it.

## 4. What this settles

**Precondition 4's first branch is MET as of 2026-09-10**: a wire-reachable sidecar exists, an
Erlang caller needs no library import to use it, and ADR-0004 is untouched by saying so. The
standing grounds — *"LiteLLM is still a Python library"* — is retired as an answer, because the
proxy is not one.

**It unparks nothing.** Precondition 4 is necessary and not sufficient, and preconditions 1 and 3
are UNMET as of the same date (1: an exhausted chain raises, W1; 3: an unmapped model prices at
zero by default, W4), with 2 advanced but unmet in its denomination. The verdict of record lives in
[`§5`](../archive/router-hand-built-behaviours.md), not here.

**And it is re-runnable.** `./docs/reference/spikes/litellm-proxy-wire/run.sh` against a newer
`LITELLM_VERSION` re-answers all three questions in about a minute, which is the point: the next
re-check of this precondition is a command, not an expedition.
