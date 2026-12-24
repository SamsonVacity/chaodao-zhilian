"""分集地图（集 ↔ 原著章节区间 + 钩子/爽点）与门禁。

为什么要有这一层
----------------
「故事开发」产出的是给人看的分集大纲（`剧集/EPxxx/分集大纲.md`），
它和原著章节的对应关系只藏在自然语言里：系统不知道第 3 集用了哪几章，
就无法校验区间是否越界、改集数时也不知道哪些集受影响，更不会按计划集数
自动把 EP002…EP00N 的骨架建出来。

所以故事开发在需要时（首集 / 地图缺失 / 滚动延展到补拆的新章节时）会在
`分集大纲.md` 末尾附一段机器可读的 JSONL 区块：

    <<<EPISODE_MAP_JSONL>>>
    {"episode_id":"EP001", ...官方 12 个核心键..., "chapter_range":"第1-5章"}
    <<<END_EPISODE_MAP_JSONL>>>

地图采用**滚动窗口规划**：只正式规划当前已拆解原文能支撑的连续前缀区间
（只拆了第 1 章就只定 EP001 区间），后续集不提前瞎编章节区间，等补拆原文后再延展。
模型输出的地图区块先暂存到 `_work/episode-map.candidate.jsonl`，**门禁通过后才提交**
覆盖正式的 `episode-map.jsonl`（未过门禁时保留旧地图，绝不让坏地图污染下游）。
门禁既跑自己的确定性检查（集号唯一递增、12 键齐全、区间非空且已拆、在索引内且不重叠、
不超过简报计划集数），也调官方 `check-map`（带 `--novel-index`）。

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

from .scan import SOURCE_CHAPTERS_DIR, SOURCE_DIR, SOURCE_INDEX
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


def index_path(proj_path: pathlib.Path) -> pathlib.Path:
    """原著章节索引 `_index.json` 的真实位置（在 source-analysis/ 下，不在项目根）。"""
    return proj_path / SOURCE_DIR / SOURCE_INDEX


class MapEditError(Exception):
    """分集地图编辑/解锁请求错误，code 作为 HTTP 状态码。"""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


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
    p = index_path(proj_path)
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
            elif prev_num and num > prev_num + 1:
                problems.append(f"{raw_id}: 集号跳号（上一集是 {prev_id}，滚动地图需连续递增）")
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
                    f"{label}: 缺少原著章节区间（chapter_range，例如「第1-5章」，有原著索引时不能为空）"
                )
        else:
            start, end = span
            if start < 1:
                problems.append(f"{label}: 章节区间必须从 ch-1 或更大的章号开始")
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

    # 注：滚动地图只覆盖部分章节 / 少于计划集数属于正常规划进度，不写 warnings（避免界面误报黄警）；
    # 真正需要提醒的「区间跳章 / 第一集不从 ch-1 起」仍在上面以 warning 给出。

    if planned_count is not None and planned_count > 0 and records:
        if len(records) > planned_count:
            problems.append(
                f"分集地图有 {len(records)} 集，超过简报计划集数 {planned_count}"
                "（滚动地图只规划前缀区间，总行数不能超过计划集数）"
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
        idx = index_path(proj.path)
        if idx.is_file():
            args += ["--novel-index", str(idx)]
        proc = subprocess.run(
            args, capture_output=True, timeout=60, cwd=str(proj.path),
        )
        raw = (proc.stdout or b"").decode("utf-8", "replace").strip()
        err = (proc.stderr or b"").decode("utf-8", "replace").strip()
        # 官方 check-map 在 valid=False 时把 JSON 打到 stderr 并退出码 1，stdout 为空；
        # 这里两边都找含 problems 的 JSON 行，不能把官方检出的错误吞掉。
        data = None
        for candidate in (raw, err):
            if not candidate:
                continue
            for line in reversed(candidate.splitlines()):
                s = line.strip()
                if not s.startswith("{"):
                    continue
                try:
                    obj = json.loads(s)
                except ValueError:
                    continue
                if isinstance(obj, dict) and "problems" in obj:
                    data = obj
                    break
            if data is not None:
                break
        if data is not None:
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
    """算「故事开发」门禁里分集地图相关的结构化问题单（lint.Issue 列表）。

    若本次 `write_doc` 暂存了候选地图，校验的是**候选地图**而不是磁盘上的旧地图；
    候选未过门禁就不会提交覆盖正式地图。
    """
    from . import lint

    out: list = []
    cand = candidate_path(proj.path)
    if cand.is_file() and cand.read_text(encoding="utf-8", errors="replace").strip():
        raw = cand.read_text(encoding="utf-8", errors="replace")
        body, own_problems, warnings = _validate_candidate(proj, raw)
        problems: List[str] = list(own_problems)
        official = _official_check(proj, body) if body else None
    else:
        path = map_path(proj.path)
        if not path.is_file() or not path.read_text(encoding="utf-8", errors="replace").strip():
            out.append(lint.Issue(
                id="GN-030", level="blocker", source="sidecar", doc="分集大纲.md",
                stage="develop",
                message="缺少分集地图：本次产出未附有效地图区块，且项目开发/source-analysis/episode-map.jsonl 尚未生成",
                fix="重跑「故事开发」；它会在分集大纲末尾附 <<<EPISODE_MAP_JSONL>>> 区块，门禁通过后写入地图",
            ))
            return out
        text = path.read_text(encoding="utf-8", errors="replace")
        own = check_text(text, load_novel_seqs(proj.path), _planned_count(proj))
        problems = list(own["problems"])
        warnings = list(own["warnings"])
        official = _official_check(proj, text)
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
            fix="重跑「故事开发」输出合规的分集地图区块（门禁通过后系统才会提交覆盖正式地图）",
        ))
    for msg in warnings[:8]:
        out.append(lint.Issue(
            id="GN-039", level="warning", source="sidecar", doc="分集大纲.md",
            stage="develop", message=f"分集地图：{msg}",
            fix="如与创作意图不符，可重跑「故事开发」重新切分",
        ))
    return out


# ---------- 锁定（已过门禁集不被重跑静默改区间） ----------

def is_ep_locked(proj, episode_id: str) -> bool:
    """本集「故事开发」或「分集剧本」已过门禁 → 区间锁定；显式解锁的除外。"""
    if not episode_id:
        return False
    unlocked = proj.meta.get("map_unlocked") or []
    if not isinstance(unlocked, list):
        unlocked = []
    if "*" in unlocked or episode_id in unlocked:
        return False
    recs = (proj.meta.get("episodes") or {}).get(episode_id) or {}
    for sid in ("develop", "write"):
        r = recs.get(sid) or {}
        if isinstance(r, dict) and r.get("status") == "passed":
            return True
    return False


def _read_records(proj_path: pathlib.Path) -> Tuple[List[dict], List[dict]]:
    """读地图文件，返回 (合法 JSON 对象行列表, 全部原始 dict 行列表)。"""
    path = map_path(proj_path)
    if not path.is_file():
        return [], []
    text = path.read_text(encoding="utf-8", errors="replace")
    records, _ = _iter_records(text)
    return records, records


def locked_spans(proj) -> Dict[str, Tuple[int, int]]:
    """当前已锁定且旧区间非空的 {episode_id: (start, end)}。

    旧区间为空（例如老版本留下的空 `chapter_range` 地图）不参与锁定，
    否则会把「空区间」本身锁死，永远修不好。
    """
    records, _ = _read_records(proj.path)
    out: Dict[str, Tuple[int, int]] = {}
    for r in records:
        ep_id = str(r.get("episode_id") or "")
        if is_ep_locked(proj, ep_id):
            sp = _span_of(r)
            if sp is not None and sp[0] >= 1:
                out[ep_id] = sp
    return out


def episode_span(proj, episode_id: str) -> Optional[Tuple[int, int]]:
    """分集地图里某一集的原著章节区间 (start, end)。没有则 None。"""
    records, _ = _read_records(proj.path)
    for r in records:
        if r.get("episode_id") == episode_id:
            return _span_of(r)
    return None


def episode_range_progress(proj, episode_id: str) -> Optional[dict]:
    """轻量返回某集在地图中的区间与缺拆章号；地图不存在或无本集行返回 None。"""
    p = map_path(proj.path)
    if not p.is_file():
        return None
    records, _ = _iter_records(p.read_text(encoding="utf-8", errors="replace"))
    target = next((r for r in records if r.get("episode_id") == episode_id), None)
    if target is None:
        return None
    sp = _span_of(target)
    if sp is None:
        return {"start": None, "end": None, "missing": [], "total": 0}
        return {"start": None, "end": None, "missing": [], "total": 0}
    done_set = _done_seqs(proj)
    missing = [n for n in range(sp[0], sp[1] + 1) if n not in done_set][:500]
    return {
        "start": sp[0], "end": sp[1],
        "missing": missing, "total": sp[1] - sp[0] + 1,
    }


def episode_spans_map(proj_path: pathlib.Path) -> Dict[str, Tuple[int, int]]:
    records, _ = _read_records(proj_path)
    out: Dict[str, Tuple[int, int]] = {}
    for r in records:
        ep_id = r.get("episode_id")
        sp = _span_of(r)
        if isinstance(ep_id, str) and sp is not None:
            out[ep_id] = sp
    return out


def span_hash_for(proj, episode_id: str) -> str:
    """该集区间 (start, end) 的稳定哈希，供 impact.py 比对区间是否变化。"""
    from . import impact as _impact

    if load_novel_seqs(proj.path) is None:
        return ""
    sp = episode_span(proj, episode_id)
    return _impact.sha_text(f"{sp[0]}-{sp[1]}" if sp else "none")


# ---------- 写盘 / 编辑 ----------

def _save_body(proj, body: str) -> dict:
    """备份旧地图并原子写入文本（不做锁定合并，调用方自己决定）。"""
    body = (body or "").strip()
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


def _set_record_span(rec: dict, lo: int, hi: int) -> None:
    label = f"第{lo}-{hi}章" if lo != hi else f"第{lo}章"
    rec["chapter_range"] = label
    for k in SPAN_KEYS:
        if k != "chapter_range":
            rec.pop(k, None)


def candidate_path(proj_path: pathlib.Path) -> pathlib.Path:
    return proj_path / SOURCE_DIR / "_work" / "episode-map.candidate.jsonl"


def stage_candidate_map(proj, map_text: Optional[str]) -> None:
    """暂存本次模型产出的地图区块（门禁通过前绝不覆盖正式地图）。"""
    cand = candidate_path(proj.path)
    raw = (map_text or "").strip()
    if raw:
        cand.parent.mkdir(parents=True, exist_ok=True)
        _atomic_write(cand, raw + "\n")
    elif cand.is_file():
        try:
            cand.unlink()
        except OSError:
            pass


def clear_candidate_map(proj) -> None:
    cand = candidate_path(proj.path)
    try:
        if cand.is_file():
            cand.unlink()
    except OSError:
        pass


def _merge_locked_records(proj, new_records: List[dict]) -> Tuple[List[dict], List[str]]:
    """纯内存合并：保留已锁定集的区间（模型改动无效、漏写锁定集时补回）。"""
    import copy

    merged = [copy.deepcopy(r) for r in new_records]
    locked = locked_spans(proj)
    preserved: List[str] = []
    if not locked or not merged:
        return merged, preserved
    old_records, _ = _read_records(proj.path)
    old_by_id = {str(r.get("episode_id") or ""): r for r in old_records}
    changed = False
    present_ids = set()
    for r in merged:
        ep_id = str(r.get("episode_id") or "")
        present_ids.add(ep_id)
        sp = locked.get(ep_id)
        if sp is not None and _span_of(r) != sp:
            _set_record_span(r, sp[0], sp[1])
            preserved.append(ep_id)
            changed = True
    for ep_id, sp in locked.items():
        if ep_id not in present_ids and ep_id in old_by_id:
            rec = dict(old_by_id[ep_id])
            _set_record_span(rec, sp[0], sp[1])
            merged.append(rec)
            present_ids.add(ep_id)
            preserved.append(ep_id)
            changed = True
    if changed:
        merged.sort(key=lambda r: str(r.get("episode_id") or ""))
    return merged, list(dict.fromkeys(preserved))


def _unextracted_span_problems(proj, records: List[dict]) -> List[str]:
    """滚动窗口模型地图：非锁定的保留行区间只能包含已拆解的章节。"""
    if load_novel_seqs(proj.path) is None:
        return []
    done = _done_seqs(proj)
    locked = locked_spans(proj)
    out: List[str] = []
    for r in records:
        ep_id = str(r.get("episode_id") or "")
        sp = _span_of(r)
        if sp is None:
            continue
        if ep_id in locked and locked[ep_id] == sp:
            continue  # 原样保留的锁定区间交给既有单集门禁处理
        missing = [n for n in range(sp[0], sp[1] + 1) if n not in done]
        if missing:
            shown = "、".join(f"ch-{n}" for n in missing[:10])
            out.append(
                f"{ep_id}: chapter_range 第 {sp[0]}–{sp[1]} 章里还有 {len(missing)} 章尚未拆解"
                f"（{shown}{'…' if len(missing) > 10 else ''}）；滚动规划只能用已拆章节划定区间，"
                "请补拆这些章节或先缩小本批区间"
            )
    return out


def _validate_candidate(proj, raw_text: str) -> Tuple[str, List[str], List[str]]:
    """校验并合并锁定区间，返回 (可落盘 JSONL 文本或空串, problems, warnings)。绝不写盘。"""
    records, iter_problems = _iter_records(raw_text)
    if iter_problems or not records:
        return "", list(iter_problems) or ["分集地图里没有任何记录"], []
    merged, _ = _merge_locked_records(proj, records)
    body = "\n".join(json.dumps(r, ensure_ascii=False) for r in merged)
    own = check_text(body, load_novel_seqs(proj.path), _planned_count(proj))
    problems = list(dict.fromkeys(list(own["problems"]) + _unextracted_span_problems(proj, merged)))
    return body, problems, own["warnings"]


def commit_candidate_map(proj) -> dict:
    """门禁通过后调用：把暂存的候选地图原子写入正式文件并清除暂存。"""
    cand = candidate_path(proj.path)
    if not cand.is_file():
        return {"committed": False, "preserved": []}
    raw = cand.read_text(encoding="utf-8", errors="replace")
    if not raw.strip():
        clear_candidate_map(proj)
        return {"committed": False, "preserved": []}
    body, problems, _ = _validate_candidate(proj, raw)
    if problems or not body:
        raise MapEditError(400, "候选分集地图未通过校验，已拒绝落盘：" + "；".join(problems[:5]))
    new_records, _ = _iter_records(body)
    _, preserved = _merge_locked_records(proj, new_records)
    info = _save_body(proj, body)
    clear_candidate_map(proj)
    info["committed"] = True
    info["preserved"] = preserved
    return info


def write_map(proj, text: str) -> dict:
    """直接校验并提交地图文本（手动/外部调用兼容入口；流水线走暂存+门禁后提交）。"""
    body, problems, _ = _validate_candidate(proj, (text or "").strip())
    if problems or not body:
        raise MapEditError(400, "分集地图未通过校验，未写入正式文件：" + "；".join(problems[:5]))
    new_records, _ = _iter_records(body)
    _, preserved = _merge_locked_records(proj, new_records)
    info = _save_body(proj, body)
    info["preserved"] = preserved
    return info


def update_episode_range(proj, episode_id: str, chapter_range: str, unlock: bool = False) -> dict:
    """手动修改某一集的 `chapter_range`（写盘后标下游 stale 并自动重新锁定）。"""
    episode_id = str(episode_id or "").strip()
    if not EP_RE.match(episode_id):
        raise MapEditError(400, "episode_id 必须形如 EP001")
    raw_cr = str(chapter_range or "").strip()
    if not raw_cr:
        raise MapEditError(400, "chapter_range 不能为空，例如「第1-5章」")
    nums = _chapter_numbers(raw_cr)
    if not nums:
        raise MapEditError(400, f"chapter_range「{raw_cr}」里没有章号数字")
    lo, hi = min(nums), max(nums)
    if lo < 1 or hi - lo > 10000:
        raise MapEditError(400, f"章节区间「{raw_cr}」超出合理范围")
    known = load_novel_seqs(proj.path)
    if known is not None:
        bad = [n for n in range(lo, hi + 1) if n not in known]
        if bad:
            shown = "、".join(str(n) for n in bad[:8])
            raise MapEditError(400, f"区间里的章节不在原著索引内：ch-{shown}")

    records, _ = _read_records(proj.path)
    if not records:
        raise MapEditError(404, "分集地图还没生成，请先跑「故事开发」生成地图后再改区间")
    target = next((r for r in records if r.get("episode_id") == episode_id), None)
    if target is None:
        raise MapEditError(404, f"分集地图里没有 {episode_id} 这一行")

    old_span = _span_of(target)
    # 只有原本已有非空区间且已过门禁时才要求显式解锁；补填空区间直接允许。
    if old_span is not None and is_ep_locked(proj, episode_id) and not unlock:
        raise MapEditError(
            409,
            f"{episode_id} 已过门禁，区间 ch-{old_span[0]}–ch-{old_span[1]} 已锁定；"
            "确认修改请带 unlock=true（修改后相关大纲/剧本会标为需重跑）",
        )

    for r in records:
        if r is target:
            continue
        sp = _span_of(r)
        if sp and lo <= sp[1] and hi >= sp[0]:
            raise MapEditError(
                400,
                f"新区间 ch-{lo}–ch-{hi} 与 {r.get('episode_id')} 的区间 "
                f"ch-{sp[0]}–ch-{sp[1]} 重叠；如要挪动相邻集边界，请先改相邻集",
            )

    _set_record_span(target, lo, hi)
    body = "\n".join(json.dumps(r, ensure_ascii=False) for r in records)
    info = _save_body(proj, body)

    # 改区间后：该集已通过的阶段标 stale（重跑时按新区间重写），并立即恢复锁定。
    reason = (
        f"分集地图中本集的原著章节区间已调整（"
        f"{f'ch-{old_span[0]}–ch-{old_span[1]}' if old_span else '未设置'}"
        f" → ch-{lo}–ch-{hi}），当前稿仍是按旧区间生成的"
    )
    eps_meta = (proj.meta.get("episodes") or {}).setdefault(episode_id, {})
    for sid, rec in eps_meta.items():
        if sid == "analyze" or not isinstance(rec, dict):
            continue
        if rec.get("status") == "passed":
            rec["map_span_stale"] = True
            rec["map_stale_reason"] = reason
    unlocked = [
        x for x in (proj.meta.get("map_unlocked") or [])
        if isinstance(x, str) and x != episode_id
    ]
    proj.meta["map_unlocked"] = unlocked
    proj.save()
    return {"ok": True, "episode_id": episode_id, "start": lo, "end": hi, "status": status(proj), **info}


def unlock_ranges(proj, episode_id: Optional[str] = None, all_flag: bool = False) -> dict:
    """解锁已过门禁集的区间锁定（允许下次重跑「故事开发」重新切分这些集）。"""
    unlocked = list(proj.meta.get("map_unlocked") or [])
    if not isinstance(unlocked, list):
        unlocked = []
    if all_flag:
        targets = list(locked_spans(proj).keys())
        for ep in (proj.meta.get("episodes") or {}):
            if is_ep_locked(proj, ep) and ep not in targets:
                targets.append(ep)
        for ep in targets:
            if ep not in unlocked:
                unlocked.append(ep)
    elif episode_id:
        ep = str(episode_id).strip()
        if not EP_RE.match(ep):
            raise MapEditError(400, "episode_id 必须形如 EP001")
        if ep not in unlocked:
            unlocked.append(ep)
    else:
        raise MapEditError(400, "需要 episode_id 或 all=true")
    proj.meta["map_unlocked"] = unlocked
    proj.save()
    return {"ok": True, "status": status(proj)}


# ---------- 状态 ----------

def _done_seqs(proj) -> set:
    ch_dir = proj.path / SOURCE_DIR / SOURCE_CHAPTERS_DIR
    done: set = set()
    try:
        if ch_dir.is_dir():
            for p in ch_dir.iterdir():
                m = re.fullmatch(r"ch-(\d+)-extract\.md", p.name)
                if m and p.is_file() and p.stat().st_size > 0:
                    done.add(int(m.group(1)))
    except OSError:
        pass
    return done


def _candidate_items(proj, limit: int = 120) -> List[dict]:
    p = proj.path / SOURCE_DIR / "episode-candidates.jsonl"
    if not p.is_file():
        return []
    out: List[dict] = []
    try:
        lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    for line in lines:
        s = line.strip()
        if not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except ValueError:
            continue
        if not isinstance(obj, dict):
            continue
        sp = _span_of(obj)
        out.append({
            "candidate_id": str(obj.get("candidate_id") or ""),
            "chapter_range": str(obj.get("chapter_range") or ""),
            "start": sp[0] if sp else None,
            "end": sp[1] if sp else None,
            "screen_judgement": str(obj.get("screen_judgement") or "")[:80],
            "promise_paid": str(obj.get("promise_paid") or "")[:120],
            "exit_pressure": str(obj.get("exit_pressure") or "")[:120],
            "payoffs": [str(x) for x in (obj.get("payoffs") or [])][:4]
            if isinstance(obj.get("payoffs"), list) else [],
        })
        if len(out) >= limit:
            break
    return out


def status(proj, official: bool = False) -> dict:
    """给界面 / 接口看的分集地图摘要（含每集区间、拆解进度、锁定与候选明细）。"""
    path = map_path(proj.path)
    planned = _planned_count(proj)
    done_set = _done_seqs(proj)
    has_index = load_novel_seqs(proj.path) is not None
    base_extra = {
        "items": [], "candidates_list": _candidate_items(proj),
        "locked_ids": [], "chapter_episode": {}, "extract_impact": None,
        "has_novel_index": has_index,
    }
    if not path.is_file():
        return {
            "present": False, "valid": False, "episode_count": 0,
            "episode_ids": [], "planned_count": planned, "matches_plan": False,
            "full_plan_covered": False,
            "problems": [], "warnings": [], "covered": "",
            "updated_at": "", "path": MAP_REL,
            **base_extra,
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

    records, _ = _iter_records(text)
    eps_meta = proj.meta.get("episodes") or {}
    items: List[dict] = []
    chapter_episode: Dict[str, str] = {}
    locked_ids: List[str] = []
    for r in records:
        ep_id = str(r.get("episode_id") or "")
        sp = _span_of(r)
        rec_meta = eps_meta.get(ep_id) or {}
        dev_passed = isinstance(rec_meta.get("develop"), dict) and rec_meta["develop"].get("status") == "passed"
        wr_passed = isinstance(rec_meta.get("write"), dict) and rec_meta["write"].get("status") == "passed"
        gate_locked = is_ep_locked(proj, ep_id)
        if gate_locked:
            locked_ids.append(ep_id)
        raw_cr = r.get("chapter_range")
        cr_text = str(raw_cr).strip() if isinstance(raw_cr, (str, int)) and not isinstance(raw_cr, bool) else ""
        item = {
            "episode_id": ep_id,
            "title": str(r.get("title") or "")[:60],
            "chapter_range": cr_text,
            "start": sp[0] if sp else None,
            "end": sp[1] if sp else None,
            "total": (sp[1] - sp[0] + 1) if sp else 0,
            "done": 0,
            "missing": [],
            "locked": bool(gate_locked and sp is not None),
            "gate_locked": gate_locked,
            "develop_passed": dev_passed,
            "write_passed": wr_passed,
        }
        if sp:
            lo, hi = sp
            # 单次只把区间里真正落在原著索引内的章算作需要拆的章
            missing = [n for n in range(lo, hi + 1) if n not in done_set and n >= 1][:500]
            dn = sum(1 for n in range(lo, hi + 1) if n in done_set)
            item["missing"] = missing
            item["done"] = dn
            for n in range(lo, min(hi, lo + 2000) + 1):
                chapter_episode[str(n)] = ep_id
        items.append(item)

    # 最近一轮拆解覆盖了哪些集的区间：重拆后提醒复核这些集
    extract_impact = None
    try:
        from . import source_extract as _se
        ex_state = _se.load_state(proj.path)
        touched = {int(n) for n in (ex_state.get("done") or []) if isinstance(n, int)}
        if ex_state.get("current") and isinstance(ex_state["current"].get("seq"), int):
            touched.add(int(ex_state["current"]["seq"]))
        if touched:
            affected = [
                it["episode_id"] for it in items
                if it["start"] is not None and it["end"] is not None
                and any(it["start"] <= n <= it["end"] for n in touched)
            ]
            extract_impact = {
                "status": ex_state.get("status") or "",
                "overwrite": bool(ex_state.get("overwrite")),
                "done_count": len(ex_state.get("done") or []),
                "started_at": ex_state.get("started_at"),
                "finished_at": ex_state.get("finished_at"),
                "affected_episodes": affected,
            }
    except Exception:  # noqa: BLE001
        extract_impact = None

    valid = not problems
    return {
        "present": True,
        "valid": valid,
        "episode_count": res["episode_count"],
        "episode_ids": res["episode_ids"],
        "planned_count": planned,
        # 滚动窗口：地图校验有效且行数不超过简报计划集数即为「与计划相容」（不再要求一次凑满全季）
        "matches_plan": bool(valid and (not planned or res["episode_count"] <= planned)),
        "full_plan_covered": bool(valid and (not planned or res["episode_count"] >= planned)),
        "problems": problems[:12],
        "warnings": warnings[:8],
        "covered": covered,
        "updated_at": mtime,
        "path": MAP_REL,
        "items": items,
        "candidates_list": base_extra["candidates_list"],
        "locked_ids": locked_ids,
        "chapter_episode": chapter_episode,
        "extract_impact": extract_impact,
        "has_novel_index": has_index,
    }


def ensure_episodes(proj) -> List[str]:
    """分集地图校验通过后，按地图里已规划的集号把缺失的分集骨架补齐（EP002…EP00N）。

    滚动地图只规划了前 K 集时就只补到第 K 集，后续随地图延展再补建。
    只补不删：计划集数改小时，多出来的集目录保留原样（内容不静默丢失）。
    任何一步失败都不影响门禁通过本身——只是少建了骨架，可手动「+」新建。
    """
    st = status(proj)
    if not st["present"] or not st["valid"]:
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
