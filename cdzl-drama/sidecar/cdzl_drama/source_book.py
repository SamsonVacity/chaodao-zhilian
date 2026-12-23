"""书级汇总：把逐章提取（S2）汇总成整本书的改编蓝图（S1 + S3–S5）。

为什么要有这一层
----------------
逐章提取是一章一份的摘要；「原著分析」以前把已拆章节直接塞给模型让它顺手写
剧情单元、人物、改编取舍与分集候选——一份 8k 输出要覆盖整本书，只能写得浅；
而且每集重跑一遍，既浪费 token 又可能前后矛盾。

这里照官方 short-drama-novel-analyze 的 S1/S3–S5 思路做成 map-reduce：
  1. 分段汇总（map）：已拆章节按 10–20 章一段，各产出一份局部摘要
     （剧情单元候选 / 情节点与爽点候选 / 人物与世界观候选 / 载体与改编要点），
     落 `项目开发/source-analysis/_work/book/part-ch<a>-<b>.md`，可断点续跑；
  2. 全书汇总（reduce）：所有局部摘要 + 项目简报 → 四份文档：
     `story-units.md`、`characters.md`、`world.md`、`adaptation-value.md`；
  3. 分集候选（reduce）：局部摘要 + 简报 → `episode-candidates.jsonl`
     （每行一条记录，带 chapter_range / payoffs / exit_pressure 等）。

产物落在 `项目开发/source-analysis/`，之后「原著分析」「故事开发」直接读取，
不再每集重复生成。任务在后台线程里跑，页面轮询状态；服务重启则显示「已中断」，
下次从已完成的段继续。
"""

from __future__ import annotations

import datetime
import json
import pathlib
import re
import threading
import time
import traceback
from typing import Dict, Iterator, List, Optional, Tuple

from . import llm, notify, scan, skills
from .config import config
from .scan import SOURCE_DIR
from .source_import import _atomic_write
from .stages import BOOK_STAGE

BOOK_FILE = ".cdzl-book.json"
WORK_SUBDIR = f"{SOURCE_DIR}/_work/book"
PART_PREFIX = "part-ch"

PRODUCTS: Tuple[str, ...] = (
    "story-units.md",
    "characters.md",
    "world.md",
    "adaptation-value.md",
    "episode-candidates.jsonl",
)
DOC_PRODUCTS: Tuple[str, ...] = PRODUCTS[:-1]
CAND_PRODUCT = PRODUCTS[-1]

DEFAULT_CHUNK = 12
MIN_CHUNK = 5
MAX_CHUNK = 20


class SourceBookError(Exception):
    """汇总请求无法接受。code 直接作为 HTTP 状态码。"""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _run_key(pid: str):
    from .workspace_scope import current_workspace
    return (current_workspace().owner, pid)


_runs: Dict[tuple, threading.Event] = {}
_runs_lock = threading.Lock()


def _state_path(proj_dir: pathlib.Path) -> pathlib.Path:
    return proj_dir / BOOK_FILE


def _default_state() -> dict:
    return {
        "version": 1,
        "status": "idle",
        "phase": "",
        "message": "",
        "from": None,
        "to": None,
        "chunk": DEFAULT_CHUNK,
        "overwrite": False,
        "model": None,
        "max_tokens": None,
        "started_at": None,
        "finished_at": None,
        "current": None,
        "chunks": [],
        "total_chunks": 0,
        "done_chapters": 0,
        "candidates": None,
        "user_id": None,
        "interrupt_notified": False,
    }


def load_state(proj_dir: pathlib.Path) -> dict:
    p = _state_path(proj_dir)
    with _state_lock:
        if not p.is_file():
            return _default_state()
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return _default_state()
    out = _default_state()
    if isinstance(data, dict):
        out.update({k: v for k, v in data.items() if k in out})
    if not isinstance(out.get("chunks"), list):
        out["chunks"] = []
    return out


_state_lock = threading.RLock()


def _save(proj_dir: pathlib.Path, state: dict) -> None:
    payload = json.dumps(state, ensure_ascii=False, indent=2) + "\n"
    with _state_lock:
        # Windows 上另一线程正在读状态文件时 os.replace 可能被拒，短暂重试
        for i in range(6):
            try:
                _atomic_write(_state_path(proj_dir), payload)
                return
            except PermissionError:
                if i == 5:
                    raise
                time.sleep(0.03)


def is_running(pid: str) -> bool:
    with _runs_lock:
        return _run_key(pid) in _runs


def stop(pid: str) -> bool:
    with _runs_lock:
        ev = _runs.get(_run_key(pid))
    if ev is None:
        return False
    ev.set()
    return True


