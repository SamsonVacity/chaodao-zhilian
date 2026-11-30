"""只读扫描：把项目目录翻译成「集 × 阶段」进度矩阵。

这一段原来在独立的看板进程（8791）里，2026-11-28 并入 sidecar：
看板 UI 搬进 cdzl-console（Vue），规则必须留在同一处，否则扫描口径
和门禁口径会各自演化，看板迟早开始骗人。

三条设计前提：
1. 阶段定义只用 stages.py，不另写副本。
2. 状态不靠猜。有记录就用门禁的客观结论，没有记录（Agent 直接写文件、
   不经过 sidecar）就老实标 draft，绝不因为「文件有内容」就宣称通过。
3. 门禁通过之后文件又被改过，结论即失效，标 stale。否则看板会骗人。
"""

from __future__ import annotations

import json
import pathlib
import re
import time
from dataclasses import dataclass
from typing import Dict, List, Optional

from .config import config
from .project import EPISODE_DIR, META_FILE, DramaToolError, Project, _stage_of
from .stages import BY_ID, STAGES, deps_satisfied

VIDEO_DIR_NAME = "制作成果"
MEDIA_SUFFIX = {".mp4", ".mov", ".webm", ".wav", ".mp3", ".png", ".jpg", ".jpeg"}
# 指纹缓存：{项目名: ((文件数, 最大mtime, 总字节), 扫描结果)}
# 单进程单线程写入（http.server 的 ThreadingHTTPServer 是多线程，但 dict 赋值原子，
# 最坏情况是两个请求各扫一遍，不会读到半截数据）
_CACHE: Dict[str, tuple] = {}
# 分镜标题：`## SHOT-EP002-001 · 便利店门口`
SHOT_RE = re.compile(
    r"^##[ \t]+(SHOT-[A-Z0-9-]+)[ \t\u3000]*·[ \t\u3000]*(.+?)[ \t\u3000]*$", re.MULTILINE
)


# ---------- 工具 ----------

def _parse_local(s: Optional[str]) -> Optional[float]:
    """把 sidecar 写的本地时间字符串转 epoch，用于和 mtime 比较。"""
    if not s:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
        try:
            return time.mktime(time.strptime(s, fmt))
        except ValueError:
            continue
    return None


def _fmt_ts(epoch: float) -> str:
    return time.strftime("%m-%d %H:%M", time.localtime(epoch))


def _count_entries(text: str, prefix: Optional[str]) -> int:
    if not prefix:
        return 0
    return len(set(re.findall(rf"\b({re.escape(prefix)}[A-Za-z0-9_-]+)", text)))


def _read_text(path: pathlib.Path, limit: int = 400_000) -> str:
    try:
        with path.open("r", encoding="utf-8", errors="replace") as f:
            return f.read(limit)
    except OSError:
        return ""


def safe_rel(rel: str) -> str:
    """文件清单里的相对路径：只允许正向相对路径，挡掉 ../ 与绝对路径。"""
    if not rel:
        raise ValueError("缺少文件路径")
    p = pathlib.PurePosixPath(rel.replace("\\", "/"))
    if p.is_absolute() or ".." in p.parts:
        raise ValueError(f"非法路径：{rel}")
    return str(p)


# ---------- 单文档 ----------

@dataclass
class DocInfo:
    name: str
    exists: bool = False
    size: int = 0
    chars: int = 0
    entries: int = 0
    mtime: Optional[float] = None

    def as_dict(self) -> dict:
        return {
            "name": self.name,
            "exists": self.exists,
            "size": self.size,
            "chars": self.chars,
            "entries": self.entries,
            "mtime": self.mtime,
            "mtime_text": _fmt_ts(self.mtime) if self.mtime else None,
        }


def read_doc(ep_dir: pathlib.Path, stage) -> DocInfo:
    p = ep_dir / stage.doc
    info = DocInfo(name=stage.doc)
    if not p.is_file():
        return info
    info.exists = True
    st = p.stat()
    info.size = st.st_size
    info.mtime = st.st_mtime
    text = _read_text(p)
    info.chars = len(text.strip())
    info.entries = _count_entries(text, stage.entry_prefix)
    return info


