"""项目级跨集汇总（供「开工台」与「文本图片交付台」共用）与全季图片 zip 打包。

纯读本地状态、门禁 meta、图片绑定与契约检查 —— 不调模型、不写正文文档。
"""

from __future__ import annotations

import datetime
import json
import pathlib
import zipfile
from typing import List

from . import contract, images, impact, music_prompts
from .stages import STAGES

REQ_IDS = [s.id for s in STAGES if not s.optional]
ALL_STAGE_IDS = [s.id for s in STAGES]


def report(proj) -> dict:
    eps = proj.episodes()
    items = []
    tot_unbound_all = 0
    tot_first_total = tot_first_bound = 0
    c_blk_total = c_wrn_total = 0
    # 配乐是项目级全剧资产（项目开发/配乐方案.md），所有集共用一份，不再按集统计缺类
    try:
        book_ms = music_prompts.status(proj)
    except Exception:  # noqa: BLE001
        book_ms = {"exists": False, "count": 0, "entries": [], "legacy_count": 0}
    book_music_ready = bool(book_ms.get("exists") and book_ms.get("count"))
    book_music_count = int(book_ms.get("count") or 0) if book_music_ready else 0

    for ep in eps:
        passed = set(proj.passed(ep))
        states = proj.states(ep)
        stage_states = {s.id: (states.get(s.id) or ("passed" if s.id in passed else "pending")) for s in STAGES}
        req_passed = sum(1 for sid in REQ_IDS if sid in passed)
        try:
            ev = impact.evaluate(proj, ep)
            stale_ids = list(ev.get("stale") or [])
        except Exception:  # noqa: BLE001
            stale_ids = []

        next_stage = None
        for s in STAGES:
            if s.optional:
                continue
            if s.id not in passed:
                can = bool(proj.can_run(s, ep))
                next_stage = {
                    "id": s.id, "name": s.name, "can_run": can,
                    "block_reason": proj.block_reason(s, ep) or "",
                }
                break

        try:
            d = images.delivery(proj, ep)
        except Exception:  # noqa: BLE001
            d = {"img": {"total": 0, "bound": 0, "unbound": 0}, "shot_first": {"total": 0, "bound": 0, "unbound": 0, "unbound_keys": []},
                 "shot_tail": {"total": 0, "bound": 0, "unbound": 0}, "unbound_keys": [], "saved_count": 0}
        # 全剧未建方案时，该集若还有旧版内嵌 MUSIC 则展示其数量；不再产生按集「缺类」项
        legacy_n = sum(1 for e in (book_ms.get("entries") or []) if e.get("source_ep") == ep)
        ep_music_count = book_music_count if book_music_ready else legacy_n
        try:
            cc = contract.check(proj, ep)
        except Exception:  # noqa: BLE001
            cc = {"blockers": [], "warnings": [], "first_frame_coverage": 1.0, "unbound_first_frames": []}

        unbound_all = len(d.get("unbound_keys") or [])
        sf = d.get("shot_first") or {}
        # 若分镜条目还没生成 SHOT#first 键，回退用契约检查里的分镜镜头数统计首帧覆盖
        sf_total, sf_bound, sf_unb = sf.get("total", 0), sf.get("bound", 0), sf.get("unbound", 0)
        if sf_total == 0 and cc.get("counts", {}).get("shots"):
            sf_total = cc["counts"]["shots"]
            sf_bound = cc["counts"].get("bound_first_frames", 0)
            sf_unb = sf_total - sf_bound

        tot_unbound_all += unbound_all
        tot_first_total += sf_total
        tot_first_bound += sf_bound
        c_blk = len(cc.get("blockers") or [])
        c_wrn = len(cc.get("warnings") or [])
        c_blk_total += c_blk
        c_wrn_total += c_wrn

        exp_file = proj.path / "导出" / ep / "prompt-pack.json"
        exp_at = ""
        if exp_file.is_file():
            try:
                exp_at = datetime.datetime.fromtimestamp(exp_file.stat().st_mtime).strftime("%Y-%m-%d %H:%M")
            except OSError:
                exp_at = ""

        items.append({
            "ep": ep,
            "passed_count": len(passed),
            "required_passed": req_passed,
            "required_total": len(REQ_IDS),
            "all_required_passed": req_passed == len(REQ_IDS),
            "stage_states": stage_states,
            "stale_ids": stale_ids,
            "stale_names": [BY_ID_NAME.get(i, i) for i in stale_ids],
            "next_stage": next_stage,
            "image_saved_count": d.get("saved_count", 0),
            "unbound_keys": list(d.get("unbound_keys") or [])[:50],
            "unbound_count": unbound_all,
            "shot_first_total": sf_total, "shot_first_bound": sf_bound, "shot_first_unbound": sf_unb,
            "unbound_first_keys": list(sf.get("unbound_keys") or [])[:50] if sf.get("unbound_keys") else list(cc.get("unbound_first_frames") or [])[:50],
            "first_frame_coverage": round(sf_bound / sf_total, 4) if sf_total else 1.0,
            "music_count": ep_music_count,
            "music_missing_kinds": [],
            "music_scope": "project" if book_music_ready else "legacy",
            "contract_blockers": c_blk, "contract_warnings": c_wrn,
            "contract_blocker_items": (cc.get("blockers") or [])[:5],
            "exported": exp_file.is_file(),
            "exported_at": exp_at,
        })

    n = len(eps)
    return {
        "generated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "project": {"id": proj.meta.get("id"), "title": proj.meta.get("title"),
                    "brief": proj.meta.get("brief") or {}},
        "stage_defs": [{"id": s.id, "name": s.name, "optional": bool(s.optional)} for s in STAGES],
        "required_stage_ids": REQ_IDS,
        "totals": {
            "episodes": n,
            "all_required_passed_episodes": sum(1 for x in items if x["all_required_passed"]),
            "exported_episodes": sum(1 for x in items if x["exported"]),
            "saved_images": sum(x["image_saved_count"] for x in items),
            "unbound_items": tot_unbound_all,
            "first_frame_total": tot_first_total,
            "first_frame_bound": tot_first_bound,
            "first_frame_coverage": round(tot_first_bound / tot_first_total, 4) if tot_first_total else 1.0,
            "music_incomplete_episodes": 0,
            "project_music_count": book_music_count,
            "project_music_ready": book_music_ready,
            "contract_blockers": c_blk_total,
            "contract_warnings": c_wrn_total,
        },
        "episodes": items,
    }


