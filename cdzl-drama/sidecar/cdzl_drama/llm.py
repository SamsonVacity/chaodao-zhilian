"""LLM 驱动：OpenAI 兼容 /chat/completions + Anthropic Messages API，流式。零依赖（urllib）。"""

import http.client
import json
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Iterator, List, Optional

from .config import config


class LLMError(RuntimeError):
    pass


class StreamAborted(Exception):
    """调用方主动停止流式读取（非传输故障），上游响应连接会被立即关闭。"""


class _TransportError(LLMError):
    """连接建立阶段的失败：retryable=True 表示超时/连接失败/5xx，可切备用渠道。"""

    def __init__(self, message: str, retryable: bool = False):
        super().__init__(message)
        self.retryable = retryable


# 最近一次调用的渠道情况（线程局部）：primary 主渠道 / backup 备用渠道 / cloud 云端增强。
_channel_state = threading.local()


def channel_info() -> dict:
    c = getattr(_channel_state, "value", None)
    return dict(c) if isinstance(c, dict) else {"channel": "primary", "fallback_reason": ""}


def _set_channel(channel: str, reason: str = "") -> None:
    _channel_state.value = {"channel": channel, "fallback_reason": reason or ""}


# 最近一次流式响应的结束原因（OpenAI finish_reason / Anthropic stop_reason）。
# 线程局部：sidecar 每个请求一个线程，互不串。`length` 表示输出撞到 max_tokens
# 被截断 —— 半截文档不能写进项目，也不能谎称生成成功。
_finish_state = threading.local()


def finish_reason() -> str:
    """当前线程最近一次模型调用的结束原因；空串表示上游没给/尚未调用。"""
    return getattr(_finish_state, "value", "") or ""


def _set_finish_reason(reason: str) -> None:
    _finish_state.value = reason or ""


# 最近一次模型调用的 token 用量（线程局部）。上游没返回 usage 时为 None。
_usage_state = threading.local()


def usage() -> dict:
    """当前线程最近一次模型调用的 token 用量；未知时返回空 dict（键含 prompt/completion/total）。"""
    u = getattr(_usage_state, "value", None)
    return dict(u) if isinstance(u, dict) else {}


def _record_usage(u: dict) -> None:
    if not isinstance(u, dict):
        return
    cur = getattr(_usage_state, "value", None)
    cur = dict(cur) if isinstance(cur, dict) else {}
    pt = u.get("prompt_tokens", u.get("input_tokens"))
    ct = u.get("completion_tokens", u.get("output_tokens"))
    tt = u.get("total_tokens")
    if isinstance(pt, (int, float)) and pt >= 0:
        cur["prompt_tokens"] = int(pt)
    if isinstance(ct, (int, float)) and ct >= 0:
        cur["completion_tokens"] = int(ct)
    if isinstance(tt, (int, float)) and tt >= 0:
        cur["total_tokens"] = int(tt)
    elif "prompt_tokens" in cur or "completion_tokens" in cur:
        cur["total_tokens"] = cur.get("prompt_tokens", 0) + cur.get("completion_tokens", 0)
    if cur:
        _usage_state.value = cur


def _is_anthropic(provider: str = "") -> bool:
    return ((provider or config.llm_provider or "").lower()) == "anthropic"


def _anthropic_messages(messages: List[dict]) -> List[dict]:
    """Anthropic 要求 system 单独放在顶层，不能混在 messages 里。"""
    system_parts = [m.get("content", "") for m in messages if m.get("role") == "system"]
    convo = [m for m in messages if m.get("role") != "system"]
    out = [{"role": m.get("role", "user"), "content": m.get("content", "")} for m in convo]
    if system_parts:
        out.insert(0, {"role": "system", "content": "\n\n".join(system_parts)})
    return out


def usage_tag(project: str, stage, episode: str = "") -> str:
    """这次调模型是「哪个项目、哪一步」干的，给模型网关记账用。

    形如 drama:<项目>:<阶段>[:<分集>]，只含 ASCII：项目名里有中文，
    走 percent-encoding（HTTP 头放不下非 ASCII 字符），网关那边再解回来。
    直连外部模型时这个头没人看，不影响调用。
    """
    stage_id = stage.id if hasattr(stage, "id") else str(stage or "")
    parts = ["drama", urllib.parse.quote(str(project or ""), safe=""), stage_id]
    if episode:
        parts.append(urllib.parse.quote(str(episode), safe=""))
    return ":".join(parts)[:120]


