#!/usr/bin/env python3
"""Ask LiteLLM's PROXY SERVER the three questions Phase E precondition 4 kept restating.

Everything here is measured over the wire: the probe starts `litellm --config`, and every
experiment is an HTTP request to it. No LiteLLM symbol is imported by the probe itself, because
the question is exactly whether a non-Python caller (the Erlang router) can reach these
behaviours. The one Python file that is loaded — `terminal_rung_handler.py` — runs INSIDE the
proxy, mounted through its config, which is what makes it evidence rather than a shortcut.

The upstream vendors are a stub OpenAI server this file also starts, so the transcript is
reproducible with no API key and no spend.

Run it through `run.sh`, which pins the version under test.
"""

import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
MASTER_KEY = "sk-agora-probe"

# A model name no price map can know. If the transcript ever prices it, the map grew a row.
UNMAPPED_MODEL = "agora-probe-unmapped-model-v0"
MAPPED_MODEL = "gpt-4o-mini"


# ---------------------------------------------------------------- stub vendor


class StubVendor(BaseHTTPRequestHandler):
    """The OpenAI wire, minus the vendor. /ok answers; /broken is a rung that is down."""

    protocol_version = "HTTP/1.1"

    def log_message(self, *args):  # keep the transcript to the experiments
        pass

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length) or b"{}")
        if self.path.startswith("/broken"):
            return self._send(500, {"error": {"message": "stub vendor is down", "type": "server_error"}})
        return self._send(
            200,
            {
                "id": "chatcmpl-stub",
                "object": "chat.completion",
                "created": 1757462400,
                "model": body.get("model", "unknown"),
                "choices": [
                    {"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "stub answer"}}
                ],
                "usage": {"prompt_tokens": 11, "completion_tokens": 7, "total_tokens": 18},
            },
        )

    def _send(self, status, payload):
        raw = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


# ---------------------------------------------------------------- wire helpers


def call(method, url, payload=None, headers=None, timeout=60):
    """One HTTP exchange, returned whole — status, headers and body, success or failure."""
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(url, data=data, method=method)
    request.add_header("Authorization", f"Bearer {MASTER_KEY}")
    if data is not None:
        request.add_header("Content-Type", "application/json")
    for key, value in (headers or {}).items():
        request.add_header(key, value)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, dict(response.headers), response.read().decode()
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers), exc.read().decode()
    except Exception as exc:  # a transport failure is itself an answer
        return None, {}, f"{type(exc).__name__}: {exc}"


def show(method, url, payload=None, headers=None, status=None, response_headers=None, body=None):
    print(f"\n$ {method} {url}")
    if headers:
        for key, value in headers.items():
            print(f"> {key}: {value}")
    if payload is not None:
        print("> " + json.dumps(payload))
    print(f"< HTTP {status}")
    # Every x-litellm-* header, including the ones that are ABSENT by their absence — a cost
    # header that is missing and a cost header that reads 0 are different answers.
    for name, value in sorted((response_headers or {}).items()):
        if name.lower().startswith("x-litellm-"):
            print(f"< {name}: {value}")
    try:
        print("< " + json.dumps(json.loads(body), indent=2)[:1600])
    except Exception:
        print("< " + str(body)[:1600])


def exchange(method, url, payload=None, headers=None, timeout=60):
    status, response_headers, body = call(method, url, payload, headers, timeout)
    show(method, url, payload, headers, status, response_headers, body)
    return status, response_headers, body


def heading(text):
    print(f"\n\n{'=' * 78}\n{text}\n{'=' * 78}")


# ---------------------------------------------------------------- the run


CONFIG = """
model_list:
  - model_name: mapped-rung
    litellm_params:
      model: openai/{mapped}
      api_base: http://127.0.0.1:{stub}/ok
      api_key: sk-stub
  - model_name: unmapped-rung
    litellm_params:
      model: openai/{unmapped}
      api_base: http://127.0.0.1:{stub}/ok
      api_key: sk-stub
  - model_name: broken-rung
    litellm_params:
      model: openai/{mapped}
      api_base: http://127.0.0.1:{stub}/broken
      api_key: sk-stub
  - model_name: also-broken-rung
    litellm_params:
      model: openai/{mapped}
      api_base: http://127.0.0.1:{stub}/broken
      api_key: sk-stub
  - model_name: broken-above-terminal
    litellm_params:
      model: openai/{mapped}
      api_base: http://127.0.0.1:{stub}/broken
      api_key: sk-stub
  - model_name: terminal-placeholder
    litellm_params:
      model: agora-terminal/placeholder

litellm_settings:
  num_retries: 0
  request_timeout: 20
  custom_provider_map:
    - provider: agora-terminal
      custom_handler: terminal_rung_handler.agora_terminal

router_settings:
  num_retries: 0
  fallbacks:
    - broken-rung: ["also-broken-rung"]
    - broken-above-terminal: ["terminal-placeholder"]

general_settings:
  master_key: {master_key}
"""


