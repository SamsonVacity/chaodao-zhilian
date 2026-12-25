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

import json
import os
import threading
import time
import urllib.error
import urllib.request
from typing import Dict, List, Optional, Tuple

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

_quota_cache: Dict[str, tuple] = {}
_quota_lock = threading.Lock()
QUOTA_TTL = 60.0


def _first_pass_rates(proj) -> Tuple[Dict[str, float], Dict[str, int]]:
    """从流水线本地步骤记录算每个阶段「首次门禁判定通过率」与样本数（样本 ≥2 才用于修正）。"""
    rates: Dict[str, float] = {}
    samples: Dict[str, int] = {}
    try:
        from . import pipeline

        data = pipeline.load_state(proj)
        first_ok: Dict[str, int] = {}
        first_tot: Dict[str, int] = {}
        for ep_data in (data.get("episodes") or {}).values():
            if not isinstance(ep_data, dict):
                continue
            seen = set()
            for st in ep_data.get("steps") or []:
                if not isinstance(st, dict) or not st.get("stage"):
                    continue
                sid = st["stage"]
                if sid in seen:
                    continue
                if st.get("status") not in ("passed", "failed") and st.get("gate_ok") is None:
                    continue
                seen.add(sid)
                first_tot[sid] = first_tot.get(sid, 0) + 1
                if st.get("status") == "passed" or st.get("gate_ok") is True:
                    first_ok[sid] = first_ok.get(sid, 0) + 1
        for sid, n in first_tot.items():
            samples[sid] = n
            rates[sid] = round(first_ok.get(sid, 0) / n, 4) if n else 1.0
    except Exception:  # noqa: BLE001
        pass
    return rates, samples


def _query_quota(est_total_tokens: int) -> dict:
    """只读探测网关预算余量：优先 cdzl-models `/api/v1/models/budgets/me`（Bearer JWT）。

    网关对 `sk-` API Key 不开放管理接口（401/403）或查询超时时一律标 `unknown`，
    只进 notices 不进 warnings/blockers，绝不因额度查询本身不通而误拦开跑。
    可用环境变量 `DRAMA_QUOTA_URL` 指定完整的额度查询地址。
    """
    if not (config.llm_api_key or "").strip():
        return {"status": "unknown", "message": "未配置模型令牌，跳过网关额度查询"}
    base = (config.llm_base_url or "").rstrip("/")
    origin = base
    for suffix in ("/v1", "/api/v1"):
        if origin.endswith(suffix):
            origin = origin[: -len(suffix)]
            break
    url = (os.getenv("DRAMA_QUOTA_URL") or "").strip() or (origin + "/api/v1/models/budgets/me")
    if not url.startswith(("http://", "https://")):
        return {"status": "unknown", "message": "模型接口地址未配置完整，跳过网关额度查询"}
    ckey = f"{url}|{hash(config.llm_api_key)}"
    now = time.time()
    with _quota_lock:
        hit = _quota_cache.get(ckey)
        if hit and now - hit[0] < QUOTA_TTL:
            return hit[1]

    out: dict
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {config.llm_api_key}"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        units = data.get("units") if isinstance(data, dict) else None
        tok_unit = None
        if isinstance(units, list):
            tok_unit = next((u for u in units if isinstance(u, dict) and u.get("unit") == "tokens"), None)
        if tok_unit is not None and tok_unit.get("capacity") is not None and tok_unit.get("remaining") is not None:
            remaining = int(str(tok_unit["remaining"]))
            capacity = int(str(tok_unit["capacity"]))
            used = int(str(tok_unit.get("used") or "0"))
            period = str(((data.get("budget") or {}).get("period")) or "")
            if remaining <= 0:
                out = {"status": "exhausted", "remaining_tokens": remaining, "capacity_tokens": capacity,
                       "used_tokens": used, "period": period,
                       "message": f"网关 token 预算余量已耗尽（剩余 {remaining}，本周期额度 {capacity}），请先调整预算再开跑。"}
            elif remaining < est_total_tokens:
                out = {"status": "low", "remaining_tokens": remaining, "capacity_tokens": capacity,
                       "used_tokens": used, "period": period,
                       "message": f"网关剩余预算约 {remaining} tokens，少于本次预估总消耗约 {est_total_tokens} tokens（含通过率修正），跑到中途可能被预算门禁拦截。"}
            else:
                out = {"status": "ok", "remaining_tokens": remaining, "capacity_tokens": capacity,
                       "used_tokens": used, "period": period,
                       "message": f"网关预算余量充足：剩余 {remaining} / {capacity} tokens（本次预估约 {est_total_tokens}）。"}
        else:
            out = {"status": "unlimited", "message": "网关未给当前账号设 token 预算上限（不限额）。"}
    except urllib.error.HTTPError as e:
        out = {
            "status": "unknown",
            "message": f"网关未向当前令牌开放预算查询（HTTP {e.code}，API Key 令牌通常不支持查询账号预算），本次跳过额度硬检查。",
        }
    except Exception as e:  # noqa: BLE001
        out = {"status": "unknown", "message": f"额度余量查询暂不可用（{str(e)[:80]}），不影响本次开跑，请自行留意网关预算。"}

    with _quota_lock:
        _quota_cache[ckey] = (now, out)
    return out


