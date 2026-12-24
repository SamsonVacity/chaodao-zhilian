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
import math
import pathlib
import re
import time
from dataclasses import dataclass
from typing import Dict, List, Optional

from .config import config
from .project import EPISODE_DIR, META_FILE, DramaToolError, Project, _stage_of, is_skeleton_text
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


def _count_entries(text: str, prefix: Optional[str],
                   pattern: Optional[str] = None) -> int:
    # 占位注释里带着示例编号（`## SHOT-EP001-001 · <标题>`），不剥掉会被当成真的
    # 第一条——摸排实测：空的分镜.md / 视频提示词.md 扫出 entries=1，界面显示
    # "1 条"，用户以为已经写了一个镜头。先剥注释再数。
    body = re.sub(r"<!--.*?-->", "", text or "", flags=re.S)
    if pattern:
        return len(re.findall(pattern, body, re.MULTILINE))
    if not prefix:
        return 0
    return len(set(re.findall(rf"\b({re.escape(prefix)}[A-Za-z0-9_-]+)", body)))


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


def read_doc(ep_dir: pathlib.Path, stage, proj_dir: Optional[pathlib.Path] = None) -> DocInfo:
    p = ep_dir / stage.doc
    # 书级共享阶段（原著分析）：文档在 项目开发/source-analysis/analysis.md，
    # 所有集共用一份；共享文件还没生成时回退到旧版 剧集/EPxxx/原著分析.md。
    shared = getattr(stage, "book_rel", None)
    if shared:
        base = proj_dir if proj_dir is not None else ep_dir.parent.parent
        sp = base / shared
        if sp.is_file():
            p = sp
    info = DocInfo(name=stage.doc)
    if not p.is_file():
        return info
    info.exists = True
    st = p.stat()
    info.size = st.st_size
    info.mtime = st.st_mtime
    text = _read_text(p)
    # 骨架文档（scaffold 预建的 `<!-- 待补全 -->`）不算有内容，按空处理
    info.chars = 0 if is_skeleton_text(text) else len(text.strip())
    info.entries = _count_entries(text, stage.entry_prefix, stage.entry_pattern)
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
        doc = read_doc(ep_dir, s, proj_dir)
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
                # 结构化问题单与未核对的文档：看板要显示编号、定位和改法，
                # 只给拍平的字符串它就只能原样吐一行字，用户看不出该改哪。
                # 老项目的 meta 里没有这两个字段，缺省给空列表。
                "issues": gate.get("issues") or [],
                "missing": gate.get("missing") or [],
            } if gate else None,
        })
    return {"episode": ep, "cells": cells, "next_action": next_action(cells)}


def skill_gate_stats(records: dict) -> list:
    """按（阶段, 技能指纹）聚合门禁通过率——技能升级的 A/B 依据。

    ``_record`` 每跑一步就往 ``episodes[ep]["steps"]`` 追加一条，里面带
    ``skill_digest`` 与 ``gate_ok``。同一个阶段换一版 SKILL.md，digest 会变，
    通过率跟着变；没有这个聚合，「这次改技能有没有用」就只能靠感觉。

    只统计**有 digest 的步骤**：老记录没有这个字段，混进来会把新旧版本搅在一起。
    """
    agg = {}
    for ep_data in (records or {}).values():
        if not isinstance(ep_data, dict):
            continue
        for step in ep_data.get("steps") or []:
            if not isinstance(step, dict) or not step.get("stage"):
                continue
            digest = step.get("skill_digest")
            if not digest:
                continue
            key = (step["stage"], digest)
            slot = agg.setdefault(key, {
                "stage": step["stage"], "skill_digest": digest,
                "attempts": 0, "passed": 0, "last_at": "",
            })
            slot["attempts"] += 1
            if step.get("gate_ok"):
                slot["passed"] += 1
            at = str(step.get("at") or "")
            if at > slot["last_at"]:
                slot["last_at"] = at
    out = []
    for key in sorted(agg):
        slot = agg[key]
        slot["pass_rate"] = (
            round(slot["passed"] / slot["attempts"], 3) if slot["attempts"] else None
        )
        out.append(slot)
    return out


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

    # 整个项目只扫一遍（带逐章条目，供 /api/scan/{id}/source 用缓存直接返回）。
    # 章节目录只是看板的附加信息，索引再离谱也不能把整个项目的扫描拖挂。
    try:
        src_full = scan_source(proj_dir, with_chapters=True)
    except Exception as e:  # noqa: BLE001
        src_full = _empty_source("broken")
        src_full["problems"] = [f"章节目录扫描失败：{type(e).__name__}: {e}"]
    source = None
    if src_full["state"] != "none":
        # 建议拆解范围跟着项目扫描结果一起带出（scan_project 有指纹缓存，不会每次重读章节）
        src_full = {
            **src_full,
            "estimate": estimate_source_range(proj_dir, meta.get("brief"), src=src_full),
        }
        source = src_full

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
        # 原著拆解进度（没导入原著的项目为 None，前端据此不显示章节目录）
        "source": source,
        # 技能版本 × 门禁通过率（换 SKILL.md 前后对比用）
        "skill_stats": skill_gate_stats(records),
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