def _can_failover(err: Exception, override: Optional[dict]) -> bool:
    """只在「主渠道、非云端 override、开了降级开关、配置了备用地址、且是超时/连接失败/5xx」时降级。

    内容问题（400 参数错 / 401 密钥错 / 403 无权 / 404 模型不存在 / 422 格式）绝不自动换渠道：
    换了渠道同样会失败，反而掩盖真实报错。备用渠道请求本身也不再递归降级。
    """
    if override is not None:
        return False
    if not getattr(config, "llm_failover", True):
        return False
    backup = (getattr(config, "llm_backup_base_url", "") or "").strip()
    if not backup or backup == (config.llm_base_url or "").strip():
        return False
    if isinstance(err, _TransportError) and err.retryable:
        return True
    return False


def _is_reasoning_param_error(err: Exception) -> bool:
    """上游拒绝了 reasoning_effort 取值（含网关把上游 400 包成 503 的情况）。"""
    norm = re.sub(r"[^a-z0-9]", "", str(err).lower())
    if "reasoningeffort" not in norm:
        return False
    return any(k in norm for k in ("invalid", "shouldbe", "unsupported", "notsupport", "400"))


_RATE_LIMIT_RETRY_DELAYS = (8.0, 16.0, 25.0)


def _is_rate_limit_error(err: Exception) -> bool:
    """上游 TPM / RPM 限流（含网关把上游 429 包装成 503 返回的情况）。"""
    s = str(err).lower()
    return any(
        k in s
        for k in (
            "http 429", "tpm exhausted", "resource pool instance", "quota_exceeded",
            "rate limit", "rate_limit", "too many requests", "限流",
        )
    )


def _sleep_or_stopped(seconds: float) -> bool:
    """退避睡眠：每 0.5s 检查一次停止信号，被停止返回 False。"""
    se = getattr(_stream_hooks, "stop_event", None)
    deadline = time.monotonic() + max(0.0, seconds)
    while True:
        if _is_stopped(se):
            return False
        rem = deadline - time.monotonic()
        if rem <= 0:
            return True
        if se is not None and hasattr(se, "wait"):
            if se.wait(min(0.5, rem)):
                return False
        else:
            time.sleep(min(0.5, rem))


def _extract_error_message(raw: str) -> str:
    """错误响应若是 JSON（如网关返回的 {message, error, statusCode}），只取可读的 message，避免甩原始 JSON 给用户。"""
    s = (raw or "").strip()
    if not s:
        return "未返回错误详情"
    try:
        obj = json.loads(s)
    except Exception:
        return s
    if isinstance(obj, dict):
        msg = obj.get("message")
        if isinstance(msg, str) and msg.strip():
            return _unwrap_nested_http_error(msg.strip())
        if isinstance(msg, list) and msg:
            return "；".join(str(x) for x in msg)
        err = obj.get("error")
        if isinstance(err, dict) and isinstance(err.get("message"), str) and err["message"].strip():
            return _unwrap_nested_http_error(err["message"].strip())
        if isinstance(err, str) and err.strip() and err not in ("Service Unavailable", "Internal Server Error"):
            return err.strip()
    return _unwrap_nested_http_error(s)


def _unwrap_nested_http_error(msg: str) -> str:
    """网关把上游 4xx/5xx 包成「模型 X 调用失败：HTTP 429: {...}」时，取出内层可读 message。"""
    m = re.search(r"HTTP\s+(\d{3})\s*[:：]\s*(\{.*\})", msg, re.S)
    if not m:
        return msg
    try:
        inner = json.loads(m.group(2))
    except Exception:  # noqa: BLE001
        return msg
    if isinstance(inner, dict):
        e_obj = inner.get("error") if isinstance(inner.get("error"), dict) else {}
        imsg = e_obj.get("message") or inner.get("message")
        if isinstance(imsg, str) and imsg.strip():
            return f"HTTP {m.group(1)}：{imsg.strip()}"
    return msg


