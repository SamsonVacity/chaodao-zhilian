"""本地优先路由预设与降本分工模板（只改阶段模型覆盖，不动输出上限）。

两档预设（套用前可 preview，套用走 `config.set_stage_settings(models=...)`）：
- `local-first` 省钱本地档：
  - 本地小模型：逐章拆解 `extract`、提示词翻译 `translate`（高频轻任务）；
  - 本地中模型（如本地 35B）：原著分析 `analyze`、对标拆解 `breakdown`、视觉设定 `assets`、
    图片提示词 `image-prompts`、审查 `review`；
  - 核心创作 5 阶段（故事开发/分集地图、剧本、导演定调、分镜、视频提示词含 MUSIC）：
    `core_mode='local'`（默认）跟随当前全局本地模型（可用 `core_local_model` 另指定），
    配合质量升级兜底（是否开云端增强由用户另行确认，这里绝不替用户开）；
    `core_mode='cloud'` 指向 `strong_model`（云端强模型）。
- `quality-first` 质量优先档：8 个长输出/强约束必需阶段全部走 `strong_model`，
  原著/对标拆解走 `mid_model`，逐章拆解与翻译走 `small_model`。

套用会整表替换 `llm_stage_models`（preview 会展示完整新表），`llm_stage_max_tokens` 不变。
"""

from __future__ import annotations

import json
import urllib.request
from typing import Dict, List, Optional

from .config import config

PRESET_META = {
    "local-first": {
        "id": "local-first",
        "name": "省钱本地档（本地优先 + 可选强模型）",
        "desc": "逐章拆解/翻译走本地小模型；原著分析/对标拆解/视觉设定/图片提示词/审查走本地中模型（如 35B）；"
                "核心创作默认跟随当前本地模型、由质量升级兜底，也可切为直接走云端强模型。",
    },
    "quality-first": {
        "id": "quality-first",
        "name": "质量优先档（核心与长文强约束全走云端）",
        "desc": "8 个必需创作阶段全部走云端强模型；原著/对标拆解走中模型；逐章拆解与翻译走本地小模型降本。",
    },
}

_SMALL = ("extract", "translate")
_MID_LOCAL_FIRST = ("analyze", "breakdown", "assets", "image-prompts", "review")
_CORE = ("develop", "write", "director", "storyboard", "video-prompts")
_STRONG_QUALITY = ("develop", "write", "assets", "image-prompts", "director", "storyboard", "video-prompts", "review")

_NAMES = {
    "extract": "原著逐章拆解", "translate": "提示词翻译",
    "analyze": "原著分析", "breakdown": "对标拆解", "develop": "故事开发（含分集地图）",
    "write": "分集剧本", "assets": "视觉设定", "image-prompts": "图片提示词",
    "director": "导演定调", "storyboard": "分镜与首帧", "video-prompts": "视频提示词（含 MUSIC）",
    "review": "审查报告",
}