# ---------- 原著拆解：章节目录 ----------
#
# 回答一个问题：「这本小说拆到第几章了，后面还剩多少」。
#
# 章节边界的唯一事实来源是 short-drama-novel-analyze 的 novel_index.py 产出的
# _index.json（章数、标题、每章字数都记好了）。这里**不自己认章节标题**：
# 官方脚本认不出的书，这里再写一套正则只会多一套互相打架的边界。
# 没有索引就老实显示「未建索引」。
# （工坊里的「导入原著」走 source_import.py：它调用官方脚本建索引，边界与这里同源。）
#
# 一章算不算拆完，口径与官方 coverage() 完全一致：
#   项目开发/source-analysis/chapters/ch-N-extract.md 存在即算（N = chapters[].sequence）。
# 不读内容判质量——提取文件写得对不对，是 skill 自己的门禁的事。

SOURCE_DIR = "项目开发/source-analysis"
SOURCE_INDEX = "_index.json"
SOURCE_CHAPTERS_DIR = "chapters"
SOURCE_INPUT_DIR = "输入"
CH_EXTRACT_RE = re.compile(r"^ch-(\d+)-extract\.md$")


def _empty_source(state: str) -> dict:
    """四种状态：none（没导入原著）/ unindexed（有目录没索引）/ broken（索引读不出）/ ready。"""
    return {
        "state": state,
        "source_name": None,
        "source_chars": 0,
        "source_bytes": 0,
        "index_mtime_text": None,
        "chapter_unit": None,
        "chapter_count": 0,
        "done": 0,
        "remaining": 0,
        "current": None,
        "total_chars": 0,
        "done_chars": 0,
        "remaining_chars": 0,
        "progress": 0.0,
        "progress_chars": 0.0,
        "latest": None,
        "problems": [],
        "orphans": 0,
        "signature": state,
        "origin": None,
        "chapters": [],
    }


def _extracts(ch_dir: pathlib.Path) -> Dict[int, tuple]:
    """{章序号: (字节数, mtime)}。只认 ch-N-extract.md 一种命名。"""
    out: Dict[int, tuple] = {}
    if not ch_dir.is_dir():
        return out
    try:
        names = list(ch_dir.iterdir())
    except OSError:
        return out
    for p in names:
        m = CH_EXTRACT_RE.match(p.name)
        if not m:
            continue
        try:
            st = p.stat()
        except OSError:
            continue
        out[int(m.group(1))] = (st.st_size, st.st_mtime)
    return out