# ---------- 状态判定 ----------

def cell_state(stage, doc: DocInfo, recorded: Optional[dict]) -> str:
    """五态：passed / stale / draft / empty / locked。

    优先级：内容真实状态 > 记录结论 > 依赖关系。
    依赖未满足只影响「空」的格子显示 locked 还是 empty，不掩盖已有内容。
    """
    if doc.chars == 0:
        return "empty"

    if recorded and recorded.get("status") == "passed":
        gate = recorded.get("gate") or {}
        if gate.get("ok"):
            at = _parse_local(gate.get("at")) or _parse_local(recorded.get("updated"))
            if at and doc.mtime and doc.mtime > at + 1:
                return "stale"
            return "passed"
        # status=passed 但 gate.ok 为假：记录自身矛盾，按未通过处理
        return "draft"

    return "draft"


def is_conflict(doc: DocInfo, recorded: Optional[dict]) -> bool:
    """记录说通过，文件却是空的。

    真实遇到过：sidecar 把 develop 记成 passed，但分集大纲.md 根本不存在。
    这种不一致必须显式暴露，不能拿历史记录当现状展示。
    """
    return bool(recorded and recorded.get("status") == "passed" and doc.chars == 0)


def next_action(cells: list) -> Optional[dict]:
    """本集下一步该做哪个阶段。

    跳过可选阶段（对标拆解没做不算卡住），跳过依赖还没满足的
    （上游没完成时指向上游也没用，用户该先补上游）。
    """
    passed = {c["stage"] for c in cells if c["state"] == "passed"}
    for c in cells:
        s = BY_ID[c["stage"]]
        if c["state"] == "passed" or s.optional:
            continue
        if not deps_satisfied(s, passed):
            continue
        return {"stage": s.id, "name": s.name, "doc": s.doc, "state": c["state"], "hint": s.hint}
    return None


def scan_episode(proj_dir: pathlib.Path, ep: str, records: dict) -> dict:
    ep_dir = proj_dir / EPISODE_DIR / ep
    cells = []
    for s in STAGES:
        doc = read_doc(ep_dir, s)
        rec = (records.get(ep) or {}).get(s.id)
        gate = (rec or {}).get("gate") or {}
        cells.append({
            "stage": s.id,
            "doc": s.doc,
            "state": cell_state(s, doc, rec),
            **doc.as_dict(),
            "conflict": is_conflict(doc, rec),
            "min_chars": s.min_chars,
            "min_entries": s.min_entries,
            "entry_prefix": s.entry_prefix,
            "recorded": {
                "status": rec.get("status"),
                "at": (rec.get("gate") or {}).get("at") or rec.get("updated"),
                "source": gate.get("source"),
            } if rec else None,
            "gate": {
                "ok": gate.get("ok"),
                "reasons": gate.get("reasons") or [],
                "blocked_by": gate.get("blocked_by") or [],
                "warnings": gate.get("warnings") or [],
            } if gate else None,
        })
    return {"episode": ep, "cells": cells, "next_action": next_action(cells)}


def list_shots(ep_dir: pathlib.Path, videos: List[dict]) -> List[dict]:
    """本集镜头清单（从分镜.md 抽），并标出哪些已经有成片。

    光看「分镜 6 条」不知道进度，配上成片比对才能回答「6 个镜头出到第几个了」。
    """
    p = ep_dir / "分镜.md"
    if not p.is_file():
        return []
    have = {v.get("shot") for v in videos if v.get("shot")}
    out = []
    for m in SHOT_RE.finditer(_read_text(p)):
        sid, name = m.group(1), m.group(2).strip()
        out.append({"id": sid, "name": name, "has_video": sid in have})
    return out


