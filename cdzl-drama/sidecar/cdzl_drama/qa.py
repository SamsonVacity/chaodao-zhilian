"""只读问答抽屉：围绕当前集/阶段的 4 个固定问题。

只读现有状态、提示词构成、依赖图、影响传播与版本快照 —— 不调模型，不新增状态源：
1. 为什么锁着：前置未过 / block_reason / 去这一步；
2. 这一步喂了什么：技能与版本、上游文档与字数、参考文件及预算占用、输出上限与模型；
3. 改了会影响谁：依赖图上所有传递下游，以及其中已通过、会被标「需重跑」的阶段；
4. 上版改了什么、要不要重跑下游：最近一次快照与当前稿的行级 diff 统计 + 下游受影响列表。
"""

from __future__ import annotations

import difflib
from typing import Dict, List, Optional

from .config import config
from .stages import BY_ID, STAGES

__all__ = ["overview"]


def _passed(proj, ep: str) -> set:
    try:
        return set(proj.passed(ep))
    except Exception:  # noqa: BLE001
        return set()


def _transitive_downstream(stage_id: str) -> List[str]:
    order = [s.id for s in STAGES]
    children: Dict[str, List[str]] = {sid: [] for sid in order}
    for s in STAGES:
        for d in s.deps:
            if d in children:
                children[d].append(s.id)
    seen = set()
    stack = list(children.get(stage_id) or [])
    while stack:
        cur = stack.pop()
        if cur in seen:
            continue
        seen.add(cur)
        stack.extend(children.get(cur) or [])
    return [sid for sid in order if sid in seen]


def _stage_row(proj, ep: str, sid: str, passed: set, states: dict, stale_ids: set) -> dict:
    st = BY_ID[sid]
    return {
        "id": sid,
        "name": st.name,
        "doc": st.doc,
        "status": states.get(sid) or ("passed" if sid in passed else "locked"),
        "passed": sid in passed,
        "stale": sid in stale_ids,
        "can_run": bool(proj.can_run(st, ep)),
        "block_reason": proj.block_reason(st, ep),
    }


def _locked(proj, ep: str, stage_id: str) -> dict:
    passed = _passed(proj, ep)
    states = proj.states(ep)
    s = BY_ID[stage_id]
    can_run = bool(proj.can_run(s, ep))
    block_reason = proj.block_reason(s, ep)
    missing = []
    analyze_req = False
    try:
        analyze_req = bool(proj.source_extract_started())
    except Exception:  # noqa: BLE001
        pass
    for d in s.deps:
        if d not in BY_ID:
            continue
        if d in passed:
            continue
        # 可选上游（非原著分析必跑时）不算硬锁原因
        if BY_ID[d].optional and not (d == "analyze" and analyze_req):
            continue
        missing.append({
            "id": d, "name": BY_ID[d].name, "doc": BY_ID[d].doc,
            "status": states.get(d) or "pending",
        })

    all_locked = []
    for st in STAGES:
        if st.id in passed or states.get(st.id) == "passed":
            continue
        if st.optional and st.id != "analyze":
            continue
        br = proj.block_reason(st, ep)
        if br or not proj.can_run(st, ep):
            all_locked.append({
                "id": st.id, "name": st.name,
                "reason": br or "前置阶段还没通过质量检查",
            })

    if can_run:
        summary = f"「{s.name}」已经解锁，可以直接运行（当前状态：{states.get(s.id) or '未开始'}）。"
        action = {"label": f"运行 {s.name}", "kind": "run", "stage": stage_id}
    elif block_reason:
        summary = f"「{s.name}」暂时锁着：{block_reason}"
        action = {"label": "去原著页拆解", "kind": "goto_tab", "tab": "source", "stage": stage_id}
    elif missing:
        names = "、".join(m["name"] for m in missing)
        first = missing[0]["id"]
        summary = f"「{s.name}」在等前置质量检查通过：{names}。先通过「{missing[0]['name']}」就会解锁。"
        action = {"label": f"去 {missing[0]['name']}", "kind": "goto_stage", "stage": first}
    else:
        summary = f"「{s.name}」当前还不能运行（前置依赖未满足）。"
        action = {"label": "查看前置阶段", "kind": "goto_stage", "stage": s.deps[0] if s.deps else stage_id}

    return {
        "question": "为什么锁着？",
        "stage": stage_id,
        "can_run": can_run,
        "summary": summary,
        "block_reason": block_reason or "",
        "missing_deps": missing,
        "other_locked": all_locked,
        "action": action,
    }


