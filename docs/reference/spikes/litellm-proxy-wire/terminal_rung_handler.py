"""A never-fails rung, mounted INSIDE the LiteLLM proxy via `custom_provider_map`.

This file exists to separate two answers the proxy question keeps conflating:

* whether a caller can *reach* a terminal rung over the proxy's wire API, and
* whether LiteLLM *ships* one.

It is agora's ~20 lines, not LiteLLM's — the probe mounts it only to establish that the
mechanism is wire-reachable, and the transcript records the invariant as
`not-implemented-upstream` either way. See `docs/explanation/spike-litellm-proxy-wire.md`.
"""

import litellm
from litellm import CustomLLM
from litellm.types.utils import ModelResponse


_BODY = "placeholder: this rung is deterministic, offline and free."


def _answer(model: str) -> ModelResponse:
    return ModelResponse(
        model=model,
        choices=[{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": _BODY}}],
        usage={"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    )


class AgoraTerminalRung(CustomLLM):
    def completion(self, *args, **kwargs) -> ModelResponse:  # type: ignore[override]
        return _answer(kwargs.get("model", "placeholder"))

    async def acompletion(self, *args, **kwargs) -> ModelResponse:  # type: ignore[override]
        return _answer(kwargs.get("model", "placeholder"))


agora_terminal = AgoraTerminalRung()

# The proxy loads this module through `custom_provider_map`; registering the provider on
# import keeps the handler reachable no matter which of the two paths resolves it first.
if not any(entry.get("provider") == "agora-terminal" for entry in litellm.custom_provider_map):
    litellm.custom_provider_map = [*litellm.custom_provider_map, {"provider": "agora-terminal", "custom_handler": agora_terminal}]