def _shot_of(filename_stem: str) -> Optional[str]:
    """从成片文件名反推镜头号：MOTION-EP001-001_00001_ → SHOT-EP001-001。

    成片文件名是 ComfyUI 那边生成的，格式不完全统一（末尾可能带帧号或后缀），
    所以用宽松匹配：取出形如 EPxxx-nnn 的那段，前面加 SHOT-。
    认不出来就返回 None（这一条不参与「已出片」计数）。
    """
    m = re.search(r"(EP[0-9A-Za-z]+[-_][0-9]+)", filename_stem)
    return f"SHOT-{m.group(1).replace('_', '-')}" if m else None


def _thumb_of(filename: str, vdir: pathlib.Path) -> Optional[str]:
    """本地成片的封面：制作成果/thumb/<同名>.jpg。

    同步回来的成片通常也带着同名缩略图。有了它，播放器才有封面，
    否则即使视频能播，第一帧之前是一片黑。
    """
    stem = pathlib.Path(filename).stem
    for cand in (vdir / "thumb" / (stem + ".jpg"), vdir / "thumb" / filename):
        if cand.is_file():
            rel = cand.relative_to(vdir.parent.parent.parent)  # 去掉项目根
            return str(rel).replace("\\", "/")
    return None


def scan_project(proj_dir: pathlib.Path) -> dict:
    """扫描一个项目。带指纹缓存。

    为什么必须缓存：前端每 3 秒轮询一次，而一次 scan_project 要把该项目
    所有文档全文读一遍数字数与条目（60 集 × 8 份 ≈ 480 次读文件）。
    不缓存的话，「实时看板」会把磁盘 IO 变成常态开销。

    指纹只 stat 不读内容（文件数 + 最大 mtime + 总字节），代价低两个数量级；
    命中就直接返回上次的结果。手改文件、跑门禁、产出成片都会变 mtime，
    所以不会出现「变了却没刷新」。
    """
    fp = _fingerprint(proj_dir)
    hit = _CACHE.get(proj_dir.name)
    if hit and hit[0] == fp and fp is not None:
        return hit[1]
    result = _scan_project_uncached(proj_dir)
    if fp is not None:
        _CACHE[proj_dir.name] = (fp, result)
    return result


def _fingerprint(proj_dir: pathlib.Path):
    """(文件数, 最大 mtime, 总字节)。出错返回 None（那就别缓存，老实扫）。"""
    count = 0
    max_mtime = 0.0
    total = 0
    try:
        for p in proj_dir.rglob("*"):
            if not p.is_file():
                continue
            count += 1
            st = p.stat()
            total += st.st_size
            if st.st_mtime > max_mtime:
                max_mtime = st.st_mtime
    except OSError:
        return None
    return (count, round(max_mtime, 3), total)