def main() -> int:
    stub_port, proxy_port = free_port(), free_port()
    stub = ThreadingHTTPServer(("127.0.0.1", stub_port), StubVendor)
    threading.Thread(target=stub.serve_forever, daemon=True).start()

    workdir = tempfile.mkdtemp(prefix="agora-proxy-probe-")
    config_path = os.path.join(workdir, "config.yaml")
    with open(config_path, "w") as handle:
        handle.write(
            CONFIG.format(
                stub=stub_port, mapped=MAPPED_MODEL, unmapped=UNMAPPED_MODEL, master_key=MASTER_KEY
            )
        )

    env = dict(os.environ, PYTHONPATH=HERE + os.pathsep + os.environ.get("PYTHONPATH", ""))
    log_path = os.path.join(workdir, "proxy.log")
    log = open(log_path, "w")
    proxy = subprocess.Popen(
        [
            os.path.join(os.path.dirname(sys.executable), "litellm"),
            "--config", config_path,
            "--port", str(proxy_port),
            "--num_workers", "1",
        ],
        stdout=log,
        stderr=subprocess.STDOUT,
        env=env,
        cwd=workdir,
    )

    base = f"http://127.0.0.1:{proxy_port}"
    try:
        deadline = time.time() + 180
        while time.time() < deadline:
            if proxy.poll() is not None:
                print("the proxy exited before it was ready; tail of its log:")
                log.flush()
                print(open(log_path).read()[-3000:])
                return 1
            status, _, _ = call("GET", f"{base}/health/readiness", timeout=5)
            if status == 200:
                break
            time.sleep(1)
        else:
            print("the proxy never became ready")
            return 1

        print(f"# LiteLLM proxy on {base} · stub vendor on http://127.0.0.1:{stub_port}")
        exchange("GET", f"{base}/health/readiness")

        heading("W0 — the sidecar is wire-reachable at all (the uncontested half of precondition 4)")
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}]},
        )

        heading("W1 — precondition 1: does an exhausted chain end in an ANSWER or in an ERROR?")
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            {"model": "broken-rung", "messages": [{"role": "user", "content": "hello"}]},
        )

        heading("W2 — precondition 1: is a never-fails rung reachable over the wire, and whose code is it?")
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            # called directly
            {"model": "terminal-placeholder", "messages": [{"role": "user", "content": "hello"}]},
        )
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            # reached by falling through from a rung that is down
            {"model": "broken-above-terminal", "messages": [{"role": "user", "content": "hello"}]},
        )

        heading("W3 — precondition 2: is there a PER-REQUEST, caller-supplied ceiling on the wire?")
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            # the ceiling in the body
            {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}], "max_budget": 0},
        )
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            # the ceiling in a header
            {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}]},
            headers={"x-litellm-max-budget": "0"},
        )
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            # the ceiling in agora's own denomination
            {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}], "budget_units": 0},
        )
        exchange(
            "POST",
            # the ceiling the proxy DOES have: minted onto a key, not supplied by the caller
            f"{base}/key/generate",
            {"max_budget": 0.0001, "models": ["mapped-rung"]},
        )

        heading("W4 — precondition 3: what does the wire charge for an UNMAPPED model?")
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            {"model": "mapped-rung", "messages": [{"role": "user", "content": "hello"}]},
        )
        exchange(
            "POST",
            f"{base}/v1/chat/completions",
            # the same request, the same tokens, a model no price map can know
            {"model": "unmapped-rung", "messages": [{"role": "user", "content": "hello"}]},
        )
        status, _, body = call("GET", f"{base}/model/info")
        try:
            infos = json.loads(body)["data"]
            trimmed = [
                {
                    "model_name": entry["model_name"],
                    "input_cost_per_token": entry.get("model_info", {}).get("input_cost_per_token"),
                    "output_cost_per_token": entry.get("model_info", {}).get("output_cost_per_token"),
                }
                for entry in infos
                if entry["model_name"] in ("mapped-rung", "unmapped-rung")
            ]
            body = json.dumps({"data": trimmed})
        except Exception:
            pass
        show("GET", f"{base}/model/info", status=status, body=body)
        return 0
    finally:
        proxy.terminate()
        try:
            proxy.wait(timeout=20)
        except subprocess.TimeoutExpired:
            proxy.kill()
        log.close()
        stub.shutdown()


if __name__ == "__main__":
    sys.exit(main())
