"""影响传播：上游文档内容变了，下游自动标「需重跑」。

设计边界：
1. 只判「内容哈希」与「记录时的输入哈希」，不靠模型、不靠猜；纯代码、可复现。
2. 不动 `Project.passed()` 的语义（门禁曾经通过就是 passed），所以下游 `can_run`
   的依赖检查不会因为上游 stale 被硬锁死，用户仍然能按顺序重跑。
3. 区分两种 stale：
   - upstream_changed：上游文档在通过后被改了 → 可进自动流水线的重跑计划；
   - own_modified：本阶段文档被人工改过 → 只提示「需重跑/确认」，不自动覆盖用户手改稿。
4. 门禁通过时（`Project.gate`）写入 `input_hashes`（直接上游文档 sha256）与
   `own_hash`。老项目没有这些字段时退化为 mtime 兜底，不会一升级就满屏标脏。
"""

from __future__ import annotations

import hashlib
import time
from typing import Dict, List, Optional

from . import skills
from .stages import BY_ID, STAGES

__all__ = ["sha_text", "evaluate", "summary"]


def sha_text(text: str) -> str:
    return hashlib.sha256((text or "").replace("\r\n", "\n").encode("utf-8")).hexdigest()


def _parse_ts(s: Optional[str]) -> Optional[float]:
    if not s:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
        try:
            return time.mktime(time.strptime(str(s)[:19], fmt))
        except (TypeError, ValueError):
            continue
    return None


def _doc_mtime(proj, stage, episode: str) -> Optional[float]:
    try:
        p = proj.doc_path(stage, episode)
        if p.is_file():
            return p.stat().st_mtime
        if stage.book_rel:
            old = proj.ep_dir(episode) / stage.doc
            if old.is_file():
                return old.stat().st_mtime
            ep_root = proj.path / "剧集"
            if ep_root.is_dir():
                times = [
                    f.stat().st_mtime
                    for f in ep_root.glob(f"EP*/{stage.doc}")
                    if f.is_file()
                ]
                return max(times) if times else None
    except OSError:
        return None
    return None


def refresh_after_system_edit(proj, stage_id: str, episode: str) -> None:
    """系统跨阶段自动改写文档（如跑视频提示词前把「待补参考图」改为「文生视频」）后，
    同步本阶段 `own_hash` 以及已 `passed` 下游的 `input_hashes[stage_id]`。

    `Project.write_doc` 只覆盖正文、保留 `passed` 状态而不刷新哈希基线；若不管它，
    impact.evaluate 会把这次系统改写误判成「本阶段文档在通过后被修改过」。
    这里不改 status / gate 结论，只把哈希基线对齐到系统改写后的文本。
    """
    recs = (proj.meta.get("episodes") or {}).get(episode)
    if not isinstance(recs, dict):
        return
    stage = BY_ID.get(stage_id)
    if stage is None:
        return
    h = sha_text(proj.read_doc(stage, episode))
    dirty = False
    rec = recs.get(stage_id)
    if isinstance(rec, dict) and rec.get("status") == "passed" and rec.get("own_hash") != h:
        rec["own_hash"] = h
        dirty = True
    for down_id, down_rec in recs.items():
        if down_id == stage_id or not isinstance(down_rec, dict):
            continue
        if down_rec.get("status") != "passed":
            continue
        dstage = BY_ID.get(down_id)
        ih = down_rec.get("input_hashes")
        if dstage is not None and stage_id in dstage.deps and isinstance(ih, dict) and ih.get(stage_id) != h:
            ih[stage_id] = h
            dirty = True
    if dirty:
        proj.save()


def _heal_pending_ref_rewrite(proj, sb_stage, episode: str, rec: dict, own_hash: str) -> bool:
    """精确自愈已被旧版 bug 标脏的分镜：仅当「通过时快照 → 当前正文」的全部差异
    恰好就是 `resolve_pending_refs_to_text2video` 这一次替换时才刷新基线，绝不吞人工改稿。
    """
    try:
        from .project import resolve_pending_refs_to_text2video
        versions = proj.list_versions(sb_stage, episode)
        for item in versions[:3]:
            vid = item.get("id")
            if not vid:
                continue
            snap = proj.read_version(sb_stage, episode, vid)
            if sha_text(snap) != own_hash:
                continue
            converted, n = resolve_pending_refs_to_text2video(snap)
            if n > 0 and converted == proj.read_doc(sb_stage, episode):
                refresh_after_system_edit(proj, sb_stage.id, episode)
                return True
    except Exception:  # noqa: BLE001
        return False
    return False


