"""4 个结构化产物的轻量契约 manifest 与跨条目引用完整性校验（纯规则，不调模型）。

4 个产物阶段：`develop`（分集地图）、`image-prompts`（IMG-*）、`storyboard`（SHOT-*）、
`video-prompts`（MOTION-* 与 MUSIC-*）。每次门禁通过时自动落 `.cdzl-contract/<阶段>.json`：
条目 ID、类型、引用的上游 ID、绑定图片路径、提示词哈希。

契约校验分级（独立报告 + 附进导出包，不偷改官方门禁结论）：
- blocker：
  - `CT-MOTION-SHOT`：MOTION 没写对应分镜镜头号，或指向分镜表里不存在的 SHOT；
  - `CT-MOTION-DUR`：MOTION 与对应 SHOT 的时长都写了但数值不一致（容差 0.05s）。
- warning：
  - `CT-SHOT-IMG`：SHOT 的 `图片提示词项` / `PLAN` 指向的 `IMG-*` 在《图片提示词.md》里不存在；
  - `CT-SHOT-PLAN`：SHOT 的 `PLAN` 槽位指向的 `SHOT-*` 不存在，或 `REF-*` 写的图片相对路径在磁盘上不存在；
  - `CT-MUSIC-SHOT`：MUSIC 区间引用了不存在的 SHOT，或区间起点镜头序号在终点镜头之后；
  - `CT-MUSIC-COVER`：多个按镜头区间铺乐的 MUSIC 条目之间有镜头缺口或重叠；
  - `CT-FIRST-FRAME`：导出前检查的分镜首帧绑定图覆盖率未到 100%（附未绑定镜头清单）。
"""

from __future__ import annotations

import datetime
import json
import pathlib
import re
from typing import Dict, List, Optional

from . import export, images, music_prompts
from .stages import BY_ID

CONTRACT_STAGES = ("develop", "image-prompts", "storyboard", "video-prompts")
DIR_NAME = ".cdzl-contract"

_SHOT_RE = re.compile(r"\bSHOT-[A-Z0-9-]+\b")
_IMG_RE = re.compile(r"\bIMG-[A-Z0-9-]+\b")
_PLAN_TARGET_RE = re.compile(r"PLAN-[A-Z0-9-]+[^·\n]*·\s*(IMG-[A-Z0-9-]+|SHOT-[A-Z0-9-]+)")
_REF_PATH_RE = re.compile(r"REF-[A-Z0-9-]+[^·\n]*·\s*([^《（\n]+)")
_NUM_RE = re.compile(r"\d+(?:\.\d+)?")


def _sha(text: str) -> str:
    import hashlib

    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()[:16]


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _num(v) -> Optional[float]:
    m = _NUM_RE.search(str(v or ""))
    return float(m.group(0)) if m else None


def _safe_rel(proj, rel: str) -> bool:
    if not rel:
        return False
    p = pathlib.PurePosixPath(rel.replace("\\", "/"))
    if p.is_absolute() or ".." in p.parts:
        return False
    try:
        rp = (proj.path / rel).resolve()
        rp.relative_to(proj.path.resolve())
    except (ValueError, OSError):
        return False
    return rp.is_file()


def _binding_lookup(proj, ep: str):
    bmap = images.bindings_map(proj, ep)
    by_base: Dict[str, Dict[str, dict]] = {}
    for b in bmap.values():
        by_base.setdefault(b.get("base_id") or "", {})[b.get("part") or ""] = b
    return bmap, by_base


def _img_bound_rel(img_id: str, ep: str, bmap: dict, by_base: dict) -> str:
    b = bmap.get(f"{ep}|{images._norm_key(img_id)}") or (by_base.get(img_id, {}) or {}).get("image")
    return (b or {}).get("rel") or ""


def _shot_part_rel(shot_id: str, part: str, by_base: dict) -> str:
    b = (by_base.get(shot_id, {}) or {}).get(part)
    return (b or {}).get("rel") or ""


