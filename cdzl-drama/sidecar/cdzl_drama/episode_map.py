"""分集地图（集 ↔ 原著章节区间 + 钩子/爽点）与门禁。

为什么要有这一层
----------------
「故事开发」产出的是给人看的分集大纲（`剧集/EPxxx/分集大纲.md`），
它和原著章节的对应关系只藏在自然语言里：系统不知道第 3 集用了哪几章，
就无法校验区间是否越界、改集数时也不知道哪些集受影响，更不会按计划集数
自动把 EP002…EP00N 的骨架建出来。

所以故事开发在需要时（首集 / 地图缺失或与计划集数不一致时）会在
`分集大纲.md` 末尾附一段机器可读的 JSONL 区块：

    <<<EPISODE_MAP_JSONL>>>
    {"episode_id":"EP001", ...官方 12 个核心键..., "chapter_range":"第1-5章"}
    <<<END_EPISODE_MAP_JSONL>>>

sidecar 把它拆出来存到 `项目开发/source-analysis/episode-map.jsonl`，
门禁时既跑自己的确定性检查（集号唯一递增、12 键齐全、区间在索引内且不重叠），
也调官方 `short-drama-develop/scripts/episode_intake.py check-map`（带
`--novel-index`）——规则以官方为准，自己的检查只把官方只报警告的
「章节不在索引里 / 缺少区间」升级成阻断，并补上「与计划集数一致」。

为什么不直接写 `项目开发/episode-map.jsonl`：那是官方技能给多集完整剧本
导入流程用的富格式状态账（已有项目里可能是 36 集嵌套对象格式），贸然覆盖会
把用户既有内容换掉。带原著章节映射的这份放 source-analysis/ 下，和全书汇总
产物在一起。
"""

from __future__ import annotations

import datetime
import json
import pathlib
import re
import subprocess
import sys
from typing import Dict, List, Optional, Tuple

from .scan import SOURCE_DIR, SOURCE_INDEX
from .source_import import _atomic_write

MAP_REL = f"{SOURCE_DIR}/episode-map.jsonl"
BEGIN = "<<<EPISODE_MAP_JSONL>>>"
END = "<<<END_EPISODE_MAP_JSONL>>>"

CORE_KEYS = (
    "episode_id", "title", "goal", "hook", "conflict", "turn",
    "climax", "ending_hook", "handoff_state",
    "setup_payoff", "locations", "characters",
)
TEXT_KEYS = (
    "episode_id", "title", "goal", "hook", "conflict", "turn",
    "climax", "ending_hook", "handoff_state",
)
LIST_KEYS = ("setup_payoff", "locations", "characters")
SPAN_KEYS = ("chapter_range", "source_chapters", "source_chapter_span", "source_span")
PLACEHOLDERS = frozenset({"__FILL__"})
EP_RE = re.compile(r"^EP(\d{3,})$")
_MAX_EPISODES = 200


def map_path(proj_path: pathlib.Path) -> pathlib.Path:
    return proj_path / MAP_REL


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


# ---------- 从模型产出里拆出地图区块 ----------

def split_output(text: str) -> Tuple[str, Optional[str]]:
    """把 `分集大纲.md` 正文与 `<<<EPISODE_MAP_JSONL>>>` 区块拆开。

    返回 (正文, 区块内容或 None)。区块缺失 / 为空时原样返回正文。
    兼容模型把标记写进代码围栏、或在标记前后加说明文字的情况。
    """
    raw = str(text or "")
    start = raw.find(BEGIN)
    if start < 0:
        return raw, None
    end = raw.find(END, start + len(BEGIN))
    if end < 0:
        block = raw[start + len(BEGIN):]
        main = raw[:start]
    else:
        block = raw[start + len(BEGIN):end]
        main = raw[:start] + raw[end + len(END):]
    block = block.strip()
    # 去掉区块外层的 ``` 围栏（模型爱加）
    block = re.sub(r"^```[a-zA-Z]*\s*\n?", "", block)
    block = re.sub(r"\n?```\s*$", "", block).strip()
    return main.strip(), (block or None)


_FILE_LINE = re.compile(r"\[\s*[\"']?episode_id[\"']?\s*:")


