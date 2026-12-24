"""按阶段聚合真实用量与质量指标：token 分位数、耗时分位数、截断率、门禁一次通过率。

数据来源：`pipeline.load_state(proj)` 里 `steps` 历史记录（sidecar 本地状态，不新增状态源）。
老项目 steps 里没有 `usage` 字段时：耗时与通过率照常出数，token 列如实标 `token_samples=0`。
"""

from __future__ import annotations

from typing import Dict, List

from .stages import STAGES


def percentile(samples: List[float], p: float) -> int:
    """线性插值分位数（p ∈ [0,100]）；空列表返回 0。"""
    vals = sorted(float(x) for x in samples if isinstance(x, (int, float)))
    if not vals:
        return 0
    if len(vals) == 1:
        return int(round(vals[0]))
    k = (len(vals) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(vals) - 1)
    return int(round(vals[f] + (vals[c] - vals[f]) * (k - f)))


def collect(proj, limit_per_stage: int = 200) -> Dict[str, dict]:
    from . import pipeline

    buckets: Dict[str, List[dict]] = {}
    try:
        data = pipeline.load_state(proj)
    except Exception:  # noqa: BLE001
        data = {}
    for ep_data in (data.get("episodes") or {}).values():
        if not isinstance(ep_data, dict):
            continue
        for st in ep_data.get("steps") or []:
            if isinstance(st, dict) and st.get("stage"):
                buckets.setdefault(st["stage"], []).append(st)
    # 只保留每阶段最近 N 条，避免老项目几千次记录拖慢统计
    return {sid: rows[-limit_per_stage:] for sid, rows in buckets.items()}


def _summarize(sid: str, name: str, rows: List[dict]) -> dict:
    runs = len(rows)
    passed = sum(1 for r in rows if r.get("status") == "passed")
    failed = sum(1 for r in rows if r.get("status") == "failed")
    durs = [r["duration_ms"] for r in rows if isinstance(r.get("duration_ms"), (int, float)) and r["duration_ms"] > 0]
    comp, prompt = [], []
    for r in rows:
        u = r.get("usage")
        if isinstance(u, dict) and isinstance(u.get("completion_tokens"), (int, float)) and u["completion_tokens"] > 0:
            comp.append(u["completion_tokens"])
            if isinstance(u.get("prompt_tokens"), (int, float)) and u["prompt_tokens"] > 0:
                prompt.append(u["prompt_tokens"])
    trunc = sum(
        1 for r in rows
        if r.get("finish_reason") == "length" or "截断" in str(r.get("error") or "")
    )
    decided = passed + failed
    return {
        "stage": sid,
        "name": name,
        "runs": runs,
        "passed": passed,
        "failed": failed,
        "pass_rate": round(passed / decided, 3) if decided else None,
        "duration_samples": len(durs),
        "p50_duration_ms": percentile(durs, 50),
        "p90_duration_ms": percentile(durs, 90),
        "token_samples": len(comp),
        "p50_completion_tokens": percentile(comp, 50),
        "p90_completion_tokens": percentile(comp, 90),
        "p50_prompt_tokens": percentile(prompt, 50),
        "p90_prompt_tokens": percentile(prompt, 90),
        "truncations": trunc,
        "truncation_rate": round(trunc / runs, 3) if runs else 0,
    }


def summary(proj, ep: str = "") -> dict:
    buckets = collect(proj)
    order = [s.id for s in STAGES] + sorted(k for k in buckets if k not in {s.id for s in STAGES})
    names = {s.id: s.name for s in STAGES}
    per_stage = []
    all_rows = []
    for sid in order:
        rows = buckets.get(sid) or []
        if not rows:
            continue
        all_rows.extend(rows)
        per_stage.append(_summarize(sid, names.get(sid, sid), rows))
    overall = _summarize("__all__", "全部阶段合计", all_rows)
    return {
        "overall": overall,
        "per_stage": per_stage,
        "has_token_usage": overall["token_samples"] > 0,
        "note": (
            "" if overall["token_samples"] > 0
            else "历史步骤还没有记录到上游返回的 token 用量；新版跑过至少一步后会自动出现。耗时与通过率已基于现有记录统计。"
        ),
    }


def p90_output_tokens(proj, sid: str) -> int:
    """供 Preflight 预估参考：该阶段最近真实输出 token 的 P90；无样本返回 0。"""
    rows = collect(proj).get(sid) or []
    comp = [
        r["usage"]["completion_tokens"] for r in rows
        if isinstance(r.get("usage"), dict)
        and isinstance(r["usage"].get("completion_tokens"), (int, float))
        and r["usage"]["completion_tokens"] > 0
    ]
    # 样本太少（<2）不用 P90，免得把偶发值当常态
    if len(comp) < 2:
        return 0
    return percentile(comp, 90)
