"""审查回环：解析《审查报告.md》的 `REV-*` 问题单，路由到责任阶段，供一键定向回修。

只读解析，不改用户文档。回修执行复用 `gate_fix`（带 `extra_blockers` 强制按意见改稿，
即便原文本身已过门禁也会改写；改完仍走同一套门禁，覆盖前自动快照）。
"""

from __future__ import annotations

import re
from typing import Dict, List, Optional

from .stages import BY_ID, STAGES

# 责任阶段按此顺序做关键词匹配（前面的更具体，先命中）
_ROUTE_KEYWORDS: List[tuple] = [
    ("video-prompts", ("视频提示词", "MOTION", "视频提示词文档", "配乐提示词", "MUSIC")),
    ("image-prompts", ("图片提示词", "配图提示词", "IMG-")),
    ("storyboard", ("分镜", "首帧", "尾帧", "SHOT-", "镜头表")),
    ("assets", ("视觉设定", "造型", "服装", "场景设定", "道具设定", "连戏锁", "REF-", "角色设定图", "参考图设定")),
    ("director", ("导演定调", "导演阐述", "节奏规划", "视听决策", "母题", "定调")),
    ("write", ("剧本", "台词", "对白", "正文", "场次", "第场")),
    ("develop", ("故事开发", "分集大纲", "大纲", "改编方案", "集纲")),
    ("analyze", ("原著分析", "analysis.md")),
]

_STAGE_BY_ID_RE = re.compile(
    r"\b(MOTION|GROUP|MUSIC|SHOT|IMG|REF)-[A-Za-z0-9-]+", re.I
)
_HEAD_RE = re.compile(
    r"^##\s+(Blocker|Major|Minor|Note)\s*(?:[·•\-]\s*)?(REV-[A-Za-z0-9-]+)?\s*(?:[·•\-]\s*)?(.*?)\s*$",
    re.I,
)
_FIELD_RE = re.compile(r"^\s*[-*]\s*\**([^：:*\n]+?)\**\s*[：:]\s*(.*?)\s*$")
_CONCL_RE = re.compile(r"结论\s*[：:]\s*([A-Z_]+)")
_RANGE_RE = re.compile(r"范围\s*[：:]\s*(.+)")
_MODE_RE = re.compile(r"复核方式\s*[：:]\s*(.+)")


def _stage_name(sid: Optional[str]) -> str:
    if not sid:
        return "待指定阶段"
    s = BY_ID.get(sid)
    return s.name if s else sid


def route(item: dict) -> Dict[str, Optional[str]]:
    """按编号优先、位置其次、修改要求/标题兜底的顺序推断责任阶段。

    返回 {stage, route_by}；stage=None 表示无法可靠判断（交给用户下拉选择）。
    """
    pos = str(item.get("pos") or "")
    text_all = " ".join([pos, str(item.get("title") or ""), str(item.get("fix") or "")])
    m = _STAGE_BY_ID_RE.search(pos) or _STAGE_BY_ID_RE.search(text_all)
    if m:
        prefix = m.group(1).upper()
        sid = {
            "MOTION": "video-prompts", "GROUP": "video-prompts", "MUSIC": "video-prompts",
            "SHOT": "storyboard", "IMG": "image-prompts", "REF": "assets",
        }[prefix]
        return {"stage": sid, "route_by": f"编号 {m.group(0)}"}

    for sid, words in _ROUTE_KEYWORDS:
        # 位置字段优先匹配；位置没提再在整个问题描述里找
        for scope in (pos, text_all):
            if not scope:
                continue
            for w in words:
                if w in scope:
                    return {"stage": sid, "route_by": f"关键词「{w}」"}
    return {"stage": None, "route_by": ""}


