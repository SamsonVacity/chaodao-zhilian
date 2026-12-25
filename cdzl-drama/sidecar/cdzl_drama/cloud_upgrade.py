"""质量升级：换云端强模型只重跑当前步。

安全边界（硬规则，不可在界面上绕过）：
1. 「允许云端增强」总开关默认关（cloud_allow=False）：没开就只给建议，绝不发云端请求。
2. 默认「询问后再切」（cloud_mode='ask'）：用户看到「为什么切 + 预计花费 tokens」并确认才发。
3. 「原著原文不出本机」：发云端前扫 messages 是否夹带原著原文连续段落（≥60 个非空白字符），
   检出即拒绝发送；衍生大纲/剧本/分镜等摘要正常放行。
4. 云端产出与本地走完全相同的 `proj.gate`（官方 checker + lint + 结构检查），不降标准。
5. 云端覆盖前先显式存一份历史快照，返回 `rollback_version_id` 供「一键回退本地版本」。
"""

from __future__ import annotations

import hashlib
import json
import os
import pathlib
import re
from dataclasses import replace
from typing import Dict, List, Optional, Tuple

from .config import config

__all__ = [
    "CloudUpgradeError", "SIGNAL_LABELS", "cloud_model", "cloud_stage", "cloud_override",
    "privacy_check", "ensure_privacy", "make_offer", "snapshot_before_id", "settings_summary",
]

SIGNAL_LENGTH = "length_boosted"
SIGNAL_GATE_ROUNDS = "gate_fix_failed"
SIGNAL_EMPTY_LINT = "empty_or_lint"
SIGNAL_PARSE = "official_parse_failed"
SIGNAL_MANUAL = "manual"

SIGNAL_LABELS = {
    SIGNAL_LENGTH: "调大输出上限后仍被截断（finish_reason=length）",
    SIGNAL_GATE_ROUNDS: "定向 AI 修复多轮后仍未通过门禁",
    SIGNAL_EMPTY_LINT: "连续空输出或结构检查持续失败",
    SIGNAL_PARSE: "官方检查脚本解析失败（输出无法识别）",
    SIGNAL_MANUAL: "手动选择云端强模型重跑本步",
}

# 连续 60 个非空白字符与原著逐字一致 → 判定夹带原文（足够长，不会误伤普通情节短语）
MIN_LEAK_CHARS = 60
_MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024
_orig_cache: Dict[str, Tuple[Tuple, List[str]]] = {}


class CloudUpgradeError(RuntimeError):
    """云端升级的前置条件不满足（开关未开 / 原文泄漏 / 未配置模型等）。"""

    def __init__(self, message: str, code: int = 400):
        super().__init__(message)
        self.code = code


def cloud_model() -> str:
    return (config.cloud_model or config.llm_model or "").strip()


def _cloud_max_tokens(stage) -> int:
    # 思考型模型（glm-5.3 等）的思考 token 与正文共用 max_tokens 预算。
    # 12288 这类正文上限很容易被思考过程吃光导致正文 0 输出，云端默认下限抬到 24576。
    base = max(int(config.max_tokens_for(stage) or 0), int(getattr(stage, "max_tokens", None) or 0), 8192)
    floor_raw = os.getenv("DRAMA_CLOUD_MIN_MAX_TOKENS", "24576").strip()
    try:
        floor = max(1024, int(floor_raw))
    except ValueError:
        floor = 24576
    base = max(base, floor)
    cap = int(getattr(config, "llm_max_tokens_cap", 0) or 0)
    if cap > 0:
        base = min(base, cap)
    return max(1024, base)


def _cloud_reasoning_effort() -> str:
    """云端思考档位：默认 low（glm-5.3 只收 low/high/max，默认高档极易把预算全耗在思考上）。

    环境变量 DRAMA_CLOUD_REASONING_EFFORT 可改成 high/max/none 等；
    设为 off / omit / default 则不携带该参数、用模型默认档位。
    若上游拒收指定档位，llm 层已有去参自愈重发兜底。
    """
    raw = os.getenv("DRAMA_CLOUD_REASONING_EFFORT", "low").strip().lower()
    if raw in ("off", "omit", "default", "-"):
        return ""
    return raw


def cloud_stage(stage):
    """把 Stage 替换为云端强模型配置（只用于本次调用，不改全局阶段覆盖）。"""
    return replace(stage, model=cloud_model(), max_tokens=_cloud_max_tokens(stage))


def cloud_override(stage) -> dict:
    cst = cloud_stage(stage)
    return {
        "model": cloud_model(),
        "max_tokens": cst.max_tokens,
        "base_url": (config.cloud_base_url or config.llm_base_url or "").strip(),
        "api_key": (config.cloud_api_key or config.llm_api_key or "").strip(),
        "channel_label": "cloud",
        # 不继承本地为省算力配的 none（glm-5.3 等云端模型不收 none），默认 low 保证尽快进正文。
        "reasoning_effort": _cloud_reasoning_effort(),
    }


def settings_summary() -> dict:
    return {
        "allow": bool(config.cloud_allow),
        "mode": config.cloud_mode,
        "model": cloud_model(),
        "configured": bool(cloud_model() and (config.cloud_base_url or config.llm_base_url)),
        "base_url": config.cloud_base_url or config.llm_base_url,
        "allow_env_locked": False,
    }


def _norm(s: str) -> str:
    return re.sub(r"\s+", "", s or "")