def _iter_records(block: str) -> Tuple[List[dict], List[str]]:
    """解析 JSONL。也容忍模型写成 JSON 数组或带前缀行——能救就救，但不猜。"""
    text = (block or "").strip()
    records: List[dict] = []
    problems: List[str] = []
    if not text:
        return records, ["分集地图区块是空的"]
    # 整份 JSON 数组：兼容 [ {...}, {...} ] 形式
    if text.startswith("["):
        try:
            arr = json.loads(text)
        except ValueError:
            arr = None
        if isinstance(arr, list):
            for i, item in enumerate(arr, 1):
                if isinstance(item, dict):
                    records.append(item)
                else:
                    problems.append(f"第 {i} 条不是 JSON 对象")
            return records, problems
    for i, line in enumerate(text.splitlines(), 1):
        s = line.strip().rstrip(",")
        if not s or s in ("[", "]"):
            continue
        if s.startswith("```"):
            continue
        try:
            obj = json.loads(s)
        except ValueError as e:
            problems.append(f"第 {i} 行不是合法 JSON：{e}")
            continue
        if not isinstance(obj, dict):
            problems.append(f"第 {i} 行不是 JSON 对象")
            continue
        records.append(obj)
    if not records and not problems:
        problems.append("分集地图里没有任何记录")
    return records, problems


def _chapter_numbers(value) -> List[int]:
    if isinstance(value, bool):
        return []
    if isinstance(value, int):
        return [value]
    if isinstance(value, list):
        out: List[int] = []
        for x in value:
            out.extend(_chapter_numbers(x))
        return out
    if isinstance(value, str):
        return [int(n) for n in re.findall(r"\d+", value)]
    return []


def _span_of(record: dict) -> Optional[Tuple[int, int]]:
    for key in SPAN_KEYS:
        if key not in record:
            continue
        nums = _chapter_numbers(record.get(key))
        if nums:
            return min(nums), max(nums)
    return None


# ---------- 确定性检查 ----------

def load_novel_seqs(proj_path: pathlib.Path) -> Optional[List[int]]:
    """原著章节索引里的 sequence 列表。没有索引（原创 / 未导入原著）返回 None。"""
    p = proj_path / SOURCE_INDEX
    if not p.is_file():
        return None
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    rows = data.get("chapters") if isinstance(data, dict) else None
    if not isinstance(rows, list) or not rows:
        return None
    seqs: List[int] = []
    for r in rows:
        if not isinstance(r, dict):
            continue
        try:
            seqs.append(int(r.get("sequence")))
        except (TypeError, ValueError):
            continue
    return sorted(set(seqs)) or None


def check_text(
    text: str,
    novel_seqs: Optional[List[int]] = None,
    planned_count: Optional[int] = None,
) -> dict:
    """校验一份分集地图 JSONL 文本。

    返回 {valid, episode_count, episode_ids, episodes:[{episode_id, start, end}],
    problems, warnings}。problems 为空才 valid。
    """
    records, problems = _iter_records(text)
    warnings: List[str] = []
    episode_ids: List[str] = []
    episodes: List[dict] = []
    seen: set = set()
    prev_num = 0
    prev_id = ""
    prev_span: Optional[Tuple[int, int]] = None
    known = set(novel_seqs) if novel_seqs else None

    for pos, rec in enumerate(records, 1):
        raw_id = rec.get("episode_id")
        label = str(raw_id) if isinstance(raw_id, str) and raw_id else f"第 {pos} 条"
        m = EP_RE.match(raw_id) if isinstance(raw_id, str) else None
        if not m:
            problems.append(f"{label}: episode_id 必须形如 EP001")
        else:
            num = int(m.group(1))
            if num <= 0:
                problems.append(f"{label}: episode_id 序号必须大于 0")
            if raw_id in seen:
                problems.append(f"{raw_id}: episode_id 重复")
            else:
                seen.add(raw_id)
                episode_ids.append(raw_id)
            if num < prev_num:
                problems.append(f"{raw_id}: 集号顺序倒退了（前面是 {prev_id}）")
            elif prev_num and num == prev_num:
                problems.append(f"{raw_id}: 与 {prev_id} 集号重复")
            prev_num, prev_id = num, raw_id

        missing = [k for k in CORE_KEYS if k not in rec]
        if missing:
            problems.append(f"{label}: 缺少必填键：{'、'.join(missing)}")
        for k in TEXT_KEYS:
            if k not in rec:
                continue
            v = rec.get(k)
            if not isinstance(v, str):
                problems.append(f"{label}: {k} 必须是字符串")
            elif v.strip() in PLACEHOLDERS:
                problems.append(f"{label}: {k} 还是未填的占位符")
            elif k != "episode_id" and not v.strip():
                warnings.append(f"{label}: {k} 是空的")
        for k in LIST_KEYS:
            if k not in rec:
                continue
            v = rec.get(k)
            if not isinstance(v, list):
                problems.append(f"{label}: {k} 必须是数组")
            else:
                if any(isinstance(x, str) and x.strip() in PLACEHOLDERS for x in v):
                    problems.append(f"{label}: {k} 里还有未填的占位符")
                elif not v:
                    warnings.append(f"{label}: {k} 是空的")

        span = _span_of(rec)
        if span is None:
            if known is not None:
                problems.append(
                    f"{label}: 缺少原著章节区间（chapter_range，例如「第1-5章」）"
                )
        else:
            start, end = span
            if known is not None:
                bad = [n for n in range(start, end + 1) if n not in known]
                if bad:
                    shown = "、".join(str(n) for n in bad[:6])
                    problems.append(f"{label}: 章节不在原著索引内（ch-{shown}）")
            if prev_span is not None:
                if start <= prev_span[1]:
                    problems.append(
                        f"{label}: 章节区间 ch-{start}–{end} 与上一集"
                        f"（ch-{prev_span[0]}–{prev_span[1]}）重叠"
                    )
                elif start > prev_span[1] + 1:
                    warnings.append(
                        f"{label}: 与上一集之间跳过了 ch-{prev_span[1] + 1}–{start - 1}"
                    )
            elif start > 1:
                warnings.append(f"{label}: 第一集从 ch-{start} 开始，未覆盖更早的章节")
            prev_span = (start, end)
            episodes.append({"episode_id": label, "start": start, "end": end})

    if not records and not problems:
        problems.append("分集地图里没有任何记录")

    if known is not None and prev_span is not None and prev_span[1] < max(known):
        # 只拆/只规划了前一部分章节是常见情况：仅提示，不拦
        warnings.append(
            f"地图覆盖到 ch-{prev_span[1]}，原著索引共 {len(known)} 章（后续章节尚未纳入分集）"
        )

    if planned_count is not None and planned_count > 0 and records:
        if len(records) != planned_count:
            problems.append(
                f"分集地图有 {len(records)} 集，与计划集数 {planned_count} 不一致"
                "（改过集数后需要重跑「故事开发」更新分集地图）"
            )

    problems = list(dict.fromkeys(problems))
    warnings = list(dict.fromkeys(warnings))
    return {
        "valid": not problems,
        "episode_count": len(records),
        "episode_ids": episode_ids,
        "episodes": episodes,
        "problems": problems,
        "warnings": warnings,
    }