BY_ID_NAME = {s.id: s.name for s in STAGES}


def pack_all_images_zip(proj) -> dict:
    """全季已确认图片打包（zip 内按 `EPxxx/文件名` 归档，并附 `images-manifest.json`）。"""
    files = []
    seen = set()
    for ep in proj.episodes():
        saved = images.list_saved(proj, ep)
        rels = []
        for r in saved.get("images") or []:
            rel = str(r.get("rel") or "")
            if rel:
                rels.append((rel, ep))
        for b in saved.get("bindings") or []:
            rel = str(b.get("rel") or "")
            if rel and rel not in [x[0] for x in rels]:
                rels.append((rel, ep))
        for rel, owner_ep in rels:
            p = (proj.path / rel).resolve()
            try:
                p.relative_to(proj.path.resolve())
            except ValueError:
                continue
            if p in seen or not p.is_file() or p.suffix.lower() not in images.IMG_EXTS:
                continue
            seen.add(p)
            files.append((owner_ep, p))

    if not files:
        raise images.ImageError("项目还没有已确认保存的图片：先在配图面板确认保存图片再打包", 400)

    out_dir = proj.path / "导出"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "images-all-confirmed.zip"
    manifest = []
    with zipfile.ZipFile(str(out_path), "w", compression=zipfile.ZIP_DEFLATED) as zf:
        used = {}
        for owner_ep, p in files:
            arc = f"{owner_ep}/{p.name}"
            n = 1
            base_arc = arc
            while arc in used:
                n += 1
                arc = f"{owner_ep}/{p.stem}-{n}{p.suffix}"
            used[arc] = 1
            zf.write(str(p), arcname=arc)
            manifest.append({"arcname": arc, "source_rel": p.relative_to(proj.path.resolve()).as_posix(),
                             "ep": owner_ep, "size_bytes": p.stat().st_size})
        zf.writestr("images-manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))

    return {
        "ok": True, "count": len(files),
        "rel": out_path.relative_to(proj.path).as_posix(),
        "size_bytes": out_path.stat().st_size,
    }