def _notify(pid: str, state: dict, type_: str, title: str, message: str, level: str) -> None:
    user_id = state.get("user_id")
    if not user_id:
        return
    started = state.get("started_at") or "na"
    notify.push(
        user_id,
        type=type_,
        title=title,
        body=message or "",
        link=f"/drama/{pid}?tab=source",
        level=level,
        meta={"from": state.get("from"), "to": state.get("to")},
        dedupe_key=f"{type_}:{pid}:{started}",
    )


# ---------- 产物路径与自检 ----------

def product_path(proj_dir: pathlib.Path, name: str) -> pathlib.Path:
    return proj_dir / SOURCE_DIR / name


def _clean(text: str) -> str:
    text = (text or "").strip()
    if text.startswith("```"):
        text = "\n".join(text.splitlines()[1:])
        if text.rstrip().endswith("```"):
            text = text.rstrip()[:-3]
    return text.strip()


_CH_RE = re.compile(r"(?:ch-\d+|第\s*\d+\s*章)")


def check_partial(text: str) -> List[str]:
    """分段局部摘要的最低自检：四节齐全、有章号、够长。宁松不严。"""
    problems: List[str] = []
    body = (text or "").strip()
    if len(body) < 300:
        problems.append(f"局部摘要只有 {len(body)} 字，太短（至少 300 字）")
    for key, label in (("剧情单元", "剧情单元候选"), ("爽点", "情节点与爽点候选"),
                       ("人物", "人物与世界观候选"), ("载体", "载体与改编要点")):
        if key not in body:
            problems.append(f"缺少「{label}」小节（应含关键词「{key}」）")
    if not _CH_RE.search(body):
        problems.append("没有标注任何章号（如 ch-3 或 第3章）")
    return problems


_FILE_MARK = re.compile(r"^===\s*FILE:\s*([A-Za-z0-9_.\-]+)\s*===\s*$", re.M)


def parse_doc_sections(text: str) -> Tuple[Dict[str, str], List[str]]:
    """解析 reduce 输出里的 `===FILE:name===` 分节。"""
    raw = _clean(text)
    matches = list(_FILE_MARK.finditer(raw))
    problems: List[str] = []
    if not matches:
        return {}, ["没有找到 `===FILE:story-units.md===` 这类分节标记"]
    out: Dict[str, str] = {}
    for i, m in enumerate(matches):
        name = m.group(1)
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(raw)
        chunk = raw[start:end].strip()
        # 结尾的 ===END=== 行去掉
        chunk = re.sub(r"\n?===\s*END\s*===\s*$", "", chunk).strip()
        if name in DOC_PRODUCTS:
            out[name] = chunk
    for name in DOC_PRODUCTS:
        if not out.get(name, "").strip():
            problems.append(f"缺少 {name} 的内容")
    return out, problems


def check_story_units(text: str) -> List[str]:
    problems: List[str] = []
    body = (text or "").strip()
    if len(body) < 400:
        problems.append(f"story-units.md 只有 {len(body)} 字，太短（至少 400 字）")
    if "剧情单元" not in body:
        problems.append("story-units.md 缺少「剧情单元」")
    if "PAY-" not in body and "爽点" not in body:
        problems.append("story-units.md 缺少爽点表（应有 PAY-<N> 编号或「爽点」小节）")
    if not _CH_RE.search(body):
        problems.append("story-units.md 没有标注章号范围（如 ch-1–ch-12）")
    return problems


def check_characters(text: str) -> List[str]:
    problems: List[str] = []
    body = (text or "").strip()
    if len(body) < 200:
        problems.append(f"characters.md 只有 {len(body)} 字，太短（至少 200 字）")
    if "人物" not in body and "角色" not in body:
        problems.append("characters.md 缺少人物条目")
    if not _CH_RE.search(body) and "出场" not in body:
        problems.append("characters.md 没有标出首次出场章号（如 ch-1）")
    return problems


def check_world(text: str) -> List[str]:
    problems: List[str] = []
    body = (text or "").strip()
    if len(body) < 150:
        problems.append(f"world.md 只有 {len(body)} 字，太短（至少 150 字）")
    if not any(k in body for k in ("世界", "规则", "势力", "等级", "战力", "设定")):
        problems.append("world.md 没有写世界观规则 / 势力 / 等级体系等设定内容")
    return problems


def check_adaptation(text: str) -> List[str]:
    problems: List[str] = []
    body = (text or "").strip()
    if len(body) < 250:
        problems.append(f"adaptation-value.md 只有 {len(body)} 字，太短（至少 250 字）")
    if not any(k in body for k in ("screen_ready", "needs_carrier", "prose_only")):
        problems.append("adaptation-value.md 缺少三类判定（screen_ready / needs_carrier / prose_only）")
    return problems


_DOC_CHECKS = {
    "story-units.md": check_story_units,
    "characters.md": check_characters,
    "world.md": check_world,
    "adaptation-value.md": check_adaptation,
}