def _post_once(
    base_url: str,
    api_key: str,
    model: str,
    max_tokens: int,
    provider: str,
    messages: List[dict],
    stream: bool,
    with_usage_opt: bool,
    tag: str,
    reasoning_effort: Optional[str] = None,
):
    if _is_anthropic(provider):
        payload = {
            "model": model,
            "messages": _anthropic_messages(messages),
            "stream": stream,
            "max_tokens": max_tokens,
            "temperature": config.llm_temperature,
        }
        headers = {
            "Content-Type": "application/json",
            "x-api-key": api_key or "",
            "anthropic-version": "2023-06-01",
        }
        url = base_url.rstrip("/") + "/messages"
    else:
        payload = {
            "model": model,
            "messages": messages,
            "stream": stream,
            "temperature": config.llm_temperature,
            # 外部 API 不设上限会一直生成到自然结束，纯 CPU 上能跑 5 分钟以上，
            # 费用也不可控，所以显式给上限。
            "max_tokens": max_tokens,
        }
        if stream and with_usage_opt:
            # 让 OpenAI 兼容网关在流末尾回传 token usage（不认该参数的 400 由 stream() 降级重发）
            payload["stream_options"] = {"include_usage": True}
        eff = config.llm_reasoning_effort if reasoning_effort is None else reasoning_effort
        if eff:
            payload["reasoning_effort"] = eff
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key or 'none'}",
        }
        url = base_url.rstrip("/") + "/chat/completions"

    if tag:
        headers["X-CDZL-Tag"] = tag
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST"
    )
    try:
        return urllib.request.urlopen(req, timeout=config.llm_timeout)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        body = _extract_error_message(raw)[:500]
        prefix = f"模型接口 {e.code}：" if not body.startswith("HTTP ") else ""
        raise _TransportError(
            f"{prefix}{body}", retryable=(500 <= int(e.code) < 600)
        ) from e
    except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException) as e:
        reason = getattr(e, "reason", None) or str(e)
        raise _TransportError(
            f"连不上模型接口 {base_url}（{reason}）。检查模型服务是否启动或网络超时。",
            retryable=True,
        ) from e


def _post(
    messages: List[dict],
    stream: bool,
    stage=None,
    tag: str = "",
    with_usage_opt: bool = False,
    override: Optional[dict] = None,
):
    ov = override or {}
    base = (ov.get("base_url") or config.llm_base_url or "").strip()
    model = (ov.get("model") or config.model_for(stage) or "").strip()
    if not base or not model:
        raise LLMError("未接入模型：请先配置模型接口（base_url 与 model）")
    max_tokens = int(ov.get("max_tokens") or config.max_tokens_for(stage))
    key = ov.get("api_key") if "api_key" in ov else config.llm_api_key
    provider = ov.get("provider") or config.llm_provider
    # override 显式指定 reasoning_effort（含空串表示不携带）时优先，否则用全局档位
    if "reasoning_effort" in ov:
        eff = str(ov.get("reasoning_effort") or "").strip().lower()
    else:
        eff = (getattr(config, "llm_reasoning_effort", "") or "").strip().lower()

    try:
        rl_attempt = 0
        while True:
            try:
                try:
                    resp = _post_once(
                        base, key or "", model, max_tokens, provider, messages, stream, with_usage_opt, tag,
                        reasoning_effort=eff,
                    )
                except LLMError as e:
                    # 给本地模型配的 none 等档位，云端模型可能只收 low/high/max：报档位错时去掉该参数重发一次
                    if not eff or not _is_reasoning_param_error(e):
                        raise
                    eff = ""
                    resp = _post_once(
                        base, key or "", model, max_tokens, provider, messages, stream, with_usage_opt, tag,
                        reasoning_effort="",
                    )
                break
            except _TransportError as e:
                # 云端 override 没有备用渠道兜底，上游 TPM/RPM 限流时短暂退避重试（普通 4xx/5xx 不重试）
                if override is None or rl_attempt >= len(_RATE_LIMIT_RETRY_DELAYS) or not _is_rate_limit_error(e):
                    raise
                delay = _RATE_LIMIT_RETRY_DELAYS[rl_attempt]
                rl_attempt += 1
                print(
                    f"[cdzl-drama] 云端上游限流（{e}），{int(delay)}s 后重试第 {rl_attempt} 次",
                    file=sys.stderr, flush=True,
                )
                if not _sleep_or_stopped(delay):
                    raise StreamAborted("限流等待中被停止")
        if ov.get("channel_label"):
            _set_channel(str(ov["channel_label"]), "")
        else:
            _set_channel("primary", "")
        return resp
    except LLMError as e:
        if not _can_failover(e, override):
            raise
        b_base = config.llm_backup_base_url.strip()
        b_key = config.llm_backup_api_key or config.llm_api_key
        b_model = config.llm_backup_model or model
        try:
            resp = _post_once(
                b_base, b_key or "", b_model, max_tokens, config.llm_provider,
                messages, stream, with_usage_opt, tag, reasoning_effort=eff,
            )
            _set_channel("backup", str(e)[:200])
            return resp
        except LLMError as be:
            raise LLMError(f"主渠道失败（{e}）；备用渠道也失败（{be}）") from be