def _scan_project_uncached(proj_dir: pathlib.Path) -> dict:
    meta_path = proj_dir / META_FILE
    meta: dict = {}
    if meta_path.is_file():
        try:
            meta = json.loads(_read_text(meta_path))
        except json.JSONDecodeError:
            meta = {}

    records: dict = meta.get("episodes") or {}

    sd: dict = {}
    sd_path = proj_dir / "short-drama.json"
    if sd_path.is_file():
        try:
            sd = json.loads(_read_text(sd_path))
        except json.JSONDecodeError:
            sd = {}

    # 集列表 = 目录里实际存在的 EP 目录 ∪ 元数据里记录过的集
    eps = set()
    ep_root = proj_dir / EPISODE_DIR
    if ep_root.is_dir():
        for d in ep_root.iterdir():
            if d.is_dir() and not d.name.startswith("."):
                eps.add(d.name)
    eps.update(records.keys())
    eps = sorted(eps)

    rows = [scan_episode(proj_dir, ep, records) for ep in eps]
    for row in rows:
        passed = {c["stage"] for c in row["cells"] if c["state"] == "passed"}
        for c in row["cells"]:
            ok = deps_satisfied(BY_ID[c["stage"]], passed)
            c["deps_ok"] = ok
            # 空文件且上游未满足 -> locked，视觉上与「该你动手了」区分开
            if c["state"] == "empty" and not ok:
                c["state"] = "locked"

    tally: Dict[str, int] = {}
    for row in rows:
        for c in row["cells"]:
            tally[c["state"]] = tally.get(c["state"], 0) + 1

    # 视频产物：正文可能在 .188 上（ComfyUI 在那边），.88 只留清单；
    # 但成片也可能已经同步回本地（制作成果/ 目录里有实体文件）。
    videos = []
    for row in rows:
        vdir = proj_dir / EPISODE_DIR / row["episode"] / VIDEO_DIR_NAME
        if not vdir.is_dir():
            continue
        manifest = vdir / "manifest.json"
        # 同名文件只出现一次：本地有实体文件就以本地为准（能直接放，
        # 不依赖 .188 在线），清单里的缩略图等附加信息照旧继承。
        local_names = set()
        local_items = []
        for f in sorted(vdir.iterdir()):
            if f.is_file() and f.suffix.lower() in MEDIA_SUFFIX:
                local_names.add(f.name)
                local_items.append(f)
        if manifest.is_file():
            try:
                mf = json.loads(_read_text(manifest))
            except json.JSONDecodeError:
                mf = {}
            for it in (mf.get("items") or []):
                name = it.get("file") or it.get("name") or ""
                if not name:
                    continue
                if name in local_names:
                    # 本地已有这份成片，下面单独登记为 local，这里跳过避免重复
                    continue
                videos.append({
                    "episode": row["episode"],
                    "name": name,
                    "file": it.get("file") or "",
                    "shot": it.get("shot"),
                    "kind": it.get("type") or "video",
                    "duration": it.get("duration"),
                    "host": it.get("host") or "188",
                    "location": "remote",
                    "size": it.get("size"),
                    "thumb": it.get("thumb"),
                })
        # 本地若也有一份（例如同步回来），照样列出来
        for f in local_items:
            videos.append({
                "episode": row["episode"],
                "name": f.name,
                "file": f"{EPISODE_DIR}/{row['episode']}/{VIDEO_DIR_NAME}/{f.name}",
                "shot": _shot_of(f.stem),
                "kind": f.suffix.lower().lstrip("."),
                "location": "local",
                "size": f.stat().st_size,
                "thumb": _thumb_of(f.name, vdir),
            })

    for r in rows:
        ev = [v for v in videos if v["episode"] == r["episode"]]
        r["shots"] = list_shots(proj_dir / EPISODE_DIR / r["episode"], ev)

    total_cells = len(rows) * len(STAGES)
    passed_cells = tally.get("passed", 0)
    return {
        "id": proj_dir.name,
        "title": meta.get("title") or sd.get("title") or proj_dir.name,
        "path": str(proj_dir),
        "created": meta.get("created"),
        "updated": meta.get("updated"),
        "brief": meta.get("brief") or {},
        "has_meta": bool(meta),
        "project_id": sd.get("project_id"),
        "format": sd.get("format") or {},
        "episodes": eps,
        "rows": rows,
        "videos": videos,
        "summary": {
            "episode_count": len(rows),
            "stage_count": len(STAGES),
            "cells": total_cells,
            "passed": passed_cells,
            "stale": tally.get("stale", 0),
            "draft": tally.get("draft", 0),
            "empty": tally.get("empty", 0),
            "locked": tally.get("locked", 0),
            "progress": round(passed_cells / total_cells, 4) if total_cells else 0.0,
            "complete_episodes": sum(
                1 for r in rows if all(c["state"] == "passed" for c in r["cells"])
            ),
            "video_count": len(videos),
            "video_bytes": sum((v.get("size") or 0) for v in videos),
        },
    }


def stage_defs() -> List[dict]:
    return [
        {
            "id": s.id,
            "name": s.name,
            "doc": s.doc,
            "deps": s.deps,
            "optional": s.optional,
            "min_chars": s.min_chars,
            "min_entries": s.min_entries,
            "entry_prefix": s.entry_prefix,
        }
        for s in STAGES
    ]