CAND_TEXT_KEYS = ("candidate_id", "chapter_range", "screen_judgement",
                  "entering_knowledge", "promise_paid", "exit_pressure")
CAND_LIST_KEYS = ("story_units", "payoffs", "inherited_facts")


def check_candidates(text: str, lo: int, hi: int) -> Tuple[List[dict], List[str]]:
    """校验 episode-candidates.jsonl：每行一个合法 JSON，带章号区间与四问。"""
    records: List[dict] = []
    problems: List[str] = []
    raw = _clean(text)
    if not raw:
        return [], ["分集候选内容是空的"]
    for i, line in enumerate(raw.splitlines(), 1):
        s = line.strip().rstrip(",")
        if not s or s.startswith("```"):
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
        missing = [k for k in CAND_TEXT_KEYS if k not in obj]
        if missing:
            problems.append(f"第 {i} 行缺少字段：{'、'.join(missing)}")
        for k in CAND_TEXT_KEYS:
            if k not in obj:
                continue
            v = obj.get(k)
            if not isinstance(v, str):
                problems.append(f"第 {i} 行 {k} 必须是字符串")
            elif not v.strip() or v.strip() == "__FILL__":
                problems.append(f"第 {i} 行 {k} 不能为空或占位符")
        for k in CAND_LIST_KEYS:
            if k not in obj:
                problems.append(f"第 {i} 行缺少字段：{k}")
                continue
            v = obj.get(k)
            if not isinstance(v, list):
                problems.append(f"第 {i} 行 {k} 必须是数组")
            elif k in ("story_units", "payoffs") and not v:
                problems.append(f"第 {i} 行 {k} 至少要有 1 条")
        cr = obj.get("chapter_range")
        if isinstance(cr, str) and cr.strip():
            nums = [int(n) for n in re.findall(r"\d+", cr)]
            if not nums:
                problems.append(f"第 {i} 行 chapter_range 里没有章号：{cr!r}")
            else:
                bad = [n for n in (min(nums), max(nums)) if n < lo or n > hi]
                if bad:
                    problems.append(
                        f"第 {i} 行 chapter_range {cr!r} 超出已汇总范围 ch-{lo}–ch-{hi}"
                    )
    if not records and not problems:
        problems.append("分集候选至少要 1 行 JSON")
    return records, problems


def product_status(proj_dir: pathlib.Path) -> Dict[str, dict]:
    out: Dict[str, dict] = {}
    for name in PRODUCTS:
        p = product_path(proj_dir, name)
        try:
            exists = p.is_file()
            chars = p.stat().st_size if exists else 0
        except OSError:
            exists, chars = False, 0
        out[name] = {"exists": exists, "chars": chars}
    return out


def _count_candidates(proj_dir: pathlib.Path) -> int:
    p = product_path(proj_dir, CAND_PRODUCT)
    try:
        return sum(
            1 for line in p.read_text(encoding="utf-8", errors="replace").splitlines()
            if line.strip().startswith("{")
        )
    except OSError:
        return 0


def brief_status(proj_dir: pathlib.Path) -> dict:
    """项目详情里带的轻量摘要：哪些产物已生成、分好候选几条。"""
    outputs = product_status(proj_dir)
    files = [name for name in PRODUCTS if outputs[name]["exists"]]
    st = load_state(proj_dir)
    return {
        "outputs": outputs,
        "files": files,
        "ready": all(outputs[name]["exists"] for name in PRODUCTS),
        "candidates": _count_candidates(proj_dir),
        "status": st.get("status") or "idle",
        "message": st.get("message") or "",
    }


# ---------- 提示词 ----------

def _system_prompt() -> str:
    skill = skills.load(BOOK_STAGE.skill)
    if skill is None:
        raise SourceBookError(500, f"技能 {BOOK_STAGE.skill} 未安装，无法汇总原著")
    system = skill.body()
    # 把最相关的两份参考带上：改编价值（产物格式）+ 逐章提取（人物合并口径）
    refs_dir = skill.path / "references"
    for name, cap in (("adaptation-value.md", 16000), ("chapter-extraction.md", 12000)):
        p = refs_dir / name
        try:
            if p.is_file():
                text = p.read_text(encoding="utf-8", errors="replace")
                system += f"\n\n## 参考：{name}\n{text[:cap]}"
        except OSError:
            continue
    return system