_stream_hooks = threading.local()


def set_stream_hooks(stop_event=None, on_reasoning=None) -> None:
    """给当前线程的流式调用挂接「停止事件」与「思考回调」，不改 llm.stream 的调用参数。

    既保持老代码对 llm.stream 的 mock 兼容，又能让 _iter_sse 在思考阶段（无正文 delta）
    立即响应停止并把思考增量回报出去。调用方须在 finally 里调 set_stream_hooks() 清空，
    避免线程池复用线程时把旧钩子泄漏给下一次请求。
    """
    _stream_hooks.stop_event = stop_event
    _stream_hooks.on_reasoning = on_reasoning


def _is_stopped(stop_event) -> bool:
    return bool(stop_event is not None and getattr(stop_event, "is_set", None) and stop_event.is_set())


def _iter_sse(resp, stop_event=None, on_reasoning=None) -> Iterator[str]:
    """从 SSE 字节流里逐块产出正文增量文本（兼容 OpenAI / Anthropic 两种事件格式）。

    防半截稿铁律：必须收到结束标记（[DONE]/finish_reason/stop_reason/message_stop）才算结束。
    - stop_event 命中（含线程局部钩子传入）时抛 StreamAborted，借 with resp 立即断开上游连接。
    - 网关 chatcmpl-thinking-* 合成兜底补丁不当作模型正文（思考已从原始 reasoning 收齐）。
    - 思考兜底成正文仅限非 length 的正常收尾；length 截断时思考只是没写完的草稿，不落盘。
    """
    se = stop_event if stop_event is not None else getattr(_stream_hooks, "stop_event", None)
    ocb = on_reasoning if on_reasoning is not None else getattr(_stream_hooks, "on_reasoning", None)
    buf = b""
    pending_reasoning: List[str] = []
    emitted_any = False
    completed = False
    stop_stream = False

    with resp:
        while not stop_stream:
            if _is_stopped(se):
                raise StreamAborted("已停止生成")
            try:
                raw = resp.read1(4096) if hasattr(resp, "read1") else resp.read(4096)
            except (http.client.HTTPException, OSError, TimeoutError) as e:
                if _is_stopped(se):
                    raise StreamAborted("已停止生成") from e
                raise LLMError(f"模型流读取中断：{e}；本次产出按失败处理，不落盘") from e
            if _is_stopped(se):
                raise StreamAborted("已停止生成")
            if not raw:
                break
            buf += raw
            while b"\n" in buf and not stop_stream:
                if _is_stopped(se):
                    raise StreamAborted("已停止生成")
                line, buf = buf.split(b"\n", 1)
                line = line.strip()
                if not line or line.startswith(b":"):
                    continue
                if not line.startswith(b"data:"):
                    # Anthropic 用 event: 行标识事件类型，data 行内容已足够
                    continue

                data = line[5:].strip()
                if data == b"[DONE]":
                    completed = True
                    stop_stream = True
                    break
                try:
                    obj = json.loads(data.decode("utf-8", "replace"))
                except json.JSONDecodeError:
                    continue
                if not isinstance(obj, dict):
                    continue

                # 网关/上游在 SSE 里下发的错误事件（如超时掐断、上游异常）
                if obj.get("error") or obj.get("type") == "error":
                    err_obj = obj.get("error") or obj.get("message") or obj
                    if isinstance(err_obj, dict):
                        msg = err_obj.get("message") or json.dumps(err_obj, ensure_ascii=False)[:300]
                    else:
                        msg = str(err_obj)[:300]
                    raise LLMError(f"模型流返回错误事件：{msg}；本次产出不予落盘")

                # token 用量（OpenAI 末尾 chunk 或 Anthropic message_delta）
                u_obj = obj.get("usage")
                if isinstance(u_obj, dict):
                    _record_usage(u_obj)
                msg_obj = obj.get("message")
                if isinstance(msg_obj, dict) and isinstance(msg_obj.get("usage"), dict):
                    _record_usage(msg_obj["usage"])

                # ---------- OpenAI 格式 ----------
                choices = obj.get("choices")
                if choices:
                    reason = choices[0].get("finish_reason")
                    if isinstance(reason, str) and reason:
                        _set_finish_reason(reason)
                        completed = True
                    is_gateway_fallback = str(obj.get("id") or "").startswith("chatcmpl-thinking-")
                    delta = choices[0].get("delta") or {}
                    content = "" if is_gateway_fallback else delta.get("content")
                    reasoning = delta.get("reasoning_content") or delta.get("reasoning") or ""
                    if content:
                        emitted_any = True
                        yield content
                    elif reasoning:
                        pending_reasoning.append(reasoning)
                        if ocb is not None:
                            try:
                                ocb(reasoning)
                            except Exception:  # noqa: BLE001
                                pass
                    continue

                # ---------- Anthropic 格式 ----------
                etype = obj.get("type")
                if etype == "message_delta":
                    stop = (obj.get("delta") or {}).get("stop_reason") or obj.get("stop_reason")
                    if stop == "max_tokens":
                        _set_finish_reason("length")
                        completed = True
                    elif isinstance(stop, str) and stop:
                        _set_finish_reason(stop)
                        completed = True
                elif etype == "content_block_delta":
                    delta = obj.get("delta") or {}
                    text = delta.get("text")
                    thinking = delta.get("thinking")
                    if text:
                        emitted_any = True
                        yield text
                    elif thinking:
                        pending_reasoning.append(thinking)
                        if ocb is not None:
                            try:
                                ocb(thinking)
                            except Exception:  # noqa: BLE001
                                pass
                elif etype == "message_stop":
                    completed = True
                    stop_stream = True
                    break

    if not completed:
        raise LLMError(
            "模型输出流中途断开：未收到结束标记（[DONE]/finish_reason），"
            "疑似网关超时掐断或上游连接中断；本次半截产出不予落盘"
        )

    # 思考兜底成正文仅限非截断的正常收尾；length 时思考只是没写完的草稿，不能冒充文档。
    if (
        not emitted_any
        and pending_reasoning
        and config.llm_fallback_reasoning
        and finish_reason() != "length"
    ):
        yield "".join(pending_reasoning)