def scan_source(proj_dir: pathlib.Path, with_chapters: bool = True) -> dict:
    """一个项目的原著拆解进度。

    with_chapters=False 时 chapters 留空（只剩汇总数字）：看板每 3 秒轮询一次全量扫描，
    三千章的书逐章条目没必要跟着每次轮询走；章节清单按需从 /api/scan/{id}/source 取。
    """
    sa = proj_dir / SOURCE_DIR
    if not sa.is_dir():
        return _empty_source("none")

    out = _empty_source("unindexed")
    extracts = _extracts(sa / SOURCE_CHAPTERS_DIR)
    idx_path = sa / SOURCE_INDEX
    index: Optional[dict] = None
    if idx_path.is_file():
        try:
            index = json.loads(_read_text(idx_path, 20_000_000))
            if not isinstance(index, dict):
                raise ValueError("索引不是 JSON 对象")
            out["index_mtime_text"] = _fmt_ts(idx_path.stat().st_mtime)
        except (json.JSONDecodeError, ValueError, OSError) as e:
            out["state"] = "broken"
            out["problems"] = [f"_index.json 读不出来：{e}"]
    if out["state"] == "broken":
        out["orphans"] = len(extracts)
        return out
    if index is None:
        # 还没跑 novel_index.py。已有的提取文件（没有索引就对不上章号）只报个数
        out["orphans"] = len(extracts)
        return out

    rows = index.get("chapters")
    if not isinstance(rows, list) or not rows:
        out["state"] = "broken"
        out["problems"] = list(index.get("problems") or ["索引里没有任何章节"])
        out["orphans"] = len(extracts)
        return out

    out["state"] = "ready"
    src = index.get("source") or {}
    out["source_name"] = src.get("artifact")
    out["source_chars"] = int(src.get("char_count") or 0)
    out["chapter_unit"] = index.get("chapter_unit")
    # 原著从哪来（plotpilot / upload），由导入时写进索引；手工建的索引没有这一项
    origin = index.get("origin")
    out["origin"] = dict(origin) if isinstance(origin, dict) else None
    out["problems"] = [str(p) for p in (index.get("problems") or [])][:20]

    # 原著文件大小：只做展示（索引里记的是字符数，这里是磁盘字节）
    name = str(out["source_name"] or "")
    pure = pathlib.PurePosixPath(name.replace("\\", "/"))
    if name and not pure.is_absolute() and ".." not in pure.parts:
        for cand in (proj_dir / SOURCE_INPUT_DIR / name, sa / name):
            try:
                if cand.is_file():
                    out["source_bytes"] = cand.stat().st_size
                    break
            except OSError:
                continue

    chapters = []
    seen = set()
    for r in rows:
        if not isinstance(r, dict):
            continue
        try:
            seq = int(r.get("sequence"))
        except (TypeError, ValueError):
            continue
        if seq in seen:
            continue
        seen.add(seq)
        raw_chars = r.get("char_count")
        chars = raw_chars if isinstance(raw_chars, int) and not isinstance(raw_chars, bool) else 0
        ex = extracts.get(seq)
        done = bool(ex and ex[0] > 0)
        chapters.append({
            "seq": seq,
            "number": r.get("source_number"),
            "title": str(r.get("title") or ""),
            "chars": chars,
            "done": done,
            "size": ex[0] if ex else 0,
            "mtime": ex[1] if done else None,
            "mtime_text": _fmt_ts(ex[1]) if done else None,
        })
    chapters.sort(key=lambda c: c["seq"])

    done_list = [c for c in chapters if c["done"]]
    undone = [c for c in chapters if not c["done"]]
    total_chars = sum(c["chars"] for c in chapters)
    done_chars = sum(c["chars"] for c in done_list)
    out["chapter_count"] = len(chapters)
    out["done"] = len(done_list)
    out["remaining"] = len(undone)
    out["total_chars"] = total_chars
    out["done_chars"] = done_chars
    out["remaining_chars"] = max(0, total_chars - done_chars)
    out["progress"] = round(len(done_list) / len(chapters), 4)
    out["progress_chars"] = round(done_chars / total_chars, 4) if total_chars else out["progress"]

    # 「当前章」= 已拆部分之后的第一本没拆的。并行拆的时候中间可能留空洞，
    # 空洞单独算（前端用 done 标记能看见），当前位置仍以推进沿为准。
    if undone:
        frontier = max((c["seq"] for c in done_list), default=None)
        ahead = [c["seq"] for c in undone if frontier is None or c["seq"] > frontier]
        out["current"] = min(ahead) if ahead else min(c["seq"] for c in undone)
    if done_list:
        last = max(done_list, key=lambda c: c["mtime"] or 0)
        out["latest"] = {
            "seq": last["seq"], "title": last["title"],
            "mtime": last["mtime"], "mtime_text": last["mtime_text"],
        }

    out["orphans"] = len(set(extracts) - seen)
    # 前端靠它判断章节清单要不要重拉（轮询只带汇总，不带逐章条目）。
    # 用精确到秒的 mtime 而不是展示用的「分:时」文本：同一分钟内重拆同一章
    # （已拆数不变）也得能被发现。
    out["signature"] = "{}/{}@{}".format(
        out["done"], out["chapter_count"], (out["latest"] or {}).get("mtime")
    )
    out["chapters"] = chapters if with_chapters else []
    return out