def evaluate(proj, episode: str) -> dict:
    """计算某集各已通过阶段的 stale 情况。

    返回：
    - `stale`：所有需重跑的阶段 id（含 upstream_stale 与 own_modified）
    - `upstream_stale`：上游改动导致的 stale（自动流水线会重跑这些）
    - `details`：`{stage_id: {stale, upstream_changed, own_modified, reasons, changed_deps}}`
    """
    eps_meta = proj.meta.get("episodes") or {}
    recs = eps_meta.get(episode) or {}
    text_cache: Dict[str, str] = {}
    hash_cache: Dict[str, str] = {}

    def doc_text(sid: str) -> str:
        if sid not in text_cache:
            text_cache[sid] = proj.read_doc(BY_ID[sid], episode)
        return text_cache[sid]

    def doc_hash(sid: str) -> str:
        if sid not in hash_cache:
            hash_cache[sid] = sha_text(doc_text(sid))
        return hash_cache[sid]

    details: Dict[str, dict] = {}
    stale_ids: List[str] = []
    up_ids: List[str] = []
    skill_stale_ids: List[str] = []
    image_changed_ids: List[str] = []
    skill_digest_cache: Dict[str, str] = {}
    image_baseline_now: Optional[dict] = None

    # 分集地图区间基线：本集 chapter_range 变了，本集已过阶段都应标 stale
    has_novel_index = False
    spans_map: Dict[str, tuple] = {}
    try:
        from . import episode_map as _emap
        has_novel_index = _emap.load_novel_seqs(proj.path) is not None
        spans_map = _emap.episode_spans_map(proj.path)
    except Exception:  # noqa: BLE001
        has_novel_index, spans_map = False, {}

    def cur_map_span_hash() -> str:
        if not has_novel_index:
            return ""
        sp = spans_map.get(episode)
        return sha_text(f"{sp[0]}-{sp[1]}" if sp else "none")

    def current_skill_digest(sid: str) -> str:
        if sid not in skill_digest_cache:
            try:
                sk = skills.load(BY_ID[sid].skill)
                skill_digest_cache[sid] = sk.digest() if sk is not None else ""
            except Exception:  # noqa: BLE001
                skill_digest_cache[sid] = ""
        return skill_digest_cache[sid]

    def current_images_digest(sid: str) -> dict:
        nonlocal image_baseline_now
        try:
            from . import images as _images
            return _images.bound_image_digest(proj, episode, sid) or {}
        except Exception:  # noqa: BLE001
            return {}

    for s in STAGES:
        rec = recs.get(s.id) or {}
        if rec.get("status") != "passed":
            continue
        if not doc_text(s.id).strip():
            continue
        gate = rec.get("gate") or {}
        at_ts = _parse_ts(gate.get("at")) or _parse_ts(rec.get("updated"))

        own_hash = rec.get("own_hash")
        if isinstance(own_hash, str) and own_hash:
            own_modified = doc_hash(s.id) != own_hash
            if own_modified and s.id == "storyboard":
                if _heal_pending_ref_rewrite(proj, s, episode, rec, own_hash):
                    own_modified = False
        else:
            mt = _doc_mtime(proj, s, episode)
            own_modified = bool(mt and at_ts and mt > at_ts + 1)

        ih = rec.get("input_hashes")
        ih_map = ih if isinstance(ih, dict) else {}
        changed_deps: List[str] = []
        for d in s.deps:
            if d not in BY_ID:
                continue
            if d in ih_map:
                if doc_hash(d) != ih_map.get(d):
                    changed_deps.append(d)
            elif not ih_map and at_ts:
                # 老记录没存输入哈希：按上游文档 mtime 晚于本阶段通过时间兜底
                mt_up = _doc_mtime(proj, BY_ID[d], episode)
                if mt_up and mt_up > at_ts + 1:
                    changed_deps.append(d)

        map_changed = False
        map_reasons: List[str] = []
        if s.id not in ("analyze", "music"):
            if rec.get("map_span_stale"):
                map_changed = True
                map_reasons.append(str(rec.get("map_stale_reason") or "分集地图区间已调整，当前稿按旧区间生成"))
            else:
                old_mh = rec.get("map_span_hash")
                if isinstance(old_mh, str) and old_mh and cur_map_span_hash() != old_mh:
                    map_changed = True
                    map_reasons.append("分集地图中本集的原著章节区间已变更，当前稿仍是按旧区间生成的")

        reasons: List[str] = []
        if changed_deps:
            names = "》《".join(BY_ID[d].name for d in changed_deps)
            reasons.append(f"上游《{names}》在通过后有改动，本阶段仍是按旧稿生成的")
        if map_changed:
            reasons.extend(map_reasons)
        if own_modified:
            reasons.append("本阶段文档在通过后被修改过（手动改稿可点「只跑门禁」确认新版）")

        is_stale = bool(changed_deps or own_modified or map_changed)
        # 技能换版：只在「通过时记了 skill_digest」的前提下比较，老记录不追溯标脏。
        # 单独标记，不进 stale / upstream_stale，避免换次技能全文档标脏自动重跑。
        old_sd = str(rec.get("skill_digest") or "")
        new_sd = current_skill_digest(s.id) if old_sd else ""
        skill_changed = bool(old_sd and new_sd and old_sd != new_sd)
        skill_reasons: List[str] = []
        if skill_changed:
            skill_reasons.append(f"技能已换版（{old_sd} → {new_sd}），本阶段仍是按旧版技能产出的，建议重跑")
            skill_stale_ids.append(s.id)

        # 参考图/首帧绑定变更：只提示复核图片相关引用，不强制重跑文本阶段
        image_changed = False
        if s.id in ("storyboard", "video-prompts") and isinstance(rec.get("image_baseline"), dict):
            base_imgs = rec.get("image_baseline") or {}
            now_imgs = current_images_digest(s.id)
            if base_imgs != now_imgs:
                image_changed = True
                image_changed_ids.append(s.id)

        details[s.id] = {
            "stale": is_stale,
            "upstream_changed": bool(changed_deps or map_changed),
            "own_modified": own_modified,
            "changed_deps": changed_deps,
            "map_changed": map_changed,
            "reasons": reasons,
            "skill_changed": skill_changed,
            "skill_digest_old": old_sd,
            "skill_digest_new": new_sd,
            "skill_reasons": skill_reasons,
            "image_changed": image_changed,
        }
        if is_stale:
            stale_ids.append(s.id)
        if changed_deps or map_changed:
            up_ids.append(s.id)

    return {
        "stale": stale_ids,
        "upstream_stale": up_ids,
        "own_modified": [sid for sid, d in details.items() if d["own_modified"]],
        "skill_stale": skill_stale_ids,
        "image_changed": image_changed_ids,
        "details": details,
    }


def summary(proj, episode: str) -> dict:
    """给项目详情接口用的精简摘要。"""
    ev = evaluate(proj, episode)
    by_id = {s.id: s for s in STAGES}
    items = []
    for sid in ev["stale"]:
        d = ev["details"].get(sid) or {}
        items.append({
            "stage": sid,
            "name": by_id[sid].name if sid in by_id else sid,
            "upstream_changed": bool(d.get("upstream_changed")),
            "own_modified": bool(d.get("own_modified")),
            "changed_deps": d.get("changed_deps") or [],
            "reasons": d.get("reasons") or [],
        })
    return {
        "count": len(items),
        "stale": ev["stale"],
        "upstream_stale": ev["upstream_stale"],
        "items": items,
        "skill_stale": ev.get("skill_stale") or [],
        "image_changed": ev.get("image_changed") or [],
        "skill_items": [
            {
                "stage": sid,
                "name": by_id[sid].name if sid in by_id else sid,
                "reasons": (ev["details"].get(sid) or {}).get("skill_reasons") or [],
            }
            for sid in (ev.get("skill_stale") or [])
        ],
    }