def parse(text: str) -> dict:
    """解析审查报告 Markdown 为结构化结论与 REV 列表。"""
    text = text or ""
    conclusion = (_CONCL_RE.search(text) or [None, ""])[1] if _CONCL_RE.search(text) else ""
    rm = _RANGE_RE.search(text)
    mm = _MODE_RE.search(text)
    items: List[dict] = []
    cur: Optional[dict] = None
    last_field: Optional[str] = None
    seq = 0
    field_map = {
        "位置": "pos", "证据": "evidence", "影响": "impact",
        "修改要求": "fix", "规则": "rule",
    }
    for line in text.splitlines():
        h = _HEAD_RE.match(line)
        if h:
            seq += 1
            rid = h.group(2) or f"REV-未编号-{seq:02d}"
            cur = {
                "id": rid,
                "level": h.group(1).capitalize(),
                "title": (h.group(3) or "").strip(),
                "pos": "", "evidence": "", "impact": "", "fix": "", "rule": "",
            }
            items.append(cur)
            last_field = None
            continue
        if cur is None:
            continue
        f = _FIELD_RE.match(line)
        if f:
            key = field_map.get(f.group(1).strip())
            if key:
                cur[key] = f.group(2)
                last_field = key
                continue
        # 多行续写：缩进的非空行并回上一个字段（证据/修改要求常换行）
        s = line.strip()
        if s and last_field and not line.startswith("#"):
            cur[last_field] = (cur[last_field] + " " + s).strip()

    counts = {"blocker": 0, "major": 0, "minor": 0, "note": 0}
    for it in items:
        k = it["level"].lower()
        if k in counts:
            counts[k] += 1
    return {
        "conclusion": conclusion,
        "range": (rm.group(1).strip() if rm else ""),
        "mode": (mm.group(1).strip() if mm else ""),
        "items": items,
        "counts": counts,
    }


def summary(proj, ep: str) -> dict:
    stage = BY_ID["review"]
    text = proj.read_doc(stage, ep) or ""
    parsed = parse(text)
    candidates = [{"id": s.id, "name": s.name} for s in STAGES if s.id != "review"]
    out_items = []
    for idx, it in enumerate(parsed["items"]):
        r = route(it)
        sid = r["stage"]
        # 该阶段现在能不能直接修（门禁修复/改写本身也要依赖上游齐全）
        can_fix = bool(sid and proj.can_run(BY_ID[sid], ep))
        out_items.append({
            **it,
            "key": f"{it['id']}-{idx}",
            "stage": sid,
            "stage_name": _stage_name(sid),
            "route_by": r["route_by"],
            "can_fix": can_fix,
            "block_reason": (proj.block_reason(BY_ID[sid], ep) if sid else "") or "",
            "extra_blocker": to_extra_blockers([it])[0],
        })
    groups: List[dict] = []
    by_sid: Dict[str, dict] = {}
    for it in out_items:
        gkey = it["stage"] or "__unrouted__"
        g = by_sid.get(gkey)
        if not g:
            g = {
                "stage": it["stage"],
                "stage_name": it["stage_name"],
                "count": 0,
                "blockers": 0,
                "can_fix": True if it["stage"] else False,
                "items": [],
            }
            by_sid[gkey] = g
            groups.append(g)
        g["count"] += 1
        if it["level"] == "Blocker":
            g["blockers"] += 1
        g["items"].append(it)
        if not it["can_fix"]:
            g["can_fix"] = False
    for g in groups:
        g["extra_blockers"] = to_extra_blockers(g["items"])

    order = {c["id"]: i for i, c in enumerate(candidates)}
    groups.sort(key=lambda g: (g["stage"] is None, order.get(g["stage"], 99)))
    return {
        "ep": ep,
        "exists": bool(text.strip()),
        "conclusion": parsed["conclusion"],
        "range": parsed["range"],
        "mode": parsed["mode"],
        "counts": parsed["counts"],
        "total": len(out_items),
        "items": out_items,
        "by_stage": groups,
        "candidate_stages": candidates,
    }


def to_extra_blockers(items: List[dict]) -> List[dict]:
    """把 REV 问题单转成 gate_fix 能直接吃的问题单格式。"""
    out = []
    for it in items[:30]:
        rid = str(it.get("id") or "REV")
        parts = [
            f"[审查回修 {it.get('level') or ''}] {it.get('title') or ''}".strip(),
            f"位置：{it.get('pos') or '未注明'}",
        ]
        if it.get("evidence"):
            parts.append(f"证据：{it['evidence']}")
        if it.get("impact"):
            parts.append(f"影响：{it['impact']}")
        if it.get("rule"):
            parts.append(f"规则：{it['rule']}")
        msg = "；".join(parts)
        fix_text = str(it.get("fix") or "").strip() or "按审查修改要求修正对应内容，保持格式规范不变"
        out.append({
            "id": rid,
            "ref": rid,
            "level": "blocker",
            "message": msg,
            "fix": fix_text,
        })
    return out
