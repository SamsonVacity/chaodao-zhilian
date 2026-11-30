"""LLM 驱动：OpenAI 兼容 /chat/completions，流式。零依赖（urllib）。"""

import json
import urllib.error
import urllib.request
from typing import Iterator, List

from .config import config


class LLMError(RuntimeError):
    pass


def _post(messages: List[dict], stream: bool):
    payload = {
        "model": config.llm_model,
        "messages": messages,
        "stream": stream,
        "temperature": config.llm_temperature,
    }
    req = urllib.request.Request(
        config.llm_base_url.rstrip("/") + "/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config.llm_api_key or 'none'}",
        },
        method="POST",
    )
    try:
        return urllib.request.urlopen(req, timeout=config.llm_timeout)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:500]
        raise LLMError(f"模型接口 {e.code}：{body}") from e
    except urllib.error.URLError as e:
        raise LLMError(
            f"连不上模型接口 {config.llm_base_url}（{e.reason}）。"
            f"检查 DRAMA_LLM_BASE_URL 与本地模型服务是否启动。"
        ) from e


def stream(messages: List[dict]) -> Iterator[str]:
    """逐块产出增量文本。上游不是流式也兼容（会一次性吐出）。"""
    resp = _post(messages, stream=True)
    buf = b""
    with resp:
        for raw in resp:
            buf += raw
            while b"\n" in buf:
                line, buf = buf.split(b"\n", 1)
                line = line.strip()
                if not line or not line.startswith(b"data:"):
                    continue
                data = line[5:].strip()
                if data == b"[DONE]":
                    return
                try:
                    obj = json.loads(data.decode("utf-8", "replace"))
                except json.JSONDecodeError:
                    continue
                choices = obj.get("choices") or [{}]
                delta = (choices[0].get("delta") or {}).get("content")
                if delta:
                    yield delta


def complete(messages: List[dict]) -> str:
    return "".join(stream(messages))


def probe() -> dict:
    """探活：/models 能通就说明地址和密钥对得上。"""
    req = urllib.request.Request(
        config.llm_base_url.rstrip("/") + "/models",
        headers={"Authorization": f"Bearer {config.llm_api_key or 'none'}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        names = [m.get("id") for m in data.get("data", [])][:20]
        return {"ok": True, "models": names}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)[:200]}