def _planned_count(proj) -> int:
    try:
        return int((proj.meta.get("brief") or {}).get("episode_count") or 0)
    except (TypeError, ValueError):
        return 0


def _official_check(proj, text: str) -> Optional[dict]:
    """调官方 check-map（带 --novel-index）。脚本不在或执行失败返回 None。"""
    if not text.strip():
        return None
    script = None
    try:
        script = proj._skill_script("short-drama-develop", "episode_intake.py")
    except Exception:  # noqa: BLE001
        script = None
    if script is None:
        return None
    work = proj.path / SOURCE_DIR / "_work"
    tmp = work / "episode-map.check.jsonl"
    try:
        work.mkdir(parents=True, exist_ok=True)
        tmp.write_text(text.rstrip() + "\n", encoding="utf-8")
        args = [sys.executable, str(script), "check-map", str(tmp)]
        idx = proj.path / SOURCE_INDEX
        if idx.is_file():
            args += ["--novel-index", str(idx)]
        proc = subprocess.run(
            args, capture_output=True, timeout=60, cwd=str(proj.path),
        )
        raw = (proc.stdout or b"").decode("utf-8", "replace").strip()
        err = (proc.stderr or b"").decode("utf-8", "replace").strip()
        if not raw:
            return None
        data = json.loads(raw.splitlines()[-1])
        if isinstance(data, dict):
            return {
                "valid": bool(data.get("valid")),
                "problems": [str(x) for x in (data.get("problems") or [])][:20],
                "warnings": [str(x) for x in (data.get("warnings") or [])][:20],
                "episode_count": int(data.get("episode_count") or 0),
                "stderr": err[:300],
            }
    except Exception:  # noqa: BLE001
        return None
    finally:
        try:
            if tmp.is_file():
                tmp.unlink()
        except OSError:
            pass
    return None