def build_manifest(proj, ep: str, stage_id: str) -> dict:
    stage = BY_ID[stage_id]
    doc_text = proj.read_doc(stage, ep)
    items: List[dict] = []
    all_upstream: List[str] = []

    bmap, by_base = _binding_lookup(proj, ep)

    if stage_id == "develop":
        from . import episode_map as emap

        p = emap.map_path(proj.path)
        records = []
        if p.is_file():
            records, _probs = emap._iter_records(p.read_text(encoding="utf-8", errors="replace"))
        for idx, r in enumerate(records, 1):
            span = emap._span_of(r)
            eid = str(r.get("episode_id") or f"ROW-{idx}")
            rng = r.get("chapter_range") or (f"{span[0]}-{span[1]}" if span else "")
            ups = [f"ch-{span[0]}", f"ch-{span[1]}"] if span else []
            items.append({
                "id": eid, "type": "EPISODE_MAP", "title": r.get("title") or "",
                "chapter_range": rng, "upstream_ids": ups, "bound_images": {},
                "prompt_sha256": _sha(json.dumps(r, ensure_ascii=False, sort_keys=True)),
            })
            for u in ups:
                if u not in all_upstream:
                    all_upstream.append(u)
    elif stage_id == "image-prompts":
        for it in export.parse(doc_text, "image"):
            rel = _img_bound_rel(it["id"], ep, bmap, by_base)
            ups = list(it.get("refs") or [])
            items.append({
                "id": it["id"], "type": "IMG", "name": it.get("name") or "",
                "refs": ups, "upstream_ids": ups,
                "bound_images": ({"saved": rel} if rel else {}),
                "prompt_sha256": _sha(it.get("prompt") or ""),
            })
            for u in ups:
                if u not in all_upstream:
                    all_upstream.append(u)
    elif stage_id == "storyboard":
        for s in export.parse(doc_text, "shot"):
            if not s["id"].startswith(("SHOT-", "GROUP-")):
                continue
            fields = s.get("fields") or {}
            img_refs = list(dict.fromkeys(_IMG_RE.findall(fields.get("图片提示词项") or "") + (s.get("refs") or [])))
            plan_targets = list(dict.fromkeys(_PLAN_TARGET_RE.findall(fields.get("输入参考图") or "")))
            ups = list(dict.fromkeys(img_refs + plan_targets + (s.get("refs") or [])))
            fb = _shot_part_rel(s["id"], "first", by_base)
            tb = _shot_part_rel(s["id"], "tail", by_base)
            items.append({
                "id": s["id"], "type": "SHOT", "name": s.get("name") or "",
                "duration": _num(s.get("duration")),
                "image_item_refs": [x for x in img_refs if x.startswith("IMG-")],
                "plan_targets": plan_targets,
                "refs": list(s.get("refs") or []),
                "upstream_ids": ups,
                "bound_images": {k: v for k, v in (("first", fb), ("tail", tb)) if v},
                "prompt_sha256": _sha(s.get("prompt") or ""),
            })
            for u in ups:
                if u not in all_upstream:
                    all_upstream.append(u)
    elif stage_id == "video-prompts":
        bmap_s = by_base
        for v in export.parse(doc_text, "video"):
            if not v["id"].startswith("MOTION-"):
                continue
            sm = _SHOT_RE.search(str(v.get("source_shot") or ""))
            sid = sm.group(0) if sm else ""
            ups = list(dict.fromkeys(([sid] if sid else []) + (v.get("refs") or [])))
            first_rel = _shot_part_rel(sid, "first", bmap_s) if sid else ""
            items.append({
                "id": v["id"], "type": "MOTION", "name": v.get("name") or "",
                "source_shot": sid, "duration": _num(v.get("duration")),
                "mode": v.get("mode") or "", "refs": list(v.get("refs") or []), "upstream_ids": ups,
                "bound_images": ({"source_first": first_rel} if first_rel else {}),
                "prompt_sha256": _sha(v.get("prompt") or ""),
            })
            for u in ups:
                if u not in all_upstream:
                    all_upstream.append(u)
        for m in music_prompts.parse(doc_text):
            items.append({
                "id": m["id"], "type": "MUSIC", "name": m.get("title") or "",
                "music_kind": m.get("kind") or "", "range": m.get("range") or "",
                "shots": list(m.get("shots") or []), "upstream_ids": list(m.get("shots") or []),
                "bound_images": {}, "prompt_sha256": _sha(m.get("prompt") or ""),
            })
            for sid in m.get("shots") or []:
                if sid not in all_upstream:
                    all_upstream.append(sid)

    return {
        "version": 1,
        "stage": stage_id,
        "stage_name": stage.name,
        "ep": ep,
        "doc": stage.doc,
        "generated_at": _now(),
        "doc_sha256": _sha(doc_text),
        "counts": len(items),
        "upstream_ids": all_upstream,
        "items": items,
    }


def manifest_path(proj, stage_id: str) -> pathlib.Path:
    return proj.path / DIR_NAME / f"{stage_id}.json"


def write_manifest(proj, ep: str, stage_id: str) -> Optional[str]:
    if stage_id not in CONTRACT_STAGES:
        return None
    m = build_manifest(proj, ep, stage_id)
    d = proj.path / DIR_NAME
    d.mkdir(parents=True, exist_ok=True)
    out = manifest_path(proj, stage_id)
    tmp = out.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(out)
    return out.relative_to(proj.path).as_posix()


def write_for_stage(proj, ep: str, stage_id: str) -> None:
    """供 `Project.gate()` 门禁通过分支调用：失败绝不影响门禁结论。"""
    if stage_id in CONTRACT_STAGES:
        write_manifest(proj, ep, stage_id)


