"""原著导入：把小说变成项目里的「原著文件 + 章节索引」，供工坊的「原著」页查看与后续拆解。

两条入口，落盘结果完全一样（都在 `项目开发/source-analysis/` 下）：

  1. PlotPilot 导入 —— PlotPilot 写完的小说在本机 8005 端口，直接拉章节正文，
     写成 `输入/<书名>.md`（每章一个 `## 第N章 标题` 标题行）。
     章节追加后点「同步最新章节」即可：已有章节的行号不变，已拆的章节文件照旧对得上。
  2. 外部小说上传 —— 浏览器分片 POST 过来的纯文本（后端请求体有 100KB 上限，
     整本几百万字的书只能拆开传），收齐后写成 `输入/<文件名>`。

章节边界不在这一段自己发明：
  - PlotPilot 导入的边界是精确已知的（一章对一章），索引直接按落盘行号生成，
    不再让正则到正文里重认 —— 正文里只要有一行以「第三章」开头，正则就会劈错章。
  - 外部小说上传**优先调用官方 novel_index.py 建索引**
    （short-drama-novel-analyze 技能自带，看板与拆解流程都以它的 _index.json 为准），
    官方脚本缺席时才退回内置的同规则实现，并在索引的 origin.indexer 里如实标出来。
  - 两边都认不出的书（既没有「第N章」也没有任何标题行）退化为整本一章，不丢内容。

安全与防误操作：
  - 文件名一律清洗（去路径分隔符与非法字符），落点由代码拼出，不接受外部传路径。
  - 项目里已有原著时，换一本必须显式 confirm=true；同步同一本 PlotPilot 小说的新章节不算换书。
  - 上传分片只放内存，一小时没传完自动丢弃。
"""

from __future__ import annotations

import importlib.util
import json
import os
import pathlib
import re
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from typing import Dict, List, Optional, Tuple

from . import skills
from .config import config
from .scan import SOURCE_DIR, SOURCE_INDEX, SOURCE_INPUT_DIR

MAX_UPLOAD_CHARS = 30_000_000     # 单本上限，约等于一部 3000 万字的超长篇，足够宽松
MAX_CHUNK_CHARS = 60_000          # 单个分片上限（后端请求体 100KB；前端每片传 2 万字）
_UPLOAD_TTL = 3600.0              # 分片在内存里最多留 1 小时
_NOVEL_TTL = 30.0                 # PlotPilot 小说清单缓存 30 秒

_UPLOADS: Dict[str, dict] = {}
_NOVELS: dict = {"at": 0.0, "items": None}
_LOCK = threading.RLock()


class SourceImportError(Exception):
    """导入失败。code 直接作为 HTTP 状态码回给前端。"""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


# ---------- 工具 ----------

def _visible_width(text: str) -> int:
    return sum(1 for character in text if not unicodedata.combining(character))