def _coverage_checks(proj, ep: str, target_eps: List[str], planned_union: List[str], sim_all_passed: set) -> Tuple[List[dict], List[dict]]:
    """原著拆章覆盖率 + 分集地图覆盖率检查（有原著或已有分集地图时才启用，不干扰纯原创项目）。"""
    b: List[dict] = []
    w: List[dict] = []
    try:
        from . import episode_map as emap
        from . import scan as _scan

        try:
            src = _scan.scan_source(proj.path, with_chapters=False)
        except Exception:  # noqa: BLE001
            src = None
        if src and src.get("state") == "ready":
            est = _scan.estimate_source_range(proj.path, proj.meta.get("brief"), src=src)
            if est and "develop" not in sim_all_passed and "develop" in planned_union and not est.get("reached"):
                done = int(est.get("done") or 0)
                low, high = int(est.get("low") or 0), int(est.get("high") or 0)
                if done < low:
                    w.append({
                        "code": "source_coverage_low",
                        "message": (
                            f"原著已拆 {done} 章，按 {est.get('episodes')} 集×{est.get('target_seconds'):g} 秒估算建议至少拆到第 {low} 章"
                            f"（参考区间 {low}–{high} 章）；目前拆章覆盖率偏低，故事开发取材可能不够。"
                        ),
                        "action": {"label": "去原著页继续拆解", "kind": "tab", "tab": "source"},
                    })

        ms = emap.status(proj)
        if ms.get("present"):
            write_chain = {"write", "assets", "image-prompts", "director", "storyboard", "video-prompts", "review"}
            touches_downstream = bool(set(planned_union) & write_chain)
            map_problems = list(ms.get("problems") or [])
            map_ids = set(ms.get("episode_ids") or [])
            missing_eps = [e for e in target_eps if e not in map_ids]
            will_fix_map = "develop" in planned_union

            if not map_problems and ms.get("matches_plan") and not (missing_eps and touches_downstream):
                pass
            elif not will_fix_map and touches_downstream:
                # 本次计划不重跑 develop 修地图：坏地图 / 未覆盖目标集都不能给「一键跑本集」放行
                if map_problems or not ms.get("valid"):
                    b.append({
                        "code": "episode_map_invalid",
                        "message": "分集地图校验未过，且本次计划不会重跑「故事开发」修复："
                        + "；".join(map_problems[:3] or ["地图区间不完整"]),
                        "action": {"label": "去原著页处理分集地图", "kind": "tab", "tab": "source"},
                    })
                elif missing_eps:
                    b.append({
                        "code": "episode_map_missing_ep",
                        "message": (
                            f"滚动分集地图尚未覆盖目标分集：{'、'.join(missing_eps[:8])}"
                            f"{'…' if len(missing_eps) > 8 else ''}；请先在「原著」页补拆原文并跑「故事开发」延展地图。"
                        ),
                        "action": {"label": "去原著页拆解", "kind": "tab", "tab": "source"},
                    })
            else:
                if map_problems or not ms.get("matches_plan"):
                    w.append({
                        "code": "episode_map_plan_mismatch",
                        "message": (
                            "分集地图当前校验未过，将在本次「故事开发」中重新规划："
                            + "；".join(map_problems[:2])
                        ),
                    })
                if missing_eps and touches_downstream:
                    w.append({
                        "code": "episode_map_missing_ep",
                        "message": f"分集地图还没有覆盖分集：{'、'.join(missing_eps[:8])}{'…' if len(missing_eps) > 8 else ''}；本次或后续需通过「故事开发」延展地图再写这些集的剧本。",
                    })
    except Exception:  # noqa: BLE001
        pass
    return b, w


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
        breakdown_required = pipeline._breakdown_required(proj)
    except Exception:  # noqa: BLE001
        analyze_required = False
        breakdown_required = False

    sim_passed = set(proj.passed(ep))
    dur_hist = _duration_history(proj)
    fp_rates, fp_samples = _first_pass_rates(proj)

    def _factor_for(sid: str) -> Tuple[float, Optional[float], int]:
        pr = fp_rates.get(sid)
        n = int(fp_samples.get(sid, 0) or 0)
        if pr is not None and n >= 2:
            # 一次通过率越低预期尝试次数越多（1/rate），上下限保护在 1.0–3.0 倍
            f = min(3.0, max(1.0, 1.0 / max(pr, 0.25)))
            return f, pr, n
        return 1.0, None, n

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
            # 若本次计划会先跑 develop（刷新/延展地图），write 的地图区间检查留到 develop 之后执行时再做，
            # 避免拿「当前地图还没本集区间」误报成开跑 blocker。
            skip_map_br = sid == "write" and "develop" in planned and planned.index("develop") < planned.index(sid)
            br = None if skip_map_br else proj.block_reason(s, ep)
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
        if sid == "develop" and breakdown_required and "breakdown" not in sim_passed and "对标拆解" not in missing_deps:
            missing_deps.append(BY_ID["breakdown"].name)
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
            base_ms = int(sum(ds) / len(ds))
        else:
            base_ms = int(max(20000, min(900000, expected_out / 25.0 * 1000)))
        factor, fp_rate, fp_n = _factor_for(sid)
        est_ms = int(base_ms * factor)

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
            "hist_peak": hist_peak, "est_ms": est_ms, "base_est_ms": base_ms, "est_input": est_in,
            "attempt_factor": round(factor, 3), "first_pass_rate": fp_rate, "pass_samples": fp_n,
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
            base_ms_e = int(max(20000, min(900000, out_e / 25.0 * 1000)))
            f_e, fp_r_e, fp_n_e = _factor_for(sid_e)
            row = {
                "stage": sid_e, "name": s_e.name,
                "max_tokens": config.max_tokens_for(s_e),
                "est_output": out_e, "hist_peak": 0,
                "est_ms": int(base_ms_e * f_e), "base_est_ms": base_ms_e,
                "est_input": int((s_e.min_chars + 6000) * 0.6),
                "attempt_factor": round(f_e, 3), "first_pass_rate": fp_r_e, "pass_samples": fp_n_e,
            }
            unit_map[sid_e] = row
            est_rows.append(row)
        order = {s.id: i for i, s in enumerate(STAGES)}
        est_rows.sort(key=lambda r: order.get(r["stage"], 99))

    batch_eps_raw = body.get("batch_episodes")
    target_eps_for_check = [ep]
    if isinstance(batch_eps_raw, list) and batch_eps_raw:
        target_eps_for_check = [str(e).strip().upper() for e in batch_eps_raw if str(e).strip() in eps]
        if not target_eps_for_check:
            target_eps_for_check = [ep]
        from . import pipeline as _pl_b

        plan_by_ep = [_pl_b.plan(proj, e, include_optional=bool(body.get("include_optional"))) for e in target_eps_for_check]
        unit_ids_b = {sid for p_e in plan_by_ep for sid in p_e}
        for sid_b in sorted(unit_ids_b - set(unit_map.keys())):
            if sid_b in BY_ID:
                s_b = BY_ID[sid_b]
                out_b = _DEFAULT_OUT.get(sid_b, 4500)
                base_ms_b = int(max(20000, min(900000, out_b / 25.0 * 1000)))
                fb, fpr_b, fpn_b = _factor_for(sid_b)
                row_b = {
                    "stage": sid_b, "name": s_b.name, "max_tokens": config.max_tokens_for(s_b),
                    "est_output": out_b, "hist_peak": 0, "est_ms": int(base_ms_b * fb), "base_est_ms": base_ms_b,
                    "est_input": int((s_b.min_chars + 6000) * 0.6),
                    "attempt_factor": round(fb, 3), "first_pass_rate": fpr_b, "pass_samples": fpn_b,
                }
                unit_map[sid_b] = row_b
                est_rows.append(row_b)
        order_b = {s.id: i for i, s in enumerate(STAGES)}
        est_rows.sort(key=lambda r: order_b.get(r["stage"], 99))
    elif all_episodes:
        target_eps_for_check = list(eps)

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

    est_out_sum = sum(
        int(unit_map[sid]["est_output"] * unit_map[sid].get("attempt_factor", 1.0))
        for p_e in plan_by_ep for sid in p_e if sid in unit_map
    )
    est_in_sum = sum(
        int(unit_map[sid]["est_input"] * unit_map[sid].get("attempt_factor", 1.0))
        for p_e in plan_by_ep for sid in p_e if sid in unit_map
    )
    est_ms_sum = sum(unit_map[sid]["est_ms"] for p_e in plan_by_ep for sid in p_e if sid in unit_map)
    low_ms = int(est_ms_sum * 0.8)
    high_ms = int(est_ms_sum * 1.4)
    minutes_low = max(1, round(low_ms / 60000))
    minutes_high = max(minutes_low, round(high_ms / 60000))

    steps = total_steps
    has_factor = any(unit_map[sid].get("attempt_factor", 1.0) > 1.001 for p_e in plan_by_ep for sid in p_e if sid in unit_map)
    basis_label = "已按历史一次通过率修正" if has_factor else "按历史/经验估算"
    summary_text = (
        f"预计 {steps} 步 · 约 {round(est_out_sum / 1000, 1)}k 输出 tokens · "
        f"约 {minutes_low}–{minutes_high} 分钟（{basis_label}）"
        if steps else "没有需要自动推进的阶段"
    )

    # 新增 1：原著拆章与分集地图覆盖率（warning 级，有原著/地图才查）
    _cb, _cw = _coverage_checks(proj, ep, target_eps_for_check, planned_union, set(proj.passed(ep)))
    blockers.extend(_cb)
    warnings.extend(_cw)

    # 新增 2：网关额度 / 预算余量（exhausted→blocker，low→warning，查不到→notice 绝不误拦）
    quota_fn = body.get("_quota_fn") or _query_quota
    try:
        quota = quota_fn(est_in_sum + est_out_sum)
    except Exception:  # noqa: BLE001
        quota = {"status": "unknown", "message": "额度查询异常，已跳过额度硬检查。"}
    q_status = (quota or {}).get("status")
    if q_status == "exhausted":
        blockers.append({"code": "budget_exhausted", "message": quota.get("message") or "网关 token 预算余量已耗尽。"})
    elif q_status == "low":
        warnings.append({"code": "budget_low", "message": quota.get("message") or "网关预算余量低于本次预估消耗。"})
    elif q_status == "unknown" and quota.get("message"):
        notices.append(quota["message"])
    elif q_status == "unlimited":
        notices.append(quota.get("message") or "网关未设 token 预算上限。")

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
            "basis": "history+passrate+estimate" if has_factor else "history+estimate",
            "pass_rate_adjusted": has_factor,
            "per_stage": est_rows,
        },
        "quota": quota or {"status": "unknown"},
        "probe": {"ok": bool(probe.get("ok")), "error": probe.get("error") or "",
                  "model_count": len(model_names)},
        "preflight_ms": 0,
    }
