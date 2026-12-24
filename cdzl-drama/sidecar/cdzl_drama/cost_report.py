"""成本 / 质量趋势周报与两周基线对比（纯读本地流水线步骤与人工干预日志，不调模型）。

指标口径（清楚可核对）：
- 门禁一次通过率 `first_pass_rate`：每个 `(分集, 阶段)` 时间线上**第一次**门禁判定就通过的比例
  （当周分母 = 该周首次尝试的阶段数；老数据没有 `gate_ok` 时按 `status == 'passed'` 判定）。
- 人工干预次数 `manual_edits`：创作者在界面手动编辑并点「保存」的次数（自本版埋点起累计）。
- 截断次数 `truncations`：`finish_reason == 'length'` 的次数；未过/失败次数 `failed_runs` 单列。
- token：汇总各步记录的 `prompt_tokens` / `completion_tokens`；标了 `used_cloud` 的步骤计入云端 token。
- 估算费用 `est_cost`：云端输入/输出 token × 设置里的云端单价（元/百万 tokens）；单价都为 0 时返回
  `None`（界面显示「未填单价」），绝不显示误导性的 ¥0.00。

基线：自项目有记录起最早 14 天作为基线窗口，最近 7 天作为当前窗口对比。
不足 14 天时 `ready=False / provisional=True`（基线积累中），仍给出参考对比并明确标注。
"""

from __future__ import annotations

import datetime
import math
from typing import Dict, List, Optional

from .config import config

_FMTS = ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M")


def _dt(s) -> Optional[datetime.datetime]:
    s = str(s or "").strip()
    if not s:
        return None
    for fmt in _FMTS:
        try:
            return datetime.datetime.strptime(s[:19], fmt)
        except ValueError:
            continue
    return None


def _usage(r: dict) -> tuple:
    u = r.get("usage")
    if not isinstance(u, dict):
        return 0, 0
    pt = u.get("prompt_tokens")
    ct = u.get("completion_tokens")
    return (int(pt) if isinstance(pt, (int, float)) and pt > 0 else 0,
            int(ct) if isinstance(ct, (int, float)) and ct > 0 else 0)


def _cost(cin: float, cout: float, pin: float, pout: float):
    if pin <= 0 and pout <= 0:
        return None
    return round(cin * pin / 1_000_000.0 + cout * pout / 1_000_000.0, 4)


def _agg(rows: List[dict], edits: int, pin: float, pout: float) -> dict:
    runs = len(rows)
    passed = sum(1 for r in rows if r.get("status") == "passed" or r.get("gate_ok") is True)
    failed = sum(1 for r in rows if r.get("status") == "failed" or r.get("gate_ok") is False)
    decided = passed + failed
    firsts = [r for r in rows if r.get("_first_attempt")]
    f_passed = sum(1 for r in firsts if r.get("status") == "passed" or r.get("gate_ok") is True)
    f_decided = sum(1 for r in firsts if r.get("status") in ("passed", "failed") or r.get("gate_ok") is not None)

    pin_sum = cout_sum = 0
    cin_cloud = cout_cloud = 0
    for r in rows:
        pt, ct = _usage(r)
        pin_sum += pt
        cout_sum += ct
        if r.get("used_cloud"):
            cin_cloud += pt
            cout_cloud += ct
    tot_tok = pin_sum + cout_sum
    cloud_tok = cin_cloud + cout_cloud
    trunc = sum(1 for r in rows if r.get("finish_reason") == "length")
    return {
        "runs": runs,
        "passed": passed,
        "failed_runs": failed,
        "pass_rate": round(passed / decided, 4) if decided else None,
        "first_attempts": f_decided,
        "first_pass_rate": round(f_passed / f_decided, 4) if f_decided else None,
        "manual_edits": int(edits),
        "truncations": trunc,
        "truncation_rate": round(trunc / runs, 4) if runs else None,
        "prompt_tokens": pin_sum,
        "completion_tokens": cout_sum,
        "total_tokens": tot_tok,
        "cloud_tokens": cloud_tok,
        "cloud_share": round(cloud_tok / tot_tok, 4) if tot_tok else None,
        "est_cost": _cost(cin_cloud, cout_cloud, pin, pout),
        "episodes_touched": sorted({r.get("_ep") for r in rows if r.get("_ep")}),
    }