def _atomic_write(path: pathlib.Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    try:
        with tmp.open("x", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink()


def _safe_name(raw: str, default: str, ext: str) -> str:
    """落盘用的文件名：去掉路径与非法字符，统一小写扩展名，最长 80 个字符。"""
    name = re.sub(r'[\\/:*?"<>|\r\n\t]+', "_", str(raw or "")).strip(" .")
    # 去掉所有的「..」，并抹掉开头的点（隐藏文件 / 路径回溯都不该出现在落盘名里）
    name = name.replace("..", "_")
    name = re.sub(r"\s+", " ", name).lstrip(".")[:90]
    lower = name.lower()
    for known in (".txt", ".md", ".markdown", ".text"):
        if lower.endswith(known):
            name = name[: -len(known)]
            break
    stem = name.strip(" .") or default
    ext = ext.lower()
    if not ext.startswith("."):
        ext = "." + ext
    if ext not in (".txt", ".md", ".markdown", ".text"):
        ext = ".txt"
    out = stem[:80] + ext
    if out.lower() == SOURCE_INDEX.lower():
        out = "_" + out
    return out


def _http_json(url: str, timeout: float = 60.0):
    """GET 一个 JSON。显式禁用代理：PlotPilot 就在本机，环境里若有 http_proxy
    反而会把请求送到代理那边去。"""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with opener.open(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise SourceImportError(502, f"PlotPilot 返回 {e.code}（{url}）") from e
    except (urllib.error.URLError, OSError) as e:
        raise SourceImportError(
            502, f"连不上 PlotPilot（{config.plotpilot_url}）：{getattr(e, 'reason', e)}"
        ) from e
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        raise SourceImportError(502, f"PlotPilot 返回的内容不是合法 JSON：{e}") from e


def _fetch_novels() -> list:
    data = _http_json(f"{config.plotpilot_url}/novels/", timeout=90.0)
    if isinstance(data, dict):
        for key in ("items", "novels", "data", "list"):
            if isinstance(data.get(key), list):
                return data[key]
        return []
    return data if isinstance(data, list) else []


def _chapter_number(ch: dict, fallback: int) -> int:
    raw = ch.get("number")
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return fallback
    return int(raw)


# ---------- PlotPilot 小说清单 ----------

def list_novels(force: bool = False) -> dict:
    """PlotPilot 里的小说清单（只带汇总，不带正文）。短缓存：一本长篇的正文就有几 MB。"""
    now = time.time()
    items = None
    if not force:
        items = _NOVELS.get("items")
        if items is not None and now - _NOVELS.get("at", 0) > _NOVEL_TTL:
            items = None
    if items is None:
        items = _fetch_novels()
        with _LOCK:
            _NOVELS["at"] = time.time()
            _NOVELS["items"] = items
    novels = []
    for n in items:
        if not isinstance(n, dict):
            continue
        chapters = [c for c in (n.get("chapters") or []) if isinstance(c, dict)]
        written = [c for c in chapters if str(c.get("content") or "").strip()]
        novels.append({
            "id": str(n.get("id") or ""),
            "title": str(n.get("title") or "").strip() or "未命名",
            "author": str(n.get("author") or "").strip(),
            "stage": n.get("stage"),
            "autopilot_status": n.get("autopilot_status"),
            "target_chapters": n.get("target_chapters"),
            "chapter_count": len(written),
            "empty_chapters": len(chapters) - len(written),
            "total_word_count": sum(
                int(c.get("word_count") or 0) for c in written
            ),
        })
    return {"url": config.plotpilot_url, "novels": novels}


# ---------- 章节索引 ----------

# 以下常量与正则镜像自官方 novel_index.py —— 只在官方脚本缺席时才用到，
# 为的是两边的章节边界尽量一致，而不是另立一套互相打架的规则。
_CHINESE_NUMERALS = "零〇一二三四五六七八九十百千两"
_CHAPTER_UNITS = ("章", "回", "集", "话", "話", "幕", "节")
_CHAPTER_RE = re.compile(
    r"^[ \t　]*(?:#{1,6}\s+)?[ \t　]*第\s*([0-9]+|["
    + _CHINESE_NUMERALS
    + r"]+)\s*(["
    + "".join(_CHAPTER_UNITS)
    + r"])[ \t　]*(.*?)[ \t　]*$"
)
_MD_PREFIX_RE = re.compile(r"^[ \t　]*#{1,6}\s+")
_CHINESE_DIGITS = {
    "零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4,
    "五": 5, "六": 6, "七": 7, "八": 8, "九": 9,
}
_CHINESE_UNITS = {"十": 10, "百": 100, "千": 1000}
_MAX_HEADING_WIDTH = 50
_MIN_RUN = 2

_INDEXER_MODULE = None


def _official_indexer():
    """官方 novel_index.py（技能自带）能加载就返回它的模块，否则 None。只加载一次。"""
    global _INDEXER_MODULE
    if _INDEXER_MODULE is not None:
        return _INDEXER_MODULE or None
    path = skills.skills_root() / "short-drama-novel-analyze" / "scripts" / "novel_index.py"
    if not path.is_file():
        _INDEXER_MODULE = False
        return None
    try:
        spec = importlib.util.spec_from_file_location("cdzl_drama_official_novel_index", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)  # type: ignore[union-attr]
        if callable(getattr(module, "build_index", None)):
            _INDEXER_MODULE = module
            return module
    except Exception:  # noqa: BLE001
        pass
    _INDEXER_MODULE = False
    return None


def _chinese_to_int(text: str) -> Optional[int]:
    """一 / 十五 / 两百零三 / 一千零一 → 整数；认不出返回 None。"""
    if not text:
        return None
    if text.isascii() and text.isdigit():
        return int(text)
    if not any(c in _CHINESE_UNITS for c in text):
        if not all(c in _CHINESE_DIGITS for c in text):
            return None
        if len(text) == 1:
            return _CHINESE_DIGITS[text]
        if "两" in text:
            return None
        return int("".join(str(_CHINESE_DIGITS[c]) for c in text))
    total = 0
    digit: Optional[int] = None
    last_unit = 10000
    zero_pending = False
    for c in text:
        if c in ("零", "〇"):
            if total == 0 or digit is not None or zero_pending:
                return None
            zero_pending = True
        elif c in _CHINESE_DIGITS:
            if digit is not None:
                return None
            digit = _CHINESE_DIGITS[c]
        elif c in _CHINESE_UNITS:
            unit = _CHINESE_UNITS[c]
            if unit >= last_unit:
                return None
            if total > 0 and not zero_pending and last_unit // unit > 10:
                return None
            if digit is None:
                if unit != 10 or not (
                    (total == 0 and not zero_pending) or (zero_pending and last_unit >= 1000)
                ):
                    return None
                multiplier = 1
            else:
                multiplier = digit
            total += multiplier * unit
            last_unit = unit
            digit = None
            zero_pending = False
        else:
            return None
    if zero_pending and digit is None:
        return None
    if digit is not None:
        if not zero_pending and last_unit >= 100:
            return None
        total += digit
    return total


def _heading_lines(lines: List[str]) -> Tuple[List[dict], int]:
    headings: List[dict] = []
    long_lines = 0
    for offset, line in enumerate(lines):
        candidate = line[1:] if offset == 0 and line.startswith("\ufeff") else line
        m = _CHAPTER_RE.match(candidate)
        if m is None:
            continue
        stripped = _MD_PREFIX_RE.sub("", candidate).strip()
        if _visible_width(stripped) > _MAX_HEADING_WIDTH:
            long_lines += 1
            continue
        headings.append({
            "line_index": offset,
            "raw": candidate.strip(),
            "number": _chinese_to_int(m.group(1)),
            "unit": m.group(2),
            "title": m.group(3).strip(),
        })
    return headings, long_lines


def _select_unit(headings: List[dict]) -> Tuple[Optional[str], dict]:
    counts = {unit: 0 for unit in _CHAPTER_UNITS}
    for h in headings:
        counts[h["unit"]] += 1
    if not headings:
        return None, counts
    chosen = next((u for u in _CHAPTER_UNITS if counts[u] >= _MIN_RUN), None)
    if chosen is None:
        chosen = max(_CHAPTER_UNITS, key=lambda u: (counts[u], -_CHAPTER_UNITS.index(u)))
    ignored = {u: c for u, c in counts.items() if u != chosen and c}
    return chosen, ignored


def _drop_leading_toc(headings: List[dict]) -> Tuple[List[dict], int]:
    if len(headings) < 6:
        return headings, 0
    numbers = [h["number"] for h in headings]
    if numbers[0] is None:
        return headings, 0
    cut = 0
    for i in range(1, len(headings)):
        if numbers[i] is not None and numbers[i] <= numbers[0]:
            cut = i
            break
    if cut < 3 or cut > len(headings) - cut:
        return headings, 0
    gaps = [
        headings[i + 1]["line_index"] - headings[i]["line_index"] for i in range(cut - 1)
    ]
    if any(gap > 3 for gap in gaps):
        return headings, 0
    dropped = {n for n in numbers[:cut] if n is not None}
    remaining = {n for n in numbers[cut:] if n is not None}
    if not dropped or not dropped <= remaining:
        return headings, 0
    return headings[cut:], cut


def _span_chapters(lines: List[str], headings: List[dict]) -> List[dict]:
    """按标题行切成章。行号口径与官方一致：line_start 是标题行（1 起），
    line_end 是下一章标题行的上一行（也就是这一章最后一行），含两端。"""
    out = []
    for position, heading in enumerate(headings):
        start = heading["line_index"]
        end = headings[position + 1]["line_index"] if position + 1 < len(headings) else len(lines)
        body_lines = lines[start:end]
        out.append({
            "sequence": position + 1,
            "source_number": heading.get("number"),
            "unit": heading.get("unit"),
            "title": heading.get("title", ""),
            "heading": heading.get("raw", ""),
            "line_start": start + 1,
            "line_end": end,
            "char_count": _visible_width("\n".join(body_lines)),
        })
    return out


def _wrap_index(path: pathlib.Path, lines: List[str], chapters: List[dict],
                unit: Optional[str], warnings: Optional[List[str]] = None) -> dict:
    return {
        "schema_version": "1.0.0-draft",
        "record_type": "novel_chapter_index",
        "source": {
            "artifact": path.name,
            "char_count": _visible_width("\n".join(lines)),
            "line_count": len(lines),
        },
        "chapter_unit": unit,
        "ignored_heading_units": {},
        "long_heading_lines_skipped": 0,
        "contents_entries_dropped": 0,
        "text_before_first_chapter": 0,
        "volume_numbering_restarts": False,
        "volume_count": 1,
        "chapter_count": len(chapters),
        "chapters": chapters,
        "problems": [],
        "warnings": list(warnings or []),
    }


def _builtin_index(path: pathlib.Path) -> dict:
    """官方脚本的内置镜像：同样的「第N章」识别、同样的行号口径。"""
    text = path.read_text(encoding="utf-8", errors="replace")
    lines = text.split("\n")
    headings, long_lines = _heading_lines(lines)
    unit, ignored = _select_unit(headings)
    if unit is not None:
        headings = [h for h in headings if h["unit"] == unit]
    headings, dropped = _drop_leading_toc(headings)
    index = _wrap_index(path, lines, _span_chapters(lines, headings), unit)
    index["ignored_heading_units"] = ignored
    index["long_heading_lines_skipped"] = long_lines
    index["contents_entries_dropped"] = dropped
    return index


def _loose_index(path: pathlib.Path) -> dict:
    """官方规则认不出章时再放宽一档：Markdown 标题行 / Chapter N / 序章·楔子·番外。
    还是认不出就整本当一章 —— 宁可只有一章，也不能把原著内容丢了。"""
    text = path.read_text(encoding="utf-8", errors="replace")
    lines = text.split("\n")
    headings: List[dict] = []
    unit = None

    md = [
        {"line_index": i, "raw": line.strip(), "number": None, "unit": None,
         "title": _MD_PREFIX_RE.sub("", line).strip()}
        for i, line in enumerate(lines)
        if _MD_PREFIX_RE.match(line) and _visible_width(line.strip()) <= _MAX_HEADING_WIDTH
    ]
    chapter_re = re.compile(r"^[ \t　]*Chapter\s+([0-9]+)[ \t　：:.\-—]*(.*?)[ \t　]*$", re.I)
    ch = [
        {"line_index": i, "raw": line.strip(), "number": int(m.group(1)), "unit": None,
         "title": m.group(2).strip()}
        for i, line in enumerate(lines)
        for m in [chapter_re.match(line)]
        if m and _visible_width(line.strip()) <= _MAX_HEADING_WIDTH
    ]
    named_re = re.compile(
        r"^[ \t　]*(序章|序言|楔子|引子|前言|后记|尾声|终章|番外[^\s，。]{0,8})"
        r"([ \t　:：·\-—]*(.*?))?[ \t　]*$"
    )
    named = [
        {"line_index": i, "raw": line.strip(), "number": None, "unit": None,
         "title": (m.group(1) + (m.group(3) or "")).strip()}
        for i, line in enumerate(lines)
        for m in [named_re.match(line)]
        if m and _visible_width(line.strip()) <= _MAX_HEADING_WIDTH
    ]
    warnings: List[str] = []
    if len(md) >= 2:
        headings, unit = md, "标题"
        warnings.append("没有识别出「第N章」式标题，已按 Markdown 标题行分章")
    elif len(ch) >= 2:
        headings, unit = ch, "Chapter"
        warnings.append("没有识别出「第N章」式标题，已按「Chapter N」分章")
    elif named:
        headings, unit = named, "序章"
        warnings.append("没有识别出「第N章」式标题，已按「序章 / 楔子 / 番外」分章")
    else:
        warnings.append("没有识别出任何章节标题，整本按 1 章处理")
        index = _wrap_index(path, lines, [{
            "sequence": 1, "source_number": None, "unit": None,
            "title": path.stem, "heading": "", "line_start": 1, "line_end": len(lines),
            "char_count": _visible_width(text),
        }], None, warnings)
        return index
    return _wrap_index(path, lines, _span_chapters(lines, headings), unit, warnings)


def _build_index(path: pathlib.Path) -> Tuple[dict, str]:
    """建章节索引。官方脚本优先；返回 (索引, 用的哪个索引器)。"""
    official = _official_indexer()
    if official is not None:
        try:
            index = official.build_index(path)
            if isinstance(index, dict) and isinstance(index.get("chapters"), list):
                if index["chapters"]:
                    return index, "official"
                loose = _loose_index(path)
                loose["problems"] = list(index.get("problems") or [])
                return loose, "official+loose"
        except Exception:  # noqa: BLE001
            pass
    index = _builtin_index(path)
    if index["chapters"]:
        return index, "builtin"
    return _loose_index(path), "builtin+loose"


# ---------- 落盘 ----------

def _existing(sa: pathlib.Path) -> Optional[dict]:
    """项目里现有的原著信息（来自 _index.json）。没有索引返回 None。"""
    path = sa / SOURCE_INDEX
    if not path.is_file():
        return None
    try:
        index = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"artifact": None, "chapter_count": 0, "indexed": False, "origin": None}
    if not isinstance(index, dict):
        return None
    chapters = index.get("chapters")
    count = len(chapters) if isinstance(chapters, list) else 0
    src = index.get("source") if isinstance(index.get("source"), dict) else {}
    origin = index.get("origin") if isinstance(index.get("origin"), dict) else None
    return {
        "artifact": src.get("artifact"),
        "chapter_count": count,
        "indexed": count > 0,
        "origin": origin,
    }


def _check_replace(sa: pathlib.Path, kind: str, novel_id: Optional[str], confirm: bool) -> dict:
    """项目里已经有原著时，换书必须显式确认。

    同步同一本 PlotPilot 小说的最新章节不算换书（章节只往后追加，行号与章号不变）。
    其余情况（换一本、上传另一份文件、覆盖手工建的索引）一律要 confirm=true，
    否则已有的 ch-N-extract.md 会悄悄对到别的章上。
    """
    old = _existing(sa)
    if not old or not old.get("indexed"):
        return {"old": old, "same": not old, "previous": 0}
    origin = old.get("origin") or {}
    same = kind == "plotpilot" and origin.get("kind") == "plotpilot" and origin.get("novel_id") == novel_id
    if same or confirm:
        return {"old": old, "same": same, "previous": old["chapter_count"] if same else 0}
    raise SourceImportError(
        409,
        "这个项目已经有一本原著《{}》（{} 章）。换成别的书后，已有的拆解文件会保留，"
        "但会对不上新的章节目录。".format(old.get("artifact") or "未命名", old["chapter_count"]),
    )


def _write_book(proj_dir: pathlib.Path, name: str, text: str, index: dict,
                origin: dict, state: dict) -> dict:
    """原著写到项目根的 `输入/<文件名>`，索引写到 `项目开发/source-analysis/_index.json`
    （与 short-drama-novel-analyze 的约定一致，看板也从这两处读）。"""
    _atomic_write(proj_dir / SOURCE_INPUT_DIR / name, text)
    index["origin"] = {**origin, "indexer": origin.get("indexer") or "official"}
    _atomic_write(
        proj_dir / SOURCE_DIR / SOURCE_INDEX,
        json.dumps(index, ensure_ascii=False, indent=2) + "\n",
    )
    count = len(index.get("chapters") or [])
    return {
        "ok": True,
        "source_name": name,
        "chapter_count": count,
        "source_chars": int((index.get("source") or {}).get("char_count") or 0),
        # 同一本书同步：新增了几章；换书：全书都算新的
        "added": max(0, count - state["previous"]) if state["same"] else count,
        "replaced": bool(state.get("old") and not state["same"]),
        "indexer": index["origin"].get("indexer"),
        "origin": index["origin"],
        "problems": [str(p) for p in (index.get("problems") or [])][:10],
        "warnings": [str(w) for w in (index.get("warnings") or [])][:10],
    }


def _exact_index(name: str, rows: List[dict], lines: List[str], text: str) -> dict:
    """按已知的章节边界直接生成索引（字段与官方 novel_index.py 一致）。"""
    return {
        "schema_version": "1.0.0-draft",
        "record_type": "novel_chapter_index",
        "source": {"artifact": name, "char_count": _visible_width(text), "line_count": len(lines)},
        "chapter_unit": "章",
        "ignored_heading_units": {},
        "long_heading_lines_skipped": 0,
        "contents_entries_dropped": 0,
        "text_before_first_chapter": 0,
        "volume_numbering_restarts": False,
        "volume_count": 1,
        "chapter_count": len(rows),
        "chapters": rows,
        "problems": [],
        "warnings": [],
    }


# ---------- 入口 ----------

def import_plotpilot(pid: str, proj_dir: pathlib.Path, body: dict) -> dict:
    novel_id = str(body.get("novel_id") or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", novel_id):
        raise SourceImportError(400, "novel_id 不合法")
    confirm = body.get("confirm") is True
    sa = proj_dir / SOURCE_DIR
    state = _check_replace(sa, "plotpilot", novel_id, confirm)

    novel = next((n for n in _fetch_novels() if str(n.get("id")) == novel_id), None)
    if not isinstance(novel, dict):
        raise SourceImportError(404, f"PlotPilot 里没有这本小说：{novel_id}")
    title = str(novel.get("title") or "").strip() or "未命名"
    chapters = [c for c in (novel.get("chapters") or []) if isinstance(c, dict)]
    chapters.sort(key=lambda c: _chapter_number(c, 1 << 30))

    # 章节边界这里是精确已知的（一章对一章），所以索引直接按落盘的行号生成，
    # 不再让「第N章」正则去正文里重新认一遍 —— 小说正文里只要有一行以「第三章」开头，
    # 正则就会把一章劈成两半。
    lines: List[str] = []
    rows: List[dict] = []
    skipped: List[int] = []
    position = 0
    for ch in chapters:
        content = str(ch.get("content") or "").strip()
        number = _chapter_number(ch, position + 1)
        if not content:
            skipped.append(number)
            continue
        position += 1
        name = " ".join(str(ch.get("title") or "").split())
        heading = f"## 第{number}章 {name}".rstrip()
        start = len(lines) + 1
        lines.extend([heading, "", *content.split("\n"), "", ""])
        rows.append({
            "sequence": position,
            "source_number": number,
            "unit": "章",
            "title": name,
            "heading": heading,
            "line_start": start,
            "line_end": len(lines),
            "char_count": _visible_width("\n".join(lines[start - 1:])),
        })
    if not rows:
        raise SourceImportError(422, f"《{title}》在 PlotPilot 里还没有正文")
    extra = []
    if skipped:
        shown = ", ".join(str(n) for n in skipped[:20])
        extra.append(f"有 {len(skipped)} 章正文为空，已跳过：第 {shown} 章")
    text = "\n".join(lines)
    index = _exact_index(_safe_name(title, novel_id, ".md"), rows, lines, text)
    origin = {
        "kind": "plotpilot",
        "novel_id": novel_id,
        "title": title,
        "stage": novel.get("stage"),
        "imported_at": _now(),
        "indexer": "plotpilot-exact",
    }
    result = _write_book(proj_dir, index["source"]["artifact"], text, index, origin, state)
    result["warnings"] = extra + result["warnings"]
    return result


def upload_chunk(pid: str, proj_dir: pathlib.Path, body: dict) -> dict:
    """收一片上传；last=true 时拼齐、落盘、建索引。"""
    upload_id = str(body.get("upload_id") or "")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", upload_id):
        raise SourceImportError(400, "upload_id 不合法")
    try:
        seq = int(body.get("seq"))
    except (TypeError, ValueError):
        raise SourceImportError(400, "seq 必须是整数")
    if seq < 0:
        raise SourceImportError(400, "seq 不能为负")
    text = body.get("text")
    if not isinstance(text, str):
        raise SourceImportError(400, "缺少 text")
    if len(text) > MAX_CHUNK_CHARS:
        raise SourceImportError(413, f"单个分片不能超过 {MAX_CHUNK_CHARS} 字")
    last = body.get("last") is True

    key = f"{pid}|{upload_id}"
    now = time.time()
    with _LOCK:
        for stale in [k for k, v in _UPLOADS.items() if now - v["at"] > _UPLOAD_TTL]:
            _UPLOADS.pop(stale, None)
        entry = _UPLOADS.get(key)
        if entry is None:
            entry = _UPLOADS[key] = {
                "at": now, "chunks": {}, "name": "", "confirm": False,
            }
        entry["chunks"][seq] = text
        entry["at"] = now
        name = str(body.get("name") or "").strip()
        if name:
            entry["name"] = name
        entry["confirm"] = entry["confirm"] or body.get("confirm") is True
        total = sum(len(c) for c in entry["chunks"].values())
        if total > MAX_UPLOAD_CHARS:
            _UPLOADS.pop(key, None)
            raise SourceImportError(413, "这本小说太长了，超过 3000 万字")
        if not last:
            return {"ok": True, "received": len(entry["chunks"]), "chars": total}
        _UPLOADS.pop(key, None)
        chunks = entry["chunks"]
        file_name, confirm = entry["name"], entry["confirm"]

    if sorted(chunks) != list(range(len(chunks))):
        raise SourceImportError(400, "上传不完整（有分片丢失），请重新选择文件")
    content = "".join(chunks[i] for i in range(len(chunks)))
    if not content.strip():
        raise SourceImportError(422, "文件内容是空的")

    raw_name = file_name or "小说"
    ext = pathlib.PurePosixPath(raw_name.replace("\\", "/")).suffix or ".txt"
    name = _safe_name(raw_name, "小说", ext)
    sa = proj_dir / SOURCE_DIR
    state = _check_replace(sa, "upload", None, confirm)
    origin = {"kind": "upload", "title": pathlib.PurePosixPath(name).stem, "imported_at": _now()}
    # 文件先落盘再建索引：官方索引器按文件路径读，内置镜像与它用同一份落盘内容
    dest = proj_dir / SOURCE_INPUT_DIR / name
    _atomic_write(dest, content)
    index, indexer = _build_index(dest)
    origin["indexer"] = indexer
    return _write_book(proj_dir, name, content, index, origin, state)


# ---------- 与 PlotPilot 的绑定：写作进度与新章节提示 ----------
#
# 项目里这本原著如果是 PlotPilot 导入的，索引的 origin 里记着 novel_id，
# 工坊项目与那本小说就算绑定了。这里回答两个问题：
#   1. 那本小说在 PlotPilot 里写到第几章了（写作进度）；
#   2. 比导入时多出了几章（新章节提示），多出来的要点「同步最新章节」才能拆到。
# 不在这里自动同步：换书/追加会改写原著文件，必须由创作者点一下确认。


def binding(proj_dir: pathlib.Path) -> dict:
    """项目当前原著在 PlotPilot 里的写作进度。不是 PlotPilot 来源时 available=False。"""
    from . import scan  # 延迟导入：scan 依赖 source_import，避免循环引用

    src = scan.scan_source(proj_dir, with_chapters=False)
    origin = src.get("origin") if isinstance(src.get("origin"), dict) else {}
    out = {
        "kind": origin.get("kind"),
        "source_name": src.get("source_name"),
        "imported_chapters": src.get("chapter_count", 0),
        "extract_done": src.get("done", 0),
        "available": False,
        "checked_at": _now(),
    }
    novel_id = str(origin.get("novel_id") or "")
    if origin.get("kind") != "plotpilot" or not novel_id:
        return out
    out["novel_id"] = novel_id
    try:
        novels = list_novels()["novels"]
    except SourceImportError as e:
        out["error"] = str(e)
        return out
    novel = next((n for n in novels if n.get("id") == novel_id), None)
    if novel is None:
        # PlotPilot 那边把这本书删了：如实说，不猜
        out["missing"] = True
        return out
    written = int(novel.get("chapter_count") or 0)
    imported = int(out["imported_chapters"] or 0)
    out.update({
        "available": True,
        "title": novel.get("title"),
        "author": novel.get("author"),
        "stage": novel.get("stage"),
        "autopilot_status": novel.get("autopilot_status"),
        "target_chapters": novel.get("target_chapters"),
        "written": written,
        "empty_chapters": novel.get("empty_chapters", 0),
        "total_word_count": novel.get("total_word_count", 0),
        # 比导入时多出来的章：这些章还不在项目里，得同步之后才拆得到
        "new_chapters": max(0, written - imported),
        "imported_at": origin.get("imported_at"),
    })
    return out


def _now() -> str:
    import datetime

    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