def _brief_lines(brief: Optional[dict]) -> str:
    b = brief or {}
    lines = []
    if b.get("logline"):
        lines.append(f"- 一句原始点子：{b['logline']}")
    if b.get("episode_count"):
        lines.append(f"- 计划集数：{b['episode_count']} 集")
    if b.get("target_seconds"):
        lines.append(f"- 单集时长：{b['target_seconds']} 秒")
    if b.get("aspect_ratio"):
        lines.append(f"- 画幅：{b['aspect_ratio']}")
    if b.get("language"):
        lines.append(f"- 项目语言：{b['language']}")
    if b.get("director_style"):
        lines.append(f"- 导演风格：{b['director_style']}")
    if b.get("director_notes"):
        lines.append(f"- 导演说明：{str(b['director_notes'])[:300]}")
    return "\n".join(lines) if lines else "- （项目简报未填更多信息）"


def _fmt_ch(seq: int) -> str:
    return f"ch-{seq}"


def build_chunk_messages(system: str, brief: Optional[dict],
                         items: List[Tuple[int, str]]) -> List[dict]:
    """map 段：一段已拆章节 → 局部摘要。"""
    lo, hi = items[0][0], items[-1][0]
    extracts = "\n\n".join(
        f"### ch-{seq}\n{text.strip()}" for seq, text in items
    )
    user = "\n".join([
        "## 任务：分段汇总（map）",
        f"项目简报：\n{_brief_lines(brief)}",
        "",
        f"以下是已拆解章节 ch-{lo}–ch-{hi} 的逐章提取（共 {len(items)} 章）。"
        "请把它压成一份局部摘要，供后续全书汇总使用。",
        "",
        "严格按以下四节 Markdown 输出（不要写前言、结语、代码围栏）：",
        "",
        "## 剧情单元候选",
        "- 单元：<15 字内标题>｜章节：ch-a–ch-b｜开场局面：…｜核心冲突：…｜付出代价：…｜结束局面：…",
        "（一个完整回合一条；太碎的单章奇遇并入相邻单元，只写过渡段也单独列一行注明「过渡段」）",
        "",
        "## 情节点与爽点候选",
        "- PAY-候选：位置 ch-N｜类型：打脸/奇观/反转/身份揭晓/奖励到手/危机爆发/关系破冰/情感落定/喜剧反差｜促成方与落点：…｜开场潜质与前置依赖：…",
        "",
        "## 人物与世界观候选",
        "- 人物：<姓名/称谓>（首次出场 ch-N）｜立场与身份：…｜关键变化：…",
        "- 世界观：<规则/势力/等级体系>（出处 ch-N）｜内容：…｜跨卷变化：…",
        "",
        "## 载体与改编要点",
        "- ch-N：<载体（动作/对白/心理叙述/背景交代/文字诡计…）> → 在实拍或动态漫下可直接拍 / 需改表现方式（写改法）/ 仅限文字（写弃用与替代）",
        "",
        "硬性要求：",
        f"- 只依据下面给出的 ch-{lo}–ch-{hi} 章节，不凭题材套路脑补；没读到的地方写「原文未明确」。",
        "- 每条要点都带章号（如 ch-12 或 ch-12–ch-15），可回查单章提取；不整段照抄原句，必要佐证只摘最短词句。",
        "- 不写与拆解无关的评价、不写给创作者看的客套话。",
        "",
        "## 逐章提取",
        extracts,
    ])
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


def _partials_text(partials: List[Tuple[int, int, str]]) -> str:
    return "\n\n".join(
        f"### 分段 {i}（ch-{a}–ch-{b}）\n{text.strip()}"
        for i, (a, b, text) in enumerate(partials, 1)
    )


def build_docs_messages(system: str, brief: Optional[dict],
                        partials: List[Tuple[int, int, str]],
                        lo: int, hi: int) -> List[dict]:
    """reduce 段 A：局部摘要 → 四份文档。"""
    user = "\n".join([
        "## 任务：全书汇总（reduce，输出四份文档）",
        f"汇总范围：ch-{lo}–ch-{hi}（共 {len(partials)} 个分段局部摘要）。",
        "",
        "项目简报：",
        _brief_lines(brief),
        "",
        "请把下面所有局部摘要合并成四份最终产物。严格按以下标记逐份输出，"
        "标记单独占一行，顺序固定；不要代码围栏，不要在标记外写任何解释：",
        "",
        "===FILE:story-units.md===",
        "（第一行用引用块醒目标注覆盖范围，如 `> 覆盖范围：ch-1–ch-60（本批已拆 60 章）`）",
        "## 故事框架",
        "（判断升级流 / 复仇线 / 单元剧 / 多线交织 / 蜕变成长，或写「框架不明确」及原因）",
        "## 剧情单元",
        "（`### 单元N：<标题>（ch-a–ch-b）`，每个写清：开场局面 / 核心冲突 / 付出代价 / 结束局面；"
        "前后单元的局面要因果衔接；末尾列出无法归入主线的过渡段或伏笔章号）",
        "## 爽点表",
        "（用表格或列表，每条含 `PAY-<N>` 编号、位置（ch-N 情节点）、类型、促成方与落点、"
        "开场潜质与前置依赖；按看点强度排相对先后，不搞数字打分）",
        "===FILE:characters.md===",
        "（开头同样标覆盖范围；人物候选名单：姓名/称谓、首次出场章号、立场身份、关键关系、"
        "跨卷变化；同人异名合并要写明依据；原文未明确处写「原文未明确」）",
        "===FILE:world.md===",
        "（开头标覆盖范围；世界观规则、势力/地图、战力/等级体系与跨卷质变节点，均带章号出处）",
        "===FILE:adaptation-value.md===",
        "（开头标覆盖范围；按剧情单元给出 `screen_ready` / `needs_carrier` / `prose_only` 三类判定；"
        "`needs_carrier` 逐项写明原文通道、目标制作形态下的具体改法与保住的戏剧作用；"
        "`prose_only` 写明弃用内容与替代方案；结尾列出主要改编风险与分集注意事项，"
        "并结合项目简报的集数/时长/画幅说明）",
        "===END===",
        "",
        "硬性要求：",
        "- 只依据局部摘要与上面的简报，局部摘要没写到的不要脑补；保留每条要点的章号出处。",
        "- 每份文档篇幅够用即可（不要长篇重复），但必须有上面要求的小节与实质内容。",
        "",
        "## 分段局部摘要",
        _partials_text(partials),
    ])
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