def scan_all(root: Optional[pathlib.Path] = None) -> List[dict]:
    root = root or config.data_root
    if not root.is_dir():
        return []
    out = []
    for d in sorted(root.iterdir()):
        if not d.is_dir() or d.name.startswith("."):
            continue
        # 有剧集目录或有元数据的才算项目，避免把杂项目录当成项目
        if not (d / EPISODE_DIR).is_dir() and not (d / META_FILE).is_file() \
                and not (d / "short-drama.json").is_file():
            continue
        try:
            out.append(scan_project(d))
        except Exception as e:  # noqa: BLE001
            # 单个项目扫挂了不能拖垮整个看板，把原因挂到该项目上让用户看见
            out.append({
                "id": d.name,
                "title": d.name,
                "path": str(d),
                "error": f"{type(e).__name__}: {e}",
                "rows": [],
                "episodes": [],
                "videos": [],
                "summary": {"episode_count": 0, "stage_count": len(STAGES), "cells": 0,
                            "passed": 0, "progress": 0.0, "complete_episodes": 0,
                            "stale": 0, "draft": 0, "empty": 0, "locked": 0,
                            "video_count": 0, "video_bytes": 0},
            })
    out.sort(key=lambda p: (p.get("updated") or p.get("created") or ""), reverse=True)
    return out


def file_tree(proj_dir: pathlib.Path, max_files: int = 800) -> List[dict]:
    """项目内文件清单（相对路径），供「文件」视图。"""
    out = []
    for p in sorted(proj_dir.rglob("*")):
        if len(out) >= max_files:
            break
        if not p.is_file():
            continue
        rel = p.relative_to(proj_dir).as_posix()
        if rel.startswith(".") or "__pycache__" in rel:
            continue
        st = p.stat()
        out.append({
            "rel": rel,
            "name": p.name,
            "size": st.st_size,
            "mtime": st.st_mtime,
            "mtime_text": _fmt_ts(st.st_mtime),
            "ext": p.suffix.lower().lstrip("."),
        })
    return out


def attribute(errors: List[dict], warnings: List[dict]) -> dict:
    """按阶段归因。未归因的放到 unattributed，绝不丢弃。"""
    stages: dict = {}
    loose = {"errors": [], "warnings": []}
    for kind, items in (("errors", errors), ("warnings", warnings)):
        for item in items:
            sid = _stage_of(item.get("doc"))
            if sid is None:
                loose[kind].append(item.get("message"))
            else:
                bucket = stages.setdefault(sid, {"errors": [], "warnings": []})
                bucket[kind].append(item.get("message"))
    for bucket in stages.values():
        bucket["ok"] = not bucket["errors"]
    return {"stages": stages, "unattributed": loose}


def recheck(proj_dir: pathlib.Path, ep: str) -> dict:
    """调官方 creator_markdown_check.py 复核一集。纯读，不写文档、不改记录。

    不复用 Project.gate()：那个会落盘改 .cdzl-drama.json，而看板的复核
    只是「现在这一刻官方怎么看」，不能顺手改状态。
    """
    ep_dir = proj_dir / EPISODE_DIR / ep
    if not ep_dir.is_dir():
        raise FileNotFoundError(f"集目录不存在：{ep}")

    proj = Project(proj_dir, {})
    try:
        official = proj.official_gate(ep)
    except DramaToolError:
        raise
    except Exception as e:  # noqa: BLE001
        raise DramaToolError(f"无法执行官方校验脚本：{e}") from e

    attr = attribute(official.get("errors") or [], official.get("warnings") or [])
    return {
        "project": proj_dir.name,
        "episode": ep,
        "ok": bool(official.get("ok")),
        "exit_code": official.get("code"),
        "errors": official.get("errors") or [],
        "warnings": official.get("warnings") or [],
        "stages": attr["stages"],
        "unattributed": attr["unattributed"],
        "source": "official",
        "raw": (official.get("raw") or "").strip()[:4000],
    }