def check(proj, ep: str) -> dict:
    """跨条目引用完整性契约检查（只读文档与绑定关系，不写文件）。"""
    sb_text = proj.read_doc(BY_ID["storyboard"], ep)
    img_text = proj.read_doc(BY_ID["image-prompts"], ep)
    vp_text = proj.read_doc(BY_ID["video-prompts"], ep)

    shots = [s for s in export.parse(sb_text, "shot") if s["id"].startswith("SHOT-")]
    shot_ids = {s["id"] for s in shots}
    shot_order = [s["id"] for s in shots]
    shot_idx = {sid: i for i, sid in enumerate(shot_order)}
    shot_dur = {s["id"]: _num(s.get("duration")) for s in shots}

    images_list = export.parse(img_text, "image")
    img_ids = {i["id"] for i in images_list}
    motions = [v for v in export.parse(vp_text, "video") if v["id"].startswith("MOTION-")]
    musics = music_prompts.parse(vp_text)

    bmap, by_base = _binding_lookup(proj, ep)
    del bmap

    blockers: List[dict] = []
    warnings: List[dict] = []

    def blk(code: str, item_id: str, message: str, fix: str):
        blockers.append({"code": code, "level": "blocker", "item_id": item_id, "message": message, "fix": fix})

    def wrn(code: str, item_id: str, message: str, fix: str):
        warnings.append({"code": code, "level": "warning", "item_id": item_id, "message": message, "fix": fix})

    # 1. MOTION ↔ SHOT（分镜存在性与时长一致性 = blocker）
    for v in motions:
        vid = v["id"]
        raw_src = str(v.get("source_shot") or "")
        m = _SHOT_RE.search(raw_src)
        sid = m.group(0) if m else ""
        if not sid or sid not in shot_ids:
            blk("CT-MOTION-SHOT", vid,
                f"{vid} 引用的分镜「{raw_src or '（空）'}」在《分镜.md》里找不到对应 SHOT",
                "把 `- 分镜：` 改成《分镜.md》里已有的 SHOT 编号，或补齐对应镜头分镜")
            continue
        vd, sd = _num(v.get("duration")), shot_dur.get(sid)
        if vd is not None and sd is not None and abs(vd - sd) > 0.05:
            blk("CT-MOTION-DUR", vid,
                f"{vid} 时长 {vd:g}s 与分镜 {sid} 时长 {sd:g}s 不一致",
                f"把 {vid} 的 `- 时长：` 改为 {sd:g}，或与分镜一起对齐到同一时长")

    # 2. SHOT 上游引用（IMG / PLAN / REF 路径 → warning）
    for s in shots:
        sid = s["id"]
        fields = s.get("fields") or {}
        chunk_img_refs = set(_IMG_RE.findall(fields.get("图片提示词项") or ""))
        bad_imgs = sorted(x for x in chunk_img_refs if x not in img_ids)
        if bad_imgs:
            wrn("CT-SHOT-IMG", sid,
                f"{sid} 的图片提示词项引用了《图片提示词.md》里没有的 {'、'.join(bad_imgs[:3])}",
                "核对 IMG 编号拼写，或先在图片提示词阶段补齐该设定图条目")

        ref_field = fields.get("输入参考图") or ""
        plan_targets = _PLAN_TARGET_RE.findall(ref_field)
        bad_targets = sorted({t for t in plan_targets if (t.startswith("IMG-") and t not in img_ids) or (t.startswith("SHOT-") and t not in shot_ids)})
        if bad_targets:
            wrn("CT-SHOT-PLAN", sid,
                f"{sid} 的 PLAN 参考图槽位指向不存在的条目：{'、'.join(bad_targets[:3])}",
                "把 PLAN 槽位指向改成已有的 IMG-* 或 SHOT-* 编号")
        for p in _REF_PATH_RE.findall(ref_field):
            rel = p.strip().strip("（）() ")
            # 形如目录/文件名且含扩展名的才当路径核对，避免误把说明文字当文件名
            if rel and ("/" in rel or "\\" in rel or re.search(r"\.(png|jpe?g|webp|gif|bmp)$", rel, re.I)):
                if not _safe_rel(proj, rel):
                    wrn("CT-SHOT-PLAN", sid,
                        f"{sid} 的 REF 槽位指向的图片路径在项目里不存在：{rel}",
                        "把图片放进项目目录并更新路径，或改绑已保存图片 / 改用 PLAN 槽位")

    # 3. MUSIC 区间与镜头号连续性 / 覆盖（→ warning）
    intervals = []
    for m in musics:
        mid = m["id"]
        rng = m.get("range") or ""
        shots_m = list(m.get("shots") or [])
        bad = [s for s in shots_m if s not in shot_ids] if shot_ids else []
        if bad:
            wrn("CT-MUSIC-SHOT", mid, f"{mid} 区间引用了分镜里不存在的镜头 {'、'.join(bad[:3])}",
                "区间里的 SHOT 编号要与《分镜.md》一致")
        in_seq = [shot_idx[s] for s in shots_m if s in shot_idx]
        if in_seq and min(in_seq) != in_seq[0]:
            # 第一个镜头不在区间起点（例如写成「SHOT-05 至 SHOT-02」）
            if in_seq[0] > in_seq[-1]:
                wrn("CT-MUSIC-SHOT", mid, f"{mid} 区间起点镜头在终点镜头之后（{shots_m[0]} → {shots_m[-1]}）",
                    "把区间起止写成镜头先后顺序（起点在前、终点在后）")
        if "全片" not in rng and in_seq and not bad:
            intervals.append((min(in_seq), max(in_seq), mid))

    if len(intervals) >= 2 and shot_order:
        intervals.sort()
        merged_end = intervals[0][1]
        gaps: List[str] = []
        overlaps: List[str] = []
        covered = set(range(intervals[0][0], intervals[0][1] + 1))
        for a, b, _m in intervals[1:]:
            if a <= merged_end:
                overlaps.extend(shot_order[i] for i in range(a, min(b, merged_end) + 1))
                for i in range(a, min(b, merged_end) + 1):
                    covered.add(i)
            else:
                gaps.extend(shot_order[i] for i in range(merged_end + 1, a))
                for i in range(a, b + 1):
                    covered.add(i)
            merged_end = max(merged_end, b)
        gaps = list(dict.fromkeys(gaps))
        overlaps = list(dict.fromkeys(overlaps))
        if gaps:
            wrn("CT-MUSIC-COVER", "MUSIC", f"配乐区间之间有 {len(gaps)} 个分镜镜头没被覆盖：{'、'.join(gaps[:5])}{'…' if len(gaps) > 5 else ''}",
                "调整 MUSIC 的 `- 区间：` 使相邻音乐衔接，或在说明里注明该段留白")
        if overlaps:
            wrn("CT-MUSIC-COVER", "MUSIC", f"配乐区间有重叠镜头：{'、'.join(overlaps[:5])}{'…' if len(overlaps) > 5 else ''}",
                "如需叠化请保留并忽略本提醒；否则收窄相邻 MUSIC 区间避免重复")

    # 4. 分镜首帧绑定图覆盖率（导出前检查 → warning，附清单）
    first_total = len(shots)
    unbound_first: List[str] = []
    for s in shots:
        if not _shot_part_rel(s["id"], "first", by_base):
            # 兼容 shots 字段指向但还没保存绑定的情况：bindings_map 是唯一权威
            unbound_first.append(s["id"])
    first_bound = first_total - len(unbound_first)
    coverage = round(first_bound / first_total, 4) if first_total else 1.0
    if first_total and unbound_first:
        wrn("CT-FIRST-FRAME", "storyboard",
            f"分镜首帧绑定图覆盖率 {round(coverage * 100, 1)}%（{first_bound}/{first_total}），"
            f"未绑定：{'、'.join(unbound_first[:8])}{'…' if len(unbound_first) > 8 else ''}",
            "到「图片交付 / 分镜与首帧」确认保存首帧图并绑定到对应 SHOT；文生视频未垫图的镜头可忽略本提醒")

    counts = {
        "shots": first_total, "motions": len(motions),
        "images": len(images_list), "music": len(musics),
        "bound_first_frames": first_bound,
    }
    return {
        "ok": not blockers,
        "ep": ep,
        "checked_at": _now(),
        "counts": counts,
        "first_frame_coverage": coverage,
        "unbound_first_frames": unbound_first,
        "blockers": blockers,
        "warnings": warnings,
        "rules_note": "blocker：MOTION 找不到对应 SHOT、MOTION 与 SHOT 时长不一致；其余引用/区间/首帧覆盖率问题为 warning，不拦门禁。",
    }


def report(proj, ep: str, rebuild: bool = True) -> dict:
    """生成/刷新 4 份 manifest 并返回引用完整性检查报告。"""
    manifests = {}
    if rebuild:
        for sid in CONTRACT_STAGES:
            rel = write_manifest(proj, ep, sid)
            if rel:
                m = build_manifest(proj, ep, sid)
                manifests[sid] = {"path": rel, "items": m["counts"], "doc_sha256": m["doc_sha256"]}
    else:
        for sid in CONTRACT_STAGES:
            p = manifest_path(proj, sid)
            manifests[sid] = {
                "path": p.relative_to(proj.path).as_posix(),
                "exists": p.is_file(),
            }
    chk = check(proj, ep)
    return {**chk, "manifests": manifests, "manifest_dir": DIR_NAME}