def build_jsonl_messages(system: str, brief: Optional[dict],
                         partials: List[Tuple[int, int, str]],
                         lo: int, hi: int) -> List[dict]:
    """reduce 段 B：局部摘要 → 分集候选 JSONL。"""
    try:
        planned = int((brief or {}).get("episode_count") or 0)
    except (TypeError, ValueError):
        planned = 0
    max_rows = max(planned * 2 + 2, 8) if planned else 30
    user = "\n".join([
        "## 任务：分集候选（episode-candidates.jsonl）",
        f"汇总范围：ch-{lo}–ch-{hi}。",
        "",
        "项目简报：",
        _brief_lines(brief),
        "",
        "请按「单集阶段进展 + 集尾悬念」切分（不按固定章数或字数平分），"
        "只输出 JSONL：每行一个合法 JSON 对象，不要数组、不要代码围栏、不要任何解释文字。",
        "每行字段（全部必填，除非注明可选）：",
        '- `candidate_id`：如 "CAND-01"',
        f'- `chapter_range`：本候选对应的原著章节区间，如 "ch-3–ch-7"（必须在 ch-{lo}–ch-{hi} 内）',
        "- `story_units`：数组，引用 story-units 里的剧情单元标题（至少 1 条）",
        "- `screen_judgement`：screen_ready / needs_carrier / prose_only 及一句理由",
        "- `payoffs`：数组，本候选兑现的爽点/反转（至少 1 条）",
        "- `entering_knowledge`：开场观众已知前情",
        "- `promise_paid`：本候选兑现或回答的承诺",
        "- `exit_pressure`：集尾留下的抉择、险境或悬念",
        "- `inherited_facts`：数组，下集必须承接的事实",
        '- `carrier_change`（可选）：needs_carrier 时的具体改法',
        "",
        f"硬性要求：至少 1 行，至多 {max_rows} 行；所有章号必须在 ch-{lo}–ch-{hi} 范围内；"
        "覆盖本批全部章节，不要遗漏后面章节。",
        "",
        "## 分段局部摘要",
        _partials_text(partials),
    ])
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


def _append_fix(messages: List[dict], problems: List[str]) -> List[dict]:
    note = "\n\n## 上一稿没通过自检（必须逐条改正）\n" + "\n".join(
        f"- {p}" for p in problems
    )
    out = [dict(m) for m in messages]
    out[-1]["content"] = str(out[-1].get("content") or "") + note
    return out


# ---------- 计划与启动 ----------

def _int(body: dict, key: str) -> Optional[int]:
    raw = body.get(key)
    if raw is None or raw == "":
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        raise SourceBookError(400, f"{key} 必须是整数")