def stream(
    messages: List[dict],
    stage=None,
    tag: str = "",
    override: Optional[dict] = None,
    stop_event=None,
) -> Iterator[str]:
    """逐块产出增量正文文本。上游不是流式也兼容（会一次性吐出）。

    override 可单次覆盖 model / max_tokens / base_url / api_key（如云端强模型重跑当前步），
    不改全局 config；override 模式下不自动切备用渠道，避免云端请求悄悄落回本地。
    """
    _set_finish_reason("")
    _usage_state.value = {}
    _set_channel("primary", "")
    prev_se = getattr(_stream_hooks, "stop_event", None)
    if stop_event is not None:
        _stream_hooks.stop_event = stop_event
    try:
        try:
            if override is not None:
                resp = _post(messages, stream=True, stage=stage, tag=tag, with_usage_opt=True, override=override)
            else:
                resp = _post(messages, stream=True, stage=stage, tag=tag, with_usage_opt=True)
        except LLMError as e:
            msg = str(e)
            # 部分本地推理服务 / 老网关严格校验字段，不认 stream_options 会报 400：去掉后重发一次
            if any(k in msg.lower() for k in ("stream_options", "include_usage", "extra_forbidden", "unexpected keyword")):
                if override is not None:
                    resp = _post(messages, stream=True, stage=stage, tag=tag, with_usage_opt=False, override=override)
                else:
                    resp = _post(messages, stream=True, stage=stage, tag=tag, with_usage_opt=False)
            else:
                raise
        yield from _iter_sse(resp, stop_event=stop_event)
    finally:
        if stop_event is not None:
            _stream_hooks.stop_event = prev_se


def complete(messages: List[dict], stage=None, tag: str = "", override: Optional[dict] = None) -> str:
    if override is not None:
        return "".join(stream(messages, stage=stage, tag=tag, override=override))
    return "".join(stream(messages, stage=stage, tag=tag))