def _fetch_gateway_models() -> Optional[List[str]]:
    """拉网关模型列表（不截断前 20 个，避免小模型排在后面被误判不存在）；失败返回 None。"""
    if not config.llm_base_url:
        return None
    if (config.llm_provider or "").lower() == "anthropic" or config.llm_base_url.rstrip("/").endswith("/anthropic"):
        return [config.llm_model] if config.llm_model else []
    req = urllib.request.Request(
        config.llm_base_url.rstrip("/") + "/models",
        headers={"Authorization": f"Bearer {config.llm_api_key or 'none'}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        out = []
        for m in (data.get("data") or [])[:500]:
            if isinstance(m, dict) and m.get("id"):
                out.append(str(m["id"]))
            elif isinstance(m, str) and m:
                out.append(m)
        return out
    except Exception:  # noqa: BLE001
        return None


def build_plan(body: dict) -> dict:
    preset = str((body or {}).get("preset") or "local-first").strip()
    if preset not in PRESET_META:
        preset = "local-first"
    small = str(body.get("small_model") or "").strip()
    mid = str(body.get("mid_model") or "").strip()
    strong = str(body.get("strong_model") or "").strip()
    core_mode = "cloud" if str(body.get("core_mode") or "local").lower() == "cloud" else "local"
    core_local = str(body.get("core_local_model") or "").strip()

    errors: List[str] = []
    overrides: Dict[str, str] = {}   # 传给 set_stage_settings 的 models 表（只含要写覆盖的阶段）
    rows: List[dict] = []
    groups: List[dict] = []

    def add_group(group: str, label: str, sids, model: str, required: bool, follow_global: bool = False):
        if required and not model:
            errors.append(f"「{label}」的模型名还没填")
        uniq_model = model or (config.llm_model if follow_global else "")
        groups.append({"group": group, "label": label, "model": uniq_model, "count": len(sids), "follow_global": follow_global})
        for sid in sids:
            # overrides 只在要覆盖的阶段写入模型名；follow_global 时该阶段不进覆盖表
            if not follow_global:
                overrides[sid] = model
            rows.append({
                "stage": sid, "name": _NAMES.get(sid, sid), "group": group, "group_label": label,
                "model": uniq_model, "max_tokens": None, "follow_global": follow_global,
            })

    if preset == "local-first":
        add_group("small", "本地小模型（逐章拆解 / 翻译）", _SMALL, small, True)
        add_group("mid", "本地中模型（拆解分析 / 视觉与图提示词 / 审查）", _MID_LOCAL_FIRST, mid or small, True)
        if core_mode == "cloud":
            add_group("core", "核心创作（走云端强模型）", _CORE, strong, True)
        else:
            add_group(
                "core", "核心创作（本地模型 + 质量升级兜底）", _CORE,
                core_local or config.llm_model, False, follow_global=not bool(core_local),
            )
    else:
        add_group("small", "本地小模型（逐章拆解 / 翻译）", _SMALL, small or mid, True)
        add_group("mid", "中模型（原著分析 / 对标拆解）", ("analyze", "breakdown"), mid or small, True)
        add_group("strong", "长输出强约束阶段（8 个必需阶段）", _STRONG_QUALITY, strong, True)

    # 补齐 max_tokens 展示（取当前生效配置，便于前端对比）
    from .stages import BY_ID, EXTRACT_STAGE
    from types import SimpleNamespace
    for r in rows:
        st = EXTRACT_STAGE if r["stage"] == "extract" else BY_ID.get(r["stage"])
        if st is None and r["stage"] == "translate":
            st = SimpleNamespace(id="translate", model=None, max_tokens=4096)
        r["max_tokens"] = config.max_tokens_for(st) if st is not None else 4096

    return {
        "preset": preset,
        "meta": PRESET_META[preset],
        "core_mode": core_mode,
        "overrides": overrides,
        "models": {r["stage"]: r["model"] for r in rows},
        "rows": rows,
        "groups": groups,
        "cloud_model_suggestion": strong if strong else "",
        "errors": list(dict.fromkeys(errors)),
        "note": "套用会整表替换阶段模型覆盖（不在预设里的阶段回到全局默认模型）；各阶段输出上限不受影响。",
    }


def preview_or_apply(body: dict, available_models: Optional[List[str]] = None) -> dict:
    body = dict(body or {})
    apply = body.get("apply") is True
    plan = build_plan(body)

    avail = available_models
    if avail is None and (apply or body.get("check_models", True)):
        avail = _fetch_gateway_models()
    avail_set = set(avail or [])
    for g in plan["groups"]:
        m = g["model"]
        g["in_gateway"] = (m in avail_set) if avail is not None and m else None
    for r in plan["rows"]:
        m = r["model"]
        r["in_gateway"] = (m in avail_set) if avail is not None and m else None

    missing = []
    if avail is not None:
        seen = set()
        for r in plan["rows"]:
            m = r["model"]
            if m and m not in avail_set and m not in seen:
                seen.add(m)
                missing.append(m)
    warnings: List[str] = []
    if avail is None:
        warnings.append("暂时没拉到网关 /models 列表，未做模型别名存在性校验；若开跑报模型不存在请核对别名。")
    elif missing:
        warnings.append("网关 /models 列表里没找到这些模型别名：" + "、".join(missing) + "。请确认网关已配好同名模型且令牌有权限。")

    result = {**plan, "warnings": warnings, "applied": False, "gateway_checked": avail is not None}
    if plan["errors"]:
        if apply:
            raise ValueError(plan["errors"][0])
        return result

    if apply:
        payload_extra: dict = {}
        # 云端模型建议同步为质量升级的云端模型（仅当用户给了 strong_model 且显式同意同步时）
        if plan["cloud_model_suggestion"] and body.get("set_cloud_model", True):
            payload_extra["cloud_model"] = plan["cloud_model_suggestion"]
        config.set_stage_settings(models=plan["overrides"], max_tokens=None, **payload_extra)
        result["applied"] = True
        result["config"] = config.describe()
    return result