def plan(proj_dir: pathlib.Path, body: dict) -> dict:
    """确定这次汇总哪些已拆章节、怎么分段。"""
    src = scan.scan_source(proj_dir, with_chapters=True)
    if src.get("state") != "ready":
        raise SourceBookError(409, "项目里没有可汇总的原著（未导入或章节索引不可用）")
    done = [c for c in (src.get("chapters") or []) if c.get("done")]
    if not done:
        raise SourceBookError(409, "还没有已拆解的章节；先到「原著」页拆解至少几章，再生成全书汇总")

    start = _int(body, "from")
    end = _int(body, "to")
    if start is not None or end is not None:
        lo = start if start is not None else min(c["seq"] for c in done)
        hi = end if end is not None else max(c["seq"] for c in done)
        if hi < lo:
            raise SourceBookError(400, "to 不能小于 from")
        chosen = [c for c in done if lo <= c["seq"] <= hi]
        if not chosen:
            raise SourceBookError(409, f"第 {lo}–{hi} 章之间没有已拆解的章节")
        lo, hi = chosen[0]["seq"], chosen[-1]["seq"]
    else:
        chosen = done
        lo, hi = chosen[0]["seq"], chosen[-1]["seq"]

    chunk = _int(body, "chunk") or DEFAULT_CHUNK
    chunk = max(MIN_CHUNK, min(MAX_CHUNK, chunk))
    overwrite = body.get("overwrite") is True

    chosen = sorted(chosen, key=lambda c: c["seq"])
    chunks = []
    for i in range(0, len(chosen), chunk):
        group = chosen[i:i + chunk]
        chunks.append({
            "index": len(chunks) + 1,
            "from": group[0]["seq"],
            "to": group[-1]["seq"],
            "seqs": [c["seq"] for c in group],
            "path": f"{WORK_SUBDIR}/{PART_PREFIX}{group[0]['seq']}-{group[-1]['seq']}.md",
        })
    return {
        "from": lo,
        "to": hi,
        "chunk": chunk,
        "overwrite": overwrite,
        "chapters": len(chosen),
        "chunks": chunks,
    }


def _part_dir(proj_dir: pathlib.Path) -> pathlib.Path:
    return proj_dir / WORK_SUBDIR


def _load_extracts(proj_dir: pathlib.Path, seqs: List[int]) -> List[Tuple[int, str]]:
    ch_dir = proj_dir / SOURCE_DIR / scan.SOURCE_CHAPTERS_DIR
    out: List[Tuple[int, str]] = []
    for seq in seqs:
        p = ch_dir / f"ch-{seq}-extract.md"
        try:
            text = p.read_text(encoding="utf-8", errors="replace").strip()
        except OSError:
            continue
        if text:
            out.append((seq, text))
    return out


def start(pid: str, proj_dir: pathlib.Path, body: dict) -> dict:
    """开一轮后台全书汇总。同一项目同时只跑一轮。"""
    from .project import Project, project_dir
    from .workspace_scope import bind_job, current_workspace

    if proj_dir.resolve() != project_dir(pid) or not proj_dir.is_dir():
        raise FileNotFoundError("项目不存在")
    owner = current_workspace().owner
    worker = bind_job(_worker)
    key = _run_key(pid)
    with _runs_lock:
        if key in _runs:
            raise SourceBookError(409, "这个项目已经有一轮全书汇总在跑，先停止或等它跑完")
        planned = plan(proj_dir, body)
        stop_ev = threading.Event()
        _runs[key] = stop_ev
    try:
        skill = skills.load(BOOK_STAGE.skill)
        if skill is None:
            raise SourceBookError(500, f"技能 {BOOK_STAGE.skill} 未安装，无法汇总")
        proj = Project.load(pid)
        brief = dict(proj.meta.get("brief") or {})
        state = _default_state()
        state.update({
            "status": "running",
            "phase": "map",
            "from": planned["from"],
            "to": planned["to"],
            "chunk": planned["chunk"],
            "overwrite": planned["overwrite"],
            "model": config.model_for(BOOK_STAGE),
            "max_tokens": config.max_tokens_for(BOOK_STAGE),
            "started_at": _now(),
            "total_chunks": len(planned["chunks"]),
            "done_chapters": planned["chapters"],
            "chunks": [
                {"index": c["index"], "from": c["from"], "to": c["to"],
                 "count": len(c["seqs"]), "path": c["path"],
                 "status": "pending", "chars": 0}
                for c in planned["chunks"]
            ],
            "user_id": owner,
        })
        _save(proj_dir, state)
        threading.Thread(
            target=worker,
            args=(pid, proj_dir, planned, brief, stop_ev),
            daemon=True, name=f"source-book-{pid}",
        ).start()
    except Exception:
        with _runs_lock:
            if _runs.get(key) is stop_ev:
                _runs.pop(key, None)
        raise
    return status(pid, proj_dir)


def _call(messages: List[dict], pid: str, suffix: str,
          stop_ev: threading.Event) -> Tuple[str, bool, str]:
    """单次模型调用。返回 (text, aborted, error)。"""
    chunks: List[str] = []
    try:
        for delta in llm.stream(
            messages, stage=BOOK_STAGE,
            tag=llm.usage_tag(pid, BOOK_STAGE, suffix),
        ):
            if stop_ev.is_set():
                return "", True, ""
            chunks.append(delta)
    except llm.LLMError as e:
        return "".join(chunks), False, str(e)
    except Exception as e:  # noqa: BLE001
        return "".join(chunks), False, f"生成中断：{e}"
    text = _clean("".join(chunks))
    if llm.finish_reason() == "length":
        limit = config.max_tokens_for(BOOK_STAGE)
        return text, False, f"模型输出达到上限（{limit} tokens）被截断，这一份没有落盘"
    return text, False, ""