def gate_issues(proj) -> list:
    """算「故事开发」门禁里分集地图相关的结构化问题单（lint.Issue 列表）。"""
    from . import lint

    out: list = []
    path = map_path(proj.path)
    if not path.is_file() or not path.read_text(encoding="utf-8", errors="replace").strip():
        out.append(lint.Issue(
            id="GN-030", level="blocker", source="sidecar", doc="分集大纲.md",
            stage="develop",
            message="缺少分集地图：项目开发/source-analysis/episode-map.jsonl 还没生成",
            fix="重跑「故事开发」；它会在分集大纲末尾附 <<<EPISODE_MAP_JSONL>>> 区块并写入地图",
        ))
        return out
    text = path.read_text(encoding="utf-8", errors="replace")
    own = check_text(text, load_novel_seqs(proj.path), _planned_count(proj))
    official = _official_check(proj, text)
    problems: List[str] = list(own["problems"])
    warnings: List[str] = list(own["warnings"])
    if official is not None:
        for p in official["problems"]:
            if p not in problems:
                problems.append(p)
        for w in official["warnings"]:
            if w not in warnings and w not in problems:
                warnings.append(w)
    for i, msg in enumerate(problems[:12], 1):
        out.append(lint.Issue(
            id=f"GN-03{i % 10}", level="blocker", source="sidecar", doc="分集大纲.md",
            stage="develop", message=f"分集地图：{msg}",
            fix="重跑「故事开发」更新 项目开发/source-analysis/episode-map.jsonl；"
                "或直接在分集大纲末尾的 <<<EPISODE_MAP_JSONL>>> 区块里改对应行后重新保存",
        ))
    for msg in warnings[:8]:
        out.append(lint.Issue(
            id="GN-039", level="warning", source="sidecar", doc="分集大纲.md",
            stage="develop", message=f"分集地图：{msg}",
            fix="如与创作意图不符，可重跑「故事开发」重新切分",
        ))
    return out


# ---------- 写盘 / 状态 ----------

def write_map(proj, text: str) -> dict:
    """把拆出来的地图文本落到 `项目开发/source-analysis/episode-map.jsonl`。

    覆盖前把旧地图备份到 `_work/episode-map.prev-<时间>.jsonl`；不做语义校验，
    门禁会如实判（不合格就卡在开发阶段，而不是在这里悄悄丢掉模型输出）。
    """
    body = (text or "").strip()
    path = map_path(proj.path)
    path.parent.mkdir(parents=True, exist_ok=True)
    backup = ""
    if path.is_file():
        old = path.read_text(encoding="utf-8", errors="replace")
        if old.strip() and old.strip() != body:
            work = path.parent / "_work"
            try:
                work.mkdir(parents=True, exist_ok=True)
                stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
                b = work / f"episode-map.prev-{stamp}.jsonl"
                b.write_text(old, encoding="utf-8")
                backup = str(b.relative_to(proj.path))
            except OSError:
                backup = ""
    _atomic_write(path, body.rstrip() + "\n")
    return {"path": MAP_REL, "chars": len(body), "backup": backup}


def status(proj, official: bool = False) -> dict:
    """给界面 / 接口看的分集地图摘要。official=True 时额外跑官方 check-map。"""
    path = map_path(proj.path)
    planned = _planned_count(proj)
    if not path.is_file():
        return {
            "present": False, "valid": False, "episode_count": 0,
            "episode_ids": [], "planned_count": planned, "matches_plan": False,
            "problems": [], "warnings": [], "covered": "",
            "updated_at": "", "path": MAP_REL,
        }
    text = path.read_text(encoding="utf-8", errors="replace")
    res = check_text(text, load_novel_seqs(proj.path), planned)
    problems = list(res["problems"])
    warnings = list(res["warnings"])
    if official:
        off = _official_check(proj, text)
        if off is not None:
            for p in off["problems"]:
                if p not in problems:
                    problems.append(p)
            for w in off["warnings"]:
                if w not in warnings and w not in problems:
                    warnings.append(w)
    episodes = res["episodes"]
    covered = (
        f"ch-{episodes[0]['start']}–ch-{episodes[-1]['end']}" if episodes else ""
    )
    try:
        mtime = datetime.datetime.fromtimestamp(path.stat().st_mtime).strftime(
            "%Y-%m-%d %H:%M"
        )
    except OSError:
        mtime = ""
    valid = not problems
    return {
        "present": True,
        "valid": valid,
        "episode_count": res["episode_count"],
        "episode_ids": res["episode_ids"],
        "planned_count": planned,
        "matches_plan": bool(valid and (not planned or res["episode_count"] == planned)),
        "problems": problems[:12],
        "warnings": warnings[:8],
        "covered": covered,
        "updated_at": mtime,
        "path": MAP_REL,
    }


def ensure_episodes(proj) -> List[str]:
    """分集地图通过后，按地图里的集号把缺失的分集骨架补齐（EP002…EP00N）。

    只补不删：计划集数改小时，多出来的集目录保留原样（内容不静默丢失）。
    任何一步失败都不影响门禁通过本身——只是少建了骨架，可手动「+」新建。
    """
    st = status(proj)
    if not st["present"] or not st["valid"] or not st["matches_plan"]:
        return []
    created: List[str] = []
    have = set(proj.episodes())
    for ep in st["episode_ids"][:_MAX_EPISODES]:
        if ep in have:
            continue
        try:
            proj.scaffold(ep)
            created.append(ep)
            have.add(ep)
        except Exception:  # noqa: BLE001
            break
    return created