def _source_files(proj) -> List[pathlib.Path]:
    found: List[pathlib.Path] = []
    seen = set()
    root = proj.path.resolve()

    def add(p: pathlib.Path):
        try:
            rp = p.resolve()
        except OSError:
            return
        if rp in seen or not rp.is_file():
            return
        # 只认项目目录内的原文文件
        if root not in rp.parents:
            return
        seen.add(rp)
        found.append(rp)

    sa = proj.path / "项目开发" / "source-analysis"
    idx = sa / "_index.json"
    if idx.is_file():
        try:
            data = json.loads(idx.read_text(encoding="utf-8", errors="replace"))
            name = str(((data.get("source") or {}).get("artifact")) or "")
            pure = pathlib.PurePosixPath(name.replace("\\", "/"))
            if name and not pure.is_absolute() and ".." not in pure.parts:
                add(proj.path / "输入" / name)
                add(sa / name)
        except (OSError, ValueError):
            pass
    for folder in (proj.path / "输入", proj.path / "原著"):
        if folder.is_dir():
            for p in sorted(folder.iterdir()):
                if p.suffix.lower() in (".txt", ".md") and p.is_file():
                    add(p)
    return found[:12]


def _original_windows(proj) -> List[str]:
    files = _source_files(proj)
    if not files:
        return []
    try:
        sig = tuple((str(p), p.stat().st_size, int(p.stat().st_mtime)) for p in files)
    except OSError:
        return []
    key = str(proj.path.resolve())
    hit = _orig_cache.get(key)
    if hit and hit[0] == sig:
        return hit[1]

    norm_parts: List[str] = []
    budget = _MAX_SNAPSHOT_BYTES
    for p in files:
        try:
            raw = p.read_bytes()[:budget]
            budget -= len(raw)
        except OSError:
            continue
        for enc in ("utf-8", "gb18030"):
            try:
                txt = raw.decode(enc)
                break
            except UnicodeDecodeError:
                txt = raw.decode("utf-8", "replace")
        for line in txt.splitlines():
            n = _norm(line)
            # 跳过章节标题这类短行，避免误伤大纲里的章节名
            if len(n) >= MIN_LEAK_CHARS:
                norm_parts.append(n)
    wins: List[str] = []
    for n in norm_parts:
        if len(n) <= MIN_LEAK_CHARS:
            wins.append(n)
        else:
            step = max(1, (len(n) - MIN_LEAK_CHARS) // 6)
            pos = 0
            while pos + MIN_LEAK_CHARS <= len(n) and len(wins) < 60000:
                wins.append(n[pos : pos + MIN_LEAK_CHARS])
                pos += max(step, MIN_LEAK_CHARS // 2)
    _orig_cache[key] = (sig, wins)
    return wins


def privacy_check(proj, messages: List[dict]) -> dict:
    """检查发往云端的提示词是否夹带原著原文连续段落。

    返回 {ok, reason, snippet}；ok=True 表示可以发往云端。
    """
    wins = _original_windows(proj)
    if not wins:
        return {"ok": True, "reason": "", "snippet": ""}
    combined = _norm("\n".join(str(m.get("content") or "") for m in messages or []))
    if not combined:
        return {"ok": True, "reason": "", "snippet": ""}
    # 先用 12 字片段建索引做 O(1) 预筛，再对命中的 60 字窗口做精确子串确认
    grams = {combined[i : i + 12] for i in range(0, max(0, len(combined) - 11))}
    probe_offsets = (0, MIN_LEAK_CHARS // 2 - 6, MIN_LEAK_CHARS - 12)
    for w in wins:
        if not any(w[o : o + 12] in grams for o in probe_offsets):
            continue
        if w in combined:
            snippet = w[:40] + ("…" if len(w) > 40 else "")
            return {
                "ok": False,
                "reason": f"提示词里检出原著原文连续段落（{len(w)} 字未改写），按「原著原文不出本机」规则拒绝发云端",
                "snippet": snippet,
            }
    return {"ok": True, "reason": "", "snippet": ""}


def ensure_privacy(proj, messages: List[dict]) -> None:
    chk = privacy_check(proj, messages)
    if not chk["ok"]:
        raise CloudUpgradeError(chk["reason"], code=400)


def make_offer(stage, signal: str, detail: str, proj, messages: List[dict]) -> dict:
    """组装给前端的升级建议：为什么切、预计多少 token、当前开关与模式、能否直接自动切。"""
    prompt_chars = sum(len(str(m.get("content") or "")) for m in (messages or []))
    cst = cloud_stage(stage)
    privacy = privacy_check(proj, messages)
    allow = bool(config.cloud_allow)
    label = SIGNAL_LABELS.get(signal, signal)
    reason_text = label + (f"：{detail}" if detail and detail not in label else "")
    return {
        "signal": signal,
        "signal_label": label,
        "reason": reason_text,
        "model": cloud_model(),
        "local_model": config.model_for(stage),
        "max_tokens": cst.max_tokens,
        "est_input_tokens": max(1, int(prompt_chars / 1.6)),
        "est_output_tokens": min(cst.max_tokens, 16384),
        "allow_enabled": allow,
        "mode": config.cloud_mode,
        "can_auto": bool(allow and config.cloud_mode == "auto" and privacy["ok"]),
        "privacy_ok": bool(privacy["ok"]),
        "privacy_reason": privacy.get("reason") or "",
        "privacy_snippet": privacy.get("snippet") or "",
        "cost_note": "云端按实际 token 计费，单价以模型网关渠道为准；只重跑当前这一步，仍须过同一套门禁。",
    }


def snapshot_before_id(proj, stage, episode: str) -> Optional[str]:
    """云端覆盖前显式存一份当前稿快照，返回该版本 id（一键回退用）。"""
    try:
        cur = proj.read_doc(stage, episode)
        if cur and cur.strip():
            return proj._snapshot_doc(stage, episode, cur)
    except OSError:
        return None
    return None