def _fail(pid: str, proj_dir: pathlib.Path, state: dict, message: str,
          notify_title: str) -> None:
    state.update({
        "status": "error", "message": message, "current": None,
        "finished_at": _now(),
    })
    _save(proj_dir, state)
    _notify(pid, state, "book_failed", notify_title, message, "error")


def _worker(pid: str, proj_dir: pathlib.Path, planned: dict, brief: dict,
            stop_ev: threading.Event) -> None:
    try:
        _run(pid, proj_dir, planned, brief, stop_ev)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        state = load_state(proj_dir)
        _fail(pid, proj_dir, state, f"全书汇总中断：{e}", "全书汇总中断")
    finally:
        with _runs_lock:
            _runs.pop(_run_key(pid), None)


def _run(pid: str, proj_dir: pathlib.Path, planned: dict, brief: dict,
         stop_ev: threading.Event) -> None:
    state = load_state(proj_dir)
    system = _system_prompt()
    part_dir = _part_dir(proj_dir)

    # ---- 1) map：逐段局部摘要（已有且合格的分段自动跳过，可断点续跑） ----
    partials: List[Tuple[int, int, str]] = []
    for i, chunk in enumerate(planned["chunks"]):
        if stop_ev.is_set():
            state.update({"status": "stopped", "message": "已停止，已完成的局部摘要保留",
                          "current": None, "finished_at": _now()})
            _save(proj_dir, state)
            return
        part_path = part_dir / f"{PART_PREFIX}{chunk['from']}-{chunk['to']}.md"
        entry = state["chunks"][i] if i < len(state["chunks"]) else None
        text = ""
        if part_path.is_file() and not planned["overwrite"]:
            try:
                cached = part_path.read_text(encoding="utf-8", errors="replace").strip()
            except OSError:
                cached = ""
            if cached and not check_partial(cached):
                text = cached
                if entry is not None:
                    entry.update({"status": "done", "chars": len(text), "cached": True})
                _save(proj_dir, state)
        if not text:
            state["phase"] = "map"
            state["current"] = {"phase": "map", "chunk": chunk["index"],
                                "from": chunk["from"], "to": chunk["to"], "chars": 0}
            if entry is not None:
                entry["status"] = "running"
            _save(proj_dir, state)
            items = _load_extracts(proj_dir, chunk["seqs"])
            if not items:
                _fail(pid, proj_dir, state,
                      f"ch-{chunk['from']}–ch-{chunk['to']} 读不到逐章提取文件", "全书汇总中断")
                return
            messages = build_chunk_messages(system, brief, items)
            problems: List[str] = []
            err = ""
            for attempt in (1, 2):
                text, aborted, err = _call(
                    messages, pid, f"map{chunk['index']}", stop_ev
                )
                if aborted:
                    state.update({"status": "stopped",
                                  "message": "已停止，正在生成的这一段没有落盘",
                                  "current": None, "finished_at": _now()})
                    _save(proj_dir, state)
                    return
                if err:
                    problems = [err]
                    break
                text = _clean(text)
                problems = check_partial(text)
                if not problems:
                    break
                messages = _append_fix(messages, problems)
            if err or problems:
                if entry is not None:
                    entry["status"] = "failed"
                msg = err or (
                    f"第 {chunk['index']} 段（ch-{chunk['from']}–ch-{chunk['to']}）"
                    f"格式自检未通过：{'；'.join(problems[:3])}"
                )
                _fail(pid, proj_dir, state, msg, "全书汇总失败：分段摘要有问题")
                return
            part_dir.mkdir(parents=True, exist_ok=True)
            _atomic_write(part_path, text.rstrip() + "\n")
            if entry is not None:
                entry.update({"status": "done", "chars": len(text), "cached": False})
            _save(proj_dir, state)
        partials.append((chunk["from"], chunk["to"], text))

    if stop_ev.is_set():
        state.update({"status": "stopped", "message": "已停止，已完成的局部摘要保留",
                      "current": None, "finished_at": _now()})
        _save(proj_dir, state)
        return

    lo, hi = planned["from"], planned["to"]

    # ---- 2) reduce A：四份文档 ----
    state.update({"phase": "docs",
                  "current": {"phase": "docs", "chars": 0}})
    _save(proj_dir, state)
    messages = build_docs_messages(system, brief, partials, lo, hi)
    docs: Dict[str, str] = {}
    problems: List[str] = []
    err = ""
    for attempt in (1, 2):
        text, aborted, err = _call(messages, pid, "docs", stop_ev)
        if aborted:
            state.update({"status": "stopped", "message": "已停止，正在生成的文档没有落盘",
                          "current": None, "finished_at": _now()})
            _save(proj_dir, state)
            return
        if err:
            break
        docs, problems = parse_doc_sections(text)
        if not problems:
            for name in DOC_PRODUCTS:
                issues = _DOC_CHECKS[name](docs.get(name, ""))
                if issues:
                    problems.extend(f"{name}: {x}" for x in issues)
        if not problems:
            break
        messages = _append_fix(messages, problems)
    if err or problems:
        _fail(pid, proj_dir, state,
              err or f"全书汇总文档自检未通过：{'；'.join(problems[:3])}",
              "全书汇总失败：文档自检未通过")
        return
    for name in DOC_PRODUCTS:
        _atomic_write(product_path(proj_dir, name), docs[name].rstrip() + "\n")

    if stop_ev.is_set():
        state.update({"status": "stopped", "message": "已停止（四份文档已写入）",
                      "current": None, "finished_at": _now()})
        _save(proj_dir, state)
        return

    # ---- 3) reduce B：分集候选 JSONL ----
    state.update({"phase": "jsonl", "current": {"phase": "jsonl", "chars": 0}})
    _save(proj_dir, state)
    messages = build_jsonl_messages(system, brief, partials, lo, hi)
    records: List[dict] = []
    problems = []
    err = ""
    for attempt in (1, 2):
        text, aborted, err = _call(messages, pid, "jsonl", stop_ev)
        if aborted:
            state.update({"status": "stopped", "message": "已停止，分集候选没有落盘",
                          "current": None, "finished_at": _now()})
            _save(proj_dir, state)
            return
        if err:
            break
        records, problems = check_candidates(text, lo, hi)
        if not problems:
            break
        messages = _append_fix(messages, problems)
    if err or problems:
        _fail(pid, proj_dir, state,
              err or f"分集候选自检未通过：{'；'.join(problems[:3])}",
              "全书汇总失败：分集候选自检未通过")
        return
    lines = []
    for rec in records:
        rec.setdefault("candidate_id", f"CAND-{len(lines) + 1:02d}")
        lines.append(json.dumps(rec, ensure_ascii=False))
    _atomic_write(product_path(proj_dir, CAND_PRODUCT), "\n".join(lines) + "\n")

    state.update({
        "status": "done",
        "phase": "done",
        "message": (
            f"全书汇总完成：覆盖 ch-{lo}–ch-{hi}，{len(partials)} 个分段，"
            f"分集候选 {len(records)} 条"
        ),
        "candidates": len(records),
        "current": None,
        "finished_at": _now(),
    })
    _save(proj_dir, state)
    _notify(pid, state, "book_done", "全书汇总完成", state["message"], "success")


