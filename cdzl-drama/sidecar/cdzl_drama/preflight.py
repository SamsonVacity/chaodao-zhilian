"""开跑前体检（Preflight）：不调正文生成模型，只检查能不能跑、大概跑多久。

检查项：
1. 文本模型接入与探活（复用 `llm.probe`，30 秒缓存防连点）；阶段模型是否出现在
   网关返回的模型列表里（不在只给 warning，兼容不按令牌过滤列表的网关）。
2. 上游依赖是否按顺序可满足（模拟本次计划依次通过后的状态）。
3. 各阶段输出上限 vs 项目已有成稿 token 峰值（估算值 + 15% 余量），偏紧提前预警，
   不再等写了十分钟撞 `length` 才发现。
4. 按本集历史 `duration_ms`（没有则用保守吞吐估算）给出预计步数 / tokens / 耗时区间。

只读，不写任何项目文件。
"""

from __future__ import annotations

import threading
import time
from typing import Dict, List, Optional

from . import llm
from .config import config
from .stages import BY_ID, STAGES

# 历史无同阶段成稿时的典型输出 token 参考值
_DEFAULT_OUT = {
    "analyze": 4500, "breakdown": 4000, "develop": 5000, "write": 6000,
    "assets": 3500, "image-prompts": 6000, "director": 6500,
    "storyboard": 9000, "video-prompts": 11000, "review": 3500,
}

_probe_cache: Dict[str, tuple] = {}
_probe_lock = threading.Lock()
PROBE_TTL = 30.0


def est_tokens(text: str) -> int:
    s = text or ""
    cjk = sum(1 for ch in s if "\u4e00" <= ch <= "\u9fff")
    other = len(s) - cjk
    return int(cjk * 1.05 + other / 3.5)


def _cached_probe() -> dict:
    key = f"{config.llm_base_url}|{config.llm_model}|{config.llm_source}"
    now = time.time()
    with _probe_lock:
        hit = _probe_cache.get(key)
        if hit and now - hit[0] < PROBE_TTL:
            return hit[1]
    res = llm.probe()
    with _probe_lock:
        _probe_cache[key] = (now, res)
    return res


def _duration_history(proj) -> Dict[str, List[int]]:
    out: Dict[str, List[int]] = {}
    try:
        from . import pipeline

        data = pipeline.load_state(proj)
        for ep_data in (data.get("episodes") or {}).values():
            if not isinstance(ep_data, dict):
                continue
            for step in ep_data.get("steps") or []:
                if not isinstance(step, dict) or not step.get("stage"):
                    continue
                dur = step.get("duration_ms")
                if isinstance(dur, (int, float)) and dur > 1000 and step.get("status") == "passed":
                    out.setdefault(step["stage"], []).append(int(dur))
    except Exception:  # noqa: BLE001
        pass
    return out


def _planned_ids(proj, ep: str, body: dict) -> List[str]:
    from . import pipeline

    include_optional = bool(body.get("include_optional"))
    raw_stages = body.get("stages")
    if isinstance(raw_stages, list) and raw_stages:
        order = {s.id: i for i, s in enumerate(STAGES)}
        return sorted({str(x) for x in raw_stages if str(x) in BY_ID}, key=lambda x: order[x])
    one = str(body.get("stage") or "").strip()
    if one:
        return [one] if one in BY_ID else []
    plan = pipeline.plan(proj, ep, include_optional=include_optional)
    mode = str(body.get("mode") or "auto").lower()
    if mode != "auto" and plan:
        return [plan[0]]
    return plan