def _fed(proj, ep: str, stage_id: str) -> dict:
    from . import skills as _skills
    from .project import build_prompt, is_skeleton_text, load_skill_for

    s = BY_ID[stage_id]
    skill = load_skill_for(s)
    _msgs, inject = build_prompt(s, skill, proj, ep, "")
    picked, dropped = skill.pick_references_with_report(budget=s.refs_budget, prefer=s.refs)

    upstream_docs = []
    for dep in s.deps:
        if dep not in BY_ID:
            continue
        ds = BY_ID[dep]
        txt = proj.read_doc(ds, ep)
        if txt.strip() and not is_skeleton_text(txt):
            upstream_docs.append({
                "id": dep, "name": ds.name, "doc": ds.doc, "chars": len(txt),
            })

    extra_names = []
    for eid in s.extra_skills:
        ex = _skills.load(eid)
        if ex is not None:
            extra_names.append(eid)

    return {
        "question": "这一步喂了什么？",
        "stage": stage_id,
        "stage_name": s.name,
        "doc": s.doc,
        "summary": (
            f"模型「{config.model_for(s)}」（输出上限 {config.max_tokens_for(s)} tokens）；"
            f"主技能 {stage_skill_label(s)}（{inject.get('skill_chars', 0)} 字），"
            f"参考资料注入 {len(picked)} 份 / 共 {inject.get('refs_chars', 0)} 字（预算 {s.refs_budget} 字），"
            f"上游文档 {len(upstream_docs)} 份，合计提示词约 {inject.get('prompt_chars', 0)} 字。"
        ),
        "model": config.model_for(s),
        "max_tokens": config.max_tokens_for(s),
        "skill": s.skill,
        "skill_digest": skill.digest(),
        "skill_chars": inject.get("skill_chars", 0),
        "extra_skills": extra_names,
        "refs": [{"name": n, "chars": len(t)} for n, t in picked],
        "refs_dropped": list(dropped or []),
        "refs_budget": s.refs_budget,
        "refs_chars": inject.get("refs_chars", 0),
        "upstream_docs": upstream_docs,
        "upstream_budget": config.context_budget,
        "upstream_chars": inject.get("upstream_chars", 0),
        "extract_stats": {k: v for k, v in inject.items() if k.startswith(("extract_", "book_", "map_"))},
        "memory_chars": inject.get("memory_chars", 0),
        "prompt_chars": inject.get("prompt_chars", 0),
    }


def stage_skill_label(s) -> str:
    return s.skill or ""


def _impact(proj, ep: str, stage_id: str, stale_ids: set) -> dict:
    passed = _passed(proj, ep)
    states = proj.states(ep)
    down_ids = _transitive_downstream(stage_id)
    downstream = [_stage_row(proj, ep, sid, passed, states, stale_ids) for sid in down_ids]
    invalidate = [r for r in downstream if r["passed"]]
    cur_stale = [sid for sid in sorted(stale_ids) if sid in BY_ID]
    s = BY_ID[stage_id]
    return {
        "question": "改了这一步会影响谁？",
        "stage": stage_id,
        "stage_name": s.name,
        "summary": (
            f"直接改「{s.name}」文档，下游共 {len(downstream)} 个阶段依赖它（直接或间接）；"
            f"其中 {len(invalidate)} 个已经通过质量检查，会在上游内容哈希变化后被标成「需重跑」。"
        ),
        "downstream": downstream,
        "downstream_passed_ids": [r["id"] for r in invalidate],
        "downstream_passed_names": [r["name"] for r in invalidate],
        "current_stale_ids": cur_stale,
        "current_stale_names": [BY_ID[i].name for i in cur_stale],
        "note": "文档哈希门禁：只有直接上游文档内容真变了才标需重跑；改完重跑本阶段后，下游仍保持旧稿直到你重跑它们。",
    }