# ---------- 状态查询（页面轮询） ----------

_PHASE_LABEL = {
    "map": "分段局部汇总",
    "docs": "合并全书文档",
    "jsonl": "切分集候选",
    "done": "完成",
    "": "",
}


def status(pid: str, proj_dir: pathlib.Path) -> dict:
    state = load_state(proj_dir)
    running = is_running(pid)
    if state["status"] == "running" and not running:
        state["status"] = "interrupted"
        state["message"] = "服务重启过，上一轮全书汇总中断了；点「生成全书汇总」会从已完成的分段继续"
        state["current"] = None
        state["finished_at"] = state.get("finished_at") or _now()
        first_time = not state.get("interrupt_notified")
        state["interrupt_notified"] = True
        try:
            _save(proj_dir, state)
        except OSError:
            pass
        if first_time:
            _notify(pid, state, "book_interrupted", "全书汇总被中断",
                    state["message"], "warning")
    chunks = state.get("chunks") or []
    done_chunks = sum(1 for c in chunks if isinstance(c, dict) and c.get("status") == "done")
    outputs = product_status(proj_dir)
    return {
        "running": running,
        "status": state["status"],
        "phase": state.get("phase") or "",
        "phase_label": _PHASE_LABEL.get(state.get("phase") or "", ""),
        "message": state["message"],
        "from": state["from"],
        "to": state["to"],
        "chunk": state.get("chunk"),
        "overwrite": state["overwrite"],
        "model": state["model"] or config.model_for(BOOK_STAGE),
        "max_tokens": state["max_tokens"] or config.max_tokens_for(BOOK_STAGE),
        "started_at": state["started_at"],
        "finished_at": state["finished_at"],
        "current": state.get("current"),
        "chunks": chunks[-60:],
        "total_chunks": state.get("total_chunks") or len(chunks),
        "done_chunks": done_chunks,
        "done_chapters": state.get("done_chapters") or 0,
        "candidates": state.get("candidates"),
        "outputs": outputs,
        "products": list(PRODUCTS),
        "progress": round(done_chunks / len(chunks), 4) if chunks else 0.0,
    }