def check(proj, ep: str, body: Optional[dict] = None, probe_fn=None) -> dict:
    body = dict(body or {})
    all_episodes = bool(body.get("all_episodes"))
    planned = _planned_ids(proj, ep, body)
    blockers: List[dict] = []
    warnings: List[dict] = []
    notices: List[str] = []

    # 1. 模型探活
    pf = probe_fn or _cached_probe
    probe = pf() if body.get("probe", True) else {"ok": config.llm_configured, "models": [], "skipped": True}
    probe = dict(probe or {})
    probe.pop("at", None)
    if not config.llm_configured:
        blockers.append({
            "code": "model_unconfigured",
            "message": "还没接入文本模型，无法生成。",
            "action": {"label": "去配置模型", "kind": "model_settings"},
        })
    elif not probe.get("ok") and not probe.get("skipped"):
        blockers.append({
            "code": "model_unreachable",
            "message": f"模型接口连不上：{probe.get('error') or '探活失败'}",
            "action": {"label": "去模型设置", "kind": "model_settings"},
        })

    available_models = probe.get("models") if isinstance(probe.get("models"), list) else []
    model_names = {str(m) for m in available_models if m}

    # 2. 逐阶段检查（模拟按计划顺序依次通过）
    try:
        from . import pipeline

        analyze_required = pipeline._analyze_required(proj)
    except Exception:  # noqa: BLE001
        analyze_required = False

    sim_passed = set(proj.passed(ep))
    dur_hist = _duration_history(proj)
    eps = proj.episodes() or [ep]
    missing_models: Dict[str, List[str]] = {}
    est_rows: List[dict] = []

    for sid in planned:
        s = BY_ID.get(sid)
        if not s:
            continue
        mt = config.max_tokens_for(s)
        model = config.model_for(s)

        if model_names and model and model not in model_names:
            missing_models.setdefault(model, []).append(s.name)

        br = None
        try:
            br = proj.block_reason(s, ep)
        except Exception:  # noqa: BLE001
            br = None
        if br:
            blockers.append({
                "code": "stage_blocked", "stage": sid,
                "message": f"「{s.name}」：{br}",
                "action": ({"label": "去原著页拆解", "kind": "tab", "tab": "source"}
                           if "拆解" in br else None),
            })

        missing_deps = [
            BY_ID[d].name for d in s.deps
            if d in BY_ID and not BY_ID[d].optional and d not in sim_passed
        ]
        if sid == "develop" and analyze_required and "analyze" not in sim_passed and "analyze" not in missing_deps:
            missing_deps.append(BY_ID["analyze"].name)
        if missing_deps:
            warnings.append({
                "code": "upstream_missing", "stage": sid,
                "message": f"「{s.name}」的前置还没通过：{'、'.join(missing_deps)}",
            })

        # 输出上限 vs 项目历史同阶段成稿 token
        samples = []
        for e in eps:
            try:
                t = proj.read_doc(s, e)
            except Exception:  # noqa: BLE001
                continue
            if t and t.strip():
                samples.append(est_tokens(t))
        hist_peak = max(samples) if samples else 0
        # 若已有新版记录的真实 usage（≥2 个样本），用输出 token 的 P90 作为更准的预估参考
        usage_p90 = 0
        try:
            from . import usage_stats

            usage_p90 = usage_stats.p90_output_tokens(proj, sid)
        except Exception:  # noqa: BLE001
            usage_p90 = 0
        default_out = _DEFAULT_OUT.get(sid, 4500)
        expected_out = max(hist_peak, usage_p90, int(default_out * 0.85))
        if mt < expected_out * 1.05:
            cap = config.llm_max_tokens_cap or 65536
            suggest = min(cap, max(mt, ((int(expected_out * 1.35) + 1023) // 1024) * 1024))
            basis_txt = []
            if hist_peak:
                basis_txt.append(f"项目已有成稿最高约 {hist_peak} tokens")
            if usage_p90:
                basis_txt.append(f"真实输出 P90 为 {usage_p90} tokens")
            warnings.append({
                "code": "token_tight", "stage": sid, "suggest": suggest, "current": mt,
                "message": (
                    f"「{s.name}」输出上限 {mt} 偏紧：{('，'.join(basis_txt) + '，') if basis_txt else ''}"
                    f"本次估算需约 {expected_out} tokens，建议调到 {suggest} 以上。"
                ),
            })

        # 估算耗时：优先历史实测均值，否则按 25 tokens/s 估算
        ds = dur_hist.get(sid) or []
        if ds:
            est_ms = int(sum(ds) / len(ds))
        else:
            est_ms = int(max(20000, min(900000, expected_out / 25.0 * 1000)))

        est_in = 0
        try:
            from .project import build_prompt, load_skill_for

            skill = load_skill_for(s)
            _, inject = build_prompt(s, skill, proj, ep, str(body.get("instruction") or ""))
            est_in = int(int(inject.get("prompt_chars") or 0) * 0.55)
        except Exception:  # noqa: BLE001
            est_in = int((s.min_chars + 6000) * 0.6)

        est_rows.append({
            "stage": sid, "name": s.name, "max_tokens": mt, "est_output": expected_out,
            "hist_peak": hist_peak, "est_ms": est_ms, "est_input": est_in,
        })
        sim_passed.add(sid)

    if missing_models:
        desc = "；".join(f"{m}（{'、'.join(ns[:2])}）" for m, ns in missing_models.items())
        warnings.append({
            "code": "model_not_listed",
            "message": f"网关返回的可用模型列表里没有：{desc}。若开跑报 403/404，请到模型网关给当前令牌授权这些模型。",
        })

    # 3. 整季连跑：按每一集各自的真实计划累加步数与开销（当前集全通过但后面集没跑时也能估准）
    unit_map = {r["stage"]: r for r in est_rows}
    plan_by_ep: List[List[str]] = [planned]
    if all_episodes:
        from . import pipeline

        plan_by_ep = [pipeline.plan(proj, e, include_optional=bool(body.get("include_optional"))) for e in eps]
        extra_ids: List[str] = []
        for p_e in plan_by_ep:
            for sid_e in p_e:
                if sid_e not in unit_map and sid_e in BY_ID and sid_e not in extra_ids:
                    extra_ids.append(sid_e)
        for sid_e in extra_ids:
            s_e = BY_ID[sid_e]
            out_e = _DEFAULT_OUT.get(sid_e, 4500)
            row = {
                "stage": sid_e, "name": s_e.name,
                "max_tokens": config.max_tokens_for(s_e),
                "est_output": out_e, "hist_peak": 0,
                "est_ms": int(max(20000, min(900000, out_e / 25.0 * 1000))),
                "est_input": int((s_e.min_chars + 6000) * 0.6),
            }
            unit_map[sid_e] = row
            est_rows.append(row)
        order = {s.id: i for i, s in enumerate(STAGES)}
        est_rows.sort(key=lambda r: order.get(r["stage"], 99))

    total_steps = sum(len(p_e) for p_e in plan_by_ep)
    planned_union = list({sid for p_e in plan_by_ep for sid in p_e})

    if total_steps == 0:
        notices.append(
            "各集必需阶段都已通过，本次整季连跑不会推进新步骤。"
            if all_episodes else
            "当前没有需要自动推进的阶段（必需阶段已通过或都锁在上游）。"
        )
    elif (set(planned_union) & {"image-prompts", "storyboard"}) and not config.image_configured:
        notices.append("本次只生成提示词文本，不会出图；之后想配参考图时再到「模型与图片设置」填图片模型即可。")

    est_out_sum = sum(unit_map[sid]["est_output"] for p_e in plan_by_ep for sid in p_e if sid in unit_map)
    est_in_sum = sum(unit_map[sid]["est_input"] for p_e in plan_by_ep for sid in p_e if sid in unit_map)
    est_ms_sum = sum(unit_map[sid]["est_ms"] for p_e in plan_by_ep for sid in p_e if sid in unit_map)
    low_ms = int(est_ms_sum * 0.8)
    high_ms = int(est_ms_sum * 1.4)
    minutes_low = max(1, round(low_ms / 60000))
    minutes_high = max(minutes_low, round(high_ms / 60000))

    steps = total_steps
    summary_text = (
        f"预计 {steps} 步 · 约 {round(est_out_sum / 1000, 1)}k 输出 tokens · "
        f"约 {minutes_low}–{minutes_high} 分钟（按历史/经验估算）"
        if steps else "没有需要自动推进的阶段"
    )

    # 去重 blocker message
    uniq_blockers, seen_b = [], set()
    for b in blockers:
        if b["message"] not in seen_b:
            seen_b.add(b["message"])
            uniq_blockers.append(b)

    return {
        "ok": not uniq_blockers and steps > 0,
        "steps": steps,
        "stages": [r["stage"] for r in est_rows],
        "planned_names": list(dict.fromkeys([r["name"] for r in est_rows])),
        "blockers": uniq_blockers,
        "warnings": warnings,
        "notices": notices,
        "summary_text": summary_text,
        "estimate": {
            "steps": steps,
            "est_input_tokens": est_in_sum,
            "est_output_tokens": est_out_sum,
            "est_duration_ms": est_ms_sum,
            "low_ms": low_ms,
            "high_ms": high_ms,
            "basis": "history+estimate",
            "per_stage": est_rows,
        },
        "probe": {"ok": bool(probe.get("ok")), "error": probe.get("error") or "",
                  "model_count": len(model_names)},
        "preflight_ms": 0,
    }