def _diff_summary(old_text: str, new_text: str) -> dict:
    a = (old_text or "").splitlines()
    b = (new_text or "").splitlines()
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    added = deleted = blocks = 0
    samples: List[dict] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            continue
        blocks += 1
        if tag in ("replace", "delete"):
            deleted += i2 - i1
        if tag in ("replace", "insert"):
            added += j2 - j1
        if len(samples) < 12:
            if tag == "delete":
                samples.append({"kind": "del", "text": (a[i1] if i1 < len(a) else "")[:100]})
            elif tag == "insert":
                samples.append({"kind": "add", "text": (b[j1] if j1 < len(b) else "")[:100]})
            else:
                samples.append({"kind": "del", "text": (a[i1] if i1 < len(a) else "")[:100]})
                samples.append({"kind": "add", "text": (b[j1] if j1 < len(b) else "")[:100]})
    return {
        "added_lines": added,
        "deleted_lines": deleted,
        "changed_blocks": blocks,
        "old_chars": len(old_text or ""),
        "new_chars": len(new_text or ""),
        "char_delta": len(new_text or "") - len(old_text or ""),
        "samples": samples[:12],
    }


def _last_diff(proj, ep: str, stage_id: str, stale_ids: set) -> dict:
    s = BY_ID[stage_id]
    passed = _passed(proj, ep)
    states = proj.states(ep)
    down_ids = _transitive_downstream(stage_id)
    invalidate = [sid for sid in down_ids if sid in passed]
    versions = proj.list_versions(s, ep)
    cur_text = proj.read_doc(s, ep)
    base = {
        "question": "上版改了什么、要不要重跑下游？",
        "stage": stage_id,
        "stage_name": s.name,
        "need_rerun_downstream": invalidate,
        "need_rerun_names": [BY_ID[i].name for i in invalidate],
    }
    if not versions:
        return {
            **base,
            "available": False,
            "summary": f"「{s.name}」还没有历史版本快照（每次覆盖前会自动存一份）。",
        }
    latest = versions[0]
    old_text = proj.read_version(s, ep, latest["id"])
    st = _diff_summary(old_text, cur_text)
    changed = bool(st["added_lines"] or st["deleted_lines"])
    if not changed:
        summary = f"当前稿与最近一次快照（{latest.get('at') or latest['id']}）内容一致，没有新增改动。"
    else:
        summary = (
            f"相对最近快照（{latest.get('at') or latest['id']}）："
            f"新增 {st['added_lines']} 行、删除 {st['deleted_lines']} 行，字数变化 {st['char_delta']:+d}。"
        )
        if invalidate:
            summary += f" 以下 {len(invalidate)} 个已通过下游仍是按旧版生成的，建议重跑：{'、'.join(BY_ID[i].name for i in invalidate[:5])}{'…' if len(invalidate) > 5 else ''}。"
        else:
            summary += " 下游还没有已通过的产出，不需要重跑下游。"
    return {**base, **st, "available": True, "changed": changed, "version_id": latest["id"], "version_at": latest.get("at"), "summary": summary}


def overview(proj, ep: str, stage_id: str = "") -> dict:
    sid = stage_id if stage_id in BY_ID else next(
        (s.id for s in STAGES if proj.can_run(s, ep) and s.id not in _passed(proj, ep)),
        STAGES[0].id,
    )
    from . import impact as _impact_mod

    ev = _impact_mod.evaluate(proj, ep)
    stale_ids = set(ev.get("stale") or [])
    # 确保单次调用内不重复触发 find_by_key：_impact 参数只需要 stale_ids
    return {
        "ep": ep,
        "stage": sid,
        "locked": _locked(proj, ep, sid),
        "fed": _fed(proj, ep, sid),
        "impact": _impact(proj, ep, sid, stale_ids),
        "last_diff": _last_diff(proj, ep, sid, stale_ids),
    }