def _window_metrics(agg: dict) -> dict:
    eps = max(1, len(agg.get("episodes_touched") or []))
    has_eps = bool(agg.get("episodes_touched"))
    return {
        "first_pass_rate": agg.get("first_pass_rate"),
        "manual_edits_per_ep": round(agg["manual_edits"] / eps, 3) if has_eps else None,
        "truncation_rate": agg.get("truncation_rate"),
        "tokens_per_ep": round(agg["total_tokens"] / eps, 1) if has_eps else None,
        "runs": agg["runs"],
    }


def report(proj) -> dict:
    from . import pipeline

    pin = float(getattr(config, "cloud_price_in", 0.0) or 0.0)
    pout = float(getattr(config, "cloud_price_out", 0.0) or 0.0)

    data = pipeline.load_state(proj)
    all_rows: List[dict] = []
    for ep, ep_data in (data.get("episodes") or {}).items():
        if not isinstance(ep_data, dict):
            continue
        for idx, st in enumerate(ep_data.get("steps") or []):
            if not isinstance(st, dict):
                continue
            dt = _dt(st.get("at"))
            iso = dt.isocalendar() if dt else None
            row = dict(st)
            row["_ep"] = ep
            row["_dt"] = dt
            row["_seq"] = idx
            row["_week"] = f"{iso[0]}-W{iso[1]:02d}" if iso else ""
            all_rows.append(row)

    # 标记每个 (分集, 阶段) 的第一次判定记录
    groups: Dict[tuple, List[dict]] = {}
    for r in all_rows:
        groups.setdefault((r.get("_ep"), r.get("stage")), []).append(r)
    for rows in groups.values():
        rows.sort(key=lambda r: (r["_dt"] or datetime.datetime.min, r["_seq"]))
        for r in rows:
            r["_first_attempt"] = False
        first_marked = False
        for r in rows:
            decided = r.get("status") in ("passed", "failed") or r.get("gate_ok") is not None
            if decided and not first_marked:
                r["_first_attempt"] = True
                first_marked = True
            elif "_first_attempt" not in r:
                r["_first_attempt"] = False

    raw_edits = proj.meta.get("manual_edit_log")
    edits: List[dict] = []
    if isinstance(raw_edits, list):
        for e in raw_edits:
            if isinstance(e, dict):
                edits.append({"dt": _dt(e.get("at")), "ep": e.get("ep") or ""})

    # 按周聚合
    wk_rows: Dict[str, List[dict]] = {}
    for r in all_rows:
        if r["_week"]:
            wk_rows.setdefault(r["_week"], []).append(r)
    weeks = []
    for wk in sorted(wk_rows.keys(), reverse=True):
        y, w = int(wk[:4]), int(wk[6:])
        monday = datetime.date.fromisocalendar(y, w, 1)
        sunday = monday + datetime.timedelta(days=6)
        n_ed = sum(1 for e in edits if e["dt"] and monday <= e["dt"].date() <= sunday)
        a = _agg(wk_rows[wk], n_ed, pin, pout)
        a.pop("episodes_touched", None)
        weeks.append({"week": wk, "label": f"{monday.strftime('%m/%d')}–{sunday.strftime('%m/%d')}", **a})

    # 按集聚合
    ep_list = list(dict.fromkeys(proj.episodes() + [r["_ep"] for r in all_rows if r["_ep"]]))
    episodes_out = []
    for ep in sorted(set(ep_list)):
        rows_e = [r for r in all_rows if r["_ep"] == ep]
        if not rows_e and not proj.episodes():
            continue
        n_ed = sum(1 for e in edits if e["ep"] == ep)
        a = _agg(rows_e, n_ed, pin, pout)
        a.pop("episodes_touched", None)
        episodes_out.append({"ep": ep, **a})

    # 两周基线 vs 最近 7 天
    now = datetime.datetime.now()
    times = [r["_dt"] for r in all_rows if r["_dt"]] + [e["dt"] for e in edits if e["dt"]]
    compare = []
    if times:
        t_min = min(times)
        b_end = t_min + datetime.timedelta(days=14)
        covered_days = max(0, min(14, math.floor((min(now, b_end) - t_min).total_seconds() / 86400)))
        b_rows = [r for r in all_rows if r["_dt"] and t_min <= r["_dt"] < b_end]
        b_ed = sum(1 for e in edits if e["dt"] and t_min <= e["dt"] < b_end)
        b_agg = _agg(b_rows, b_ed, pin, pout)
        b_m = _window_metrics(b_agg)

        c_start = now - datetime.timedelta(days=7)
        c_rows = [r for r in all_rows if r["_dt"] and c_start <= r["_dt"] <= now]
        c_ed = sum(1 for e in edits if e["dt"] and c_start <= e["dt"] <= now)
        c_agg = _agg(c_rows, c_ed, pin, pout)
        c_m = _window_metrics(c_agg)

        higher_better = {"first_pass_rate": True, "manual_edits_per_ep": False, "truncation_rate": False, "tokens_per_ep": False}
        labels = {
            "first_pass_rate": "门禁一次通过率", "manual_edits_per_ep": "每集人工干预次数",
            "truncation_rate": "截断率", "tokens_per_ep": "每集总 tokens",
        }
        for k, hb in higher_better.items():
            bv, cv = b_m.get(k), c_m.get(k)
            better = None
            if isinstance(bv, (int, float)) and isinstance(cv, (int, float)):
                delta = round(cv - bv, 4)
                better = (cv >= bv) if hb else (cv <= bv)
            else:
                delta = None
            compare.append({"key": k, "label": labels[k], "baseline": bv, "current": cv, "delta": delta, "better": better})

        ready = covered_days >= 14 and b_agg["runs"] > 0
        baseline = {
            "ready": ready, "provisional": not ready, "days_covered": covered_days,
            "window_label": f"最早 14 天（{t_min.strftime('%Y-%m-%d')} 起）",
            "current_label": f"最近 7 天（{c_start.strftime('%m-%d')} 至今）",
            "metrics": b_m, "current_metrics": c_m, "compare": compare,
            "note": (
                "基线已满 14 天，当前（近 7 天）与基线对比。"
                if ready else
                f"基线积累中：最早记录起已覆盖 {covered_days}/14 天。下方 delta 为「近 7 天 − 最早阶段」，仅供参考，不作为正式达标结论。"
            ),
        }
    else:
        baseline = {
            "ready": False, "provisional": True, "days_covered": 0,
            "window_label": "最早 14 天", "current_label": "最近 7 天",
            "metrics": None, "current_metrics": None, "compare": [],
            "note": "还没有生成记录；开跑后自动累计门禁一次通过率、人工干预、截断与 token 基线。",
        }

    total_edits = len(edits)
    return {
        "generated_at": now.strftime("%Y-%m-%d %H:%M:%S"),
        "prices": {
            "in_per_m": pin, "out_per_m": pout, "currency": "CNY",
            "note": "未填云端单价（在设置里填元/百万 tokens）时费用显示为「未填单价」，不虚报 ¥0。" if pin <= 0 and pout <= 0 else "费用按设置里的云端单价估算，实际扣费以网关为准。",
        },
        "summary": _agg(all_rows, total_edits, pin, pout),
        "baseline": baseline,
        "weeks": weeks,
        "episodes": episodes_out,
        "note": "门禁一次通过率按每个（集, 阶段）时间线上的首次门禁判定统计；人工干预次数自本版埋点后界面保存文档起累计。",
    }