def estimate_source_range(proj_dir: pathlib.Path, brief: Optional[dict],
                          src: Optional[dict] = None) -> Optional[dict]:
    """按「计划集数 × 单集时长」和已拆章节的密度，估算建议拆到第几章。

    只是给创作者的起步参考区间，不是门槛：原著分析读的是全部已拆章节（超预算时
    沿全书均匀取样），拆得越多、样本越全。密度校准取已拆章节里平均每章几个
    情节点（`P1 ...` 行）：一章情节点越多，一集能消化的章数越少；一章没拆过
    时用每章 3 个情节点的经验值，并标明 calibrated=False。
    """
    if not isinstance(brief, dict):
        return None
    try:
        eps = int(brief.get("episode_count") or 0)
        secs = float(brief.get("target_seconds") or 0)
    except (TypeError, ValueError):
        return None
    if eps <= 0 or secs <= 0:
        return None

    if src is None:
        try:
            src = scan_source(proj_dir, with_chapters=False)
        except Exception:  # noqa: BLE001
            src = None
    ready = bool(src and src.get("state") == "ready")
    total = int(src.get("chapter_count") or 0) if ready else 0
    done = int(src.get("done") or 0) if ready else 0

    # 已拆章节里均匀采样最多 12 章，数情节点行（P1/P2…）
    points: List[int] = []
    ch_dir = proj_dir / SOURCE_DIR / SOURCE_CHAPTERS_DIR
    if ch_dir.is_dir():
        files = []
        try:
            for p in ch_dir.iterdir():
                m = CH_EXTRACT_RE.match(p.name)
                if m:
                    files.append((int(m.group(1)), p))
        except OSError:
            files = []
        files.sort()
        if files:
            step = max(1, len(files) // 12)
            for _, p in files[::step][:12]:
                try:
                    text = p.read_text(encoding="utf-8", errors="replace")
                except OSError:
                    continue
                n = len(re.findall(r"^[ \t]*-?[ \t]*P\d+[ \t]", text, re.M))
                if n:
                    points.append(n)
    avg_points = round(sum(points) / len(points), 1) if points else None
    # 基准：60 秒一集约消化 1.5 章；时长越长一集吃得越多
    base = max(1.0, secs / 60.0) * 1.5
    # 密度校准：默认 3 个情节点/章；已拆样本越密 → 一集占的章数越少
    calib = max(0.5, min(2.0, 3.0 / (avg_points or 3.0)))
    per_ep = base * calib
    low = max(1, math.ceil(eps * per_ep * 0.7))
    high = max(low, math.ceil(eps * per_ep * 1.4))
    if total:
        high = min(high, total)
        low = min(low, high)
    return {
        "episodes": eps,
        "target_seconds": secs,
        "low": low,
        "high": high,
        "per_ep_low": round(low / eps, 1),
        "per_ep_high": round(high / eps, 1),
        "avg_points": avg_points,
        "calibrated": avg_points is not None,
        "done": done,
        "chapter_count": total,
        "reached": bool(total and done >= low),
    }


def read_source_chapter(proj_dir: pathlib.Path, seq: int) -> dict:
    """读一章的提取正文。路径由章号拼出来，不接受用户传路径。"""
    src = scan_source(proj_dir, with_chapters=True)
    ch = next((c for c in src["chapters"] if c["seq"] == seq), None)
    if src["state"] == "none":
        raise FileNotFoundError("这个项目没有导入原著")
    if ch is None:
        raise FileNotFoundError(f"索引里没有第 {seq} 章")
    p = proj_dir / SOURCE_DIR / SOURCE_CHAPTERS_DIR / f"ch-{seq}-extract.md"
    exists = p.is_file() and p.stat().st_size > 0
    return {
        "seq": seq,
        "number": ch["number"],
        "title": ch["title"],
        "source_chars": ch["chars"],
        "path": f"{SOURCE_DIR}/{SOURCE_CHAPTERS_DIR}/ch-{seq}-extract.md",
        "exists": exists,
        "size": ch["size"],
        "mtime_text": ch["mtime_text"],
        "text": _read_text(p, 2_000_000) if exists else "",
    }


# 原著文件按行切开后的缓存：{路径: (mtime, 字节数, 行列表)}
# 只留最近用到的几本。前端翻一章就取一次原文，不能每翻一章都把几 MB 的整本重读重切。
_ORIGINAL_LINES: Dict[str, tuple] = {}
_ORIGINAL_CACHE_MAX = 4


def _source_lines(path: pathlib.Path) -> List[str]:
    """整本原著按行切开。切法与官方索引器一致（按 \\n 切，行号从 1 起），
    这样索引里的 line_start / line_end 能直接对上。"""
    st = path.stat()
    hit = _ORIGINAL_LINES.get(str(path))
    if hit and hit[0] == st.st_mtime and hit[1] == st.st_size:
        return hit[2]
    # newline="" ：不做换行符转换，和官方索引器 raw.decode() 的切法保持一致
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        lines = f.read().split("\n")
    if len(_ORIGINAL_LINES) >= _ORIGINAL_CACHE_MAX:
        _ORIGINAL_LINES.pop(next(iter(_ORIGINAL_LINES)))
    _ORIGINAL_LINES[str(path)] = (st.st_mtime, st.st_size, lines)
    return lines


def read_original(proj_dir: pathlib.Path, seq: int) -> dict:
    """读一章的原著原文（按索引里的行号从原著文件里截）。

    与 read_source_chapter 的区别：那边读的是「拆解提取」，这边读的是「小说本身」。
    索引里没有行号（太旧或手工写的索引）时如实返回 exists=False，不猜边界。
    """
    sa = proj_dir / SOURCE_DIR
    idx_path = sa / SOURCE_INDEX
    if not idx_path.is_file():
        raise FileNotFoundError("这个项目还没有导入原著")
    index = json.loads(_read_text(idx_path, 20_000_000))
    rows = index.get("chapters") if isinstance(index, dict) else None
    row = next((r for r in (rows or []) if isinstance(r, dict) and int(r.get("sequence") or 0) == seq), None)
    if row is None:
        raise FileNotFoundError(f"索引里没有第 {seq} 章")

    name = str(((index.get("source") or {}).get("artifact")) or "")
    pure = pathlib.PurePosixPath(name.replace("\\", "/"))
    path = None
    if name and not pure.is_absolute() and ".." not in pure.parts:
        for cand in (proj_dir / SOURCE_INPUT_DIR / name, sa / name):
            if cand.is_file():
                path = cand
                break

    start, end = int(row.get("line_start") or 0), int(row.get("line_end") or 0)
    text = ""
    if path is not None and 1 <= start <= end:
        text = "\n".join(l.rstrip("\r") for l in _source_lines(path)[start - 1:end])
    # 标题行已经显示在页面标题区，正文里不再重复一遍
    lines = text.split("\n")
    body = "\n".join(lines[1:]).strip() if lines and lines[0].strip() == str(row.get("heading") or "").strip() else text.strip()
    return {
        "seq": seq,
        "number": row.get("source_number"),
        "title": str(row.get("title") or ""),
        "heading": str(row.get("heading") or ""),
        "line_start": start,
        "line_end": end,
        "source_name": name or None,
        "path": str(path.relative_to(proj_dir)).replace("\\", "/") if path is not None else None,
        "exists": bool(text.strip()),
        "text": text[:2_000_000],
        "body": body[:2_000_000],
    }


def _without_chapters(project: dict) -> dict:
    """全量轮询用的副本：原著汇总数字保留，逐章条目去掉。

    缓存里存的是带逐章条目的完整结果；看板每 3 秒拉一次全量，
    长篇几千章的清单没必要跟着每次轮询走，等用户展开时再单独取。
    浅拷贝即可，rows / videos 等引用原样共享，缓存对象本身不动。
    """
    src = project.get("source")
    if not src:
        return project
    return {**project, "source": {**src, "chapters": []}}


def scan_all(root: Optional[pathlib.Path] = None) -> List[dict]:
    """扫描全部项目。

    **返回的对象调用方不要改**：多数是缓存里的同一个引用；带原著目录的项目
    是去掉逐章条目的浅拷贝（rows / videos 仍与缓存共享）。
    """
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
            out.append(_without_chapters(scan_project(d)))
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
                "source": None,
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