def probe(model: Optional[str] = None) -> dict:
    """真实探活：/models 只证明网关活着；必须对目标模型真发一次最小推理请求才算可用。

    model 留空时探测全局 config.llm_model；前端可传入当前面板显示的阶段模型。
    """
    if not config.llm_configured:
        return {"ok": False, "error": "未接入模型", "configured": False}
    target = (model or config.llm_model or "").strip()
    t0 = time.time()

    if _is_anthropic():
        # Anthropic 没有模型列表接口，用一次最小请求验证
        url = config.llm_base_url.rstrip("/") + "/messages"
        headers = {
            "Content-Type": "application/json",
            "x-api-key": config.llm_api_key or "",
            "anthropic-version": "2023-06-01",
        }
        payload = {
            "model": target,
            "messages": [{"role": "user", "content": "ping"}],
            "max_tokens": 8,
        }
        req = urllib.request.Request(
            url, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                resp.read(1024)
            return {
                "ok": True, "models": [target], "checked_model": target,
                "latency_ms": int((time.time() - t0) * 1000), "configured": True,
            }
        except urllib.error.HTTPError as e:
            msg = _extract_error_message(e.read().decode("utf-8", "replace"))
            return {"ok": False, "checked_model": target, "error": f"模型 {target} 实测失败：{msg}"[:300]}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "checked_model": target, "error": f"模型 {target} 探测异常：{str(e)[:200]}"}

    base = config.llm_base_url.rstrip("/")
    auth = {"Authorization": f"Bearer {config.llm_api_key or 'none'}"}
    names: List[str] = []
    try:
        req = urllib.request.Request(base + "/models", headers=auth)
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        names = [m.get("id") for m in (data.get("data") or []) if isinstance(m, dict) and m.get("id")]
    except urllib.error.HTTPError as e:
        msg = _extract_error_message(e.read().decode("utf-8", "replace"))
        return {"ok": False, "error": f"网关 /models 拒绝访问（HTTP {e.code}）：{msg}"[:300], "configured": True}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"连不上模型网关 {base}：{str(e)[:160]}", "configured": True}

    if names and target and target not in names:
        preview = "、".join(names[:5]) + (" 等" if len(names) > 5 else "")
        return {
            "ok": False,
            "models": names[:50],
            "checked_model": target,
            "configured": True,
            "error": f"当前密钥无权使用模型 {target}（网关可用 {len(names)} 个：{preview}）。请切换模型或给令牌授权。",
        }

    # 真发一次最小对话请求验证模型链路（本地冷启动可能需几十秒，给 60s 上限）
    payload = {
        "model": target,
        "messages": [{"role": "user", "content": "只回复两个字：正常"}],
        "max_tokens": 64,
        "stream": False,
    }
    eff = getattr(config, "llm_reasoning_effort", "") or ""
    if eff:
        payload["reasoning_effort"] = eff

    for attempt in range(2):
        req = urllib.request.Request(
            base + "/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={**auth, "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=50) as resp:
                body = json.loads(resp.read().decode("utf-8", "replace"))
            if not isinstance(body, dict) or not body.get("choices"):
                raise ValueError("返回里没有 choices 内容")
            return {
                "ok": True,
                "models": names[:50] or [target],
                "checked_model": target,
                "latency_ms": int((time.time() - t0) * 1000),
                "configured": True,
            }
        except urllib.error.HTTPError as e:
            msg = _extract_error_message(e.read().decode("utf-8", "replace"))
            if attempt == 0 and "reasoning_effort" in payload and _is_reasoning_param_error(RuntimeError(msg)):
                payload.pop("reasoning_effort", None)
                continue
            return {
                "ok": False,
                "models": names[:50],
                "checked_model": target,
                "configured": True,
                "error": (f"模型 {target} 实测未通过：{msg}" if not msg.startswith(("渠道", "模型")) else msg)[:320],
            }
        except Exception as e:  # noqa: BLE001
            return {
                "ok": False,
                "models": names[:50],
                "checked_model": target,
                "configured": True,
                "error": f"模型 {target} 探测超时或未响应（50s）：{str(e)[:160]}。本地模型可能在冷加载，可稍后再点探活。",
            }
    return {"ok": False, "error": "探活失败", "configured": True}
