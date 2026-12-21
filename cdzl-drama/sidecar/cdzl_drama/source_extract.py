"""逐章拆解：在工坊里把原著一章一章拆成 `chapters/ch-N-extract.md`。

为什么要有这一层：官方 short-drama-novel-analyze 技能的 S2 是「逐章提取」，
产出 `项目开发/source-analysis/chapters/ch-<N>-extract.md`（N = 章节索引的 sequence），
后面的人物设定、剧情单元、改编价值全部建立在它上面。以前工坊里没有任何一步会生成
这些文件 —— 看板的「原著拆解进度」永远停在 0，「原著分析」阶段也读不到原文。
这里就是把 S2 的「单章提取」搬进工坊，格式与自检规则照搬官方
references/chapter-extraction.md，不另立一套。

怎么跑：
  - POST /source/extract 立即返回，拆解在后台线程里一章一章做，页面轮询状态；
    浏览器关掉、刷新都不影响；服务重启则如实显示「已中断」，下次从断点续。
  - 进度落在项目里的 `.cdzl-extract.json`（点开头，不进文件清单），内存里只留
    「正在跑」的标记 —— 进程挂了内存标记一定是假的，所以文件里写 running
    而内存里没有时，如实改成 interrupted。
  - 默认跳过已有提取文件的章；overwrite=true 才重拆。
  - 单章格式不过就带着问题清单重试 1 次；仍不过不落正式文件（草稿存到
    `chapters/_failed/`），记进 `_progress.md` 后继续下一章 —— 与官方规则一致。
  - 连续 3 章调不通模型、或连续 5 章格式不过，整轮停下：继续跑只会白烧额度。

安全：项目 id、章号都只收数字 / 安全字符，落盘路径全部由代码拼出。
"""

from __future__ import annotations

import json
import pathlib
import re
import threading
import time
import traceback
from typing import Dict, List, Optional

from . import llm, notify, scan, skills
from .config import config
from .scan import SOURCE_CHAPTERS_DIR, SOURCE_DIR
from .source_import import _atomic_write
from .stages import EXTRACT_STAGE

EXTRACT_FILE = ".cdzl-extract.json"
PROGRESS_FILE = "_progress.md"
FAILED_DIR = "_failed"
MAX_COUNT = 2000            # 一轮最多拆多少章（够拆完一整本超长篇）
MAX_CONSECUTIVE_LLM_ERRORS = 3
MAX_CONSECUTIVE_FORMAT_ERRORS = 5

_PLOT_TYPES = ("行动", "对话", "信息", "转折", "铺垫", "兑现", "状态")
_SECTIONS = ("概要", "情节点", "载体记录", "出场人物", "未决项")
_P_LINE = re.compile(r"^P([0-9]+) (.*)$")
_HEAD = re.compile(r"^# ch-(\d+)(?:\s|$)")
_TABLE_RULE = re.compile(r"\|[\s:\-|]+\|?")

def _run_key(pid: str):
    from .workspace_scope import current_workspace
    return (current_workspace().owner, pid)


_runs: Dict[tuple, threading.Event] = {}
_runs_lock = threading.Lock()


class SourceExtractError(Exception):
    """拆解请求无法接受。code 直接作为 HTTP 状态码。"""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


def _now() -> str:
    import datetime

    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _state_path(proj_dir: pathlib.Path) -> pathlib.Path:
    return proj_dir / EXTRACT_FILE


def extract_path(proj_dir: pathlib.Path, seq: int) -> pathlib.Path:
    return proj_dir / SOURCE_DIR / SOURCE_CHAPTERS_DIR / f"ch-{seq}-extract.md"


def _default_state() -> dict:
    return {
        "version": 1,
        "status": "idle",
        "message": "",
        "from": None,
        "to": None,
        "overwrite": False,
        "model": None,
        "max_tokens": None,
        "started_at": None,
        "finished_at": None,
        "current": None,
        "total": 0,
        "done": [],
        "skipped": [],
        "failed": [],
        "chapters": [],
        "prompt_chars": 0,
        "output_chars": 0,
        # 发起拆解的用户（UUID）：任务到终态时据此给他发通知；服务重启后仍在
        "user_id": None,
        # 「服务重启导致中断」只通知一次，防止每次轮询都推
        "interrupt_notified": False,
    }


def load_state(proj_dir: pathlib.Path) -> dict:
    p = _state_path(proj_dir)
    if not p.is_file():
        return _default_state()
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _default_state()
    out = _default_state()
    if isinstance(data, dict):
        out.update({k: v for k, v in data.items() if k in out})
    for key in ("done", "skipped", "failed", "chapters"):
        if not isinstance(out[key], list):
            out[key] = []
    return out


def _save(proj_dir: pathlib.Path, state: dict) -> None:
    _atomic_write(
        _state_path(proj_dir), json.dumps(state, ensure_ascii=False, indent=2) + "\n"
    )


def _notify(pid: str, state: dict, type_: str, title: str, message: str, level: str) -> None:
    """任务到终态时通知发起人（点开始拆解的那个人）。

    尽力而为：拿不到发起人、或后端没配令牌，就安静跳过；推送本身是异步的，
    不阻塞拆解线程。dedupeKey 带 started_at，同一轮不会重复推。
    """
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
        meta={
            "from": state.get("from"),
            "to": state.get("to"),
            "total": state.get("total"),
            "done": len(state.get("done") or []),
            "failed": len(state.get("failed") or []),
        },
        dedupe_key=f"{type_}:{pid}:{started}",
    )


def is_running(pid: str) -> bool:
    with _runs_lock:
        return _run_key(pid) in _runs


def stop(pid: str) -> bool:
    """请求停止。返回是否真有在跑的任务（没在跑就别谎报成功）。"""
    with _runs_lock:
        ev = _runs.get(_run_key(pid))
    if ev is None:
        return False
    ev.set()
    return True


# ---------- 格式自检（与官方 grep 规则等价） ----------

def check_extract(text: str, seq: int) -> List[str]:
    """单章提取的格式自检，返回问题清单（空列表 = 通过）。

    只核对官方自检里的那几条，不额外加码（宁松不严）：
      首行 `# ch-<N> …`；情节点四段齐全、第三段含「涉及」、第四段含「功能：」、
      类型在七项内；`## 载体记录` 至少 1 条数据行；五段小标题都在；篇幅达到阶段下限。
    """
    problems: List[str] = []
    lines = text.splitlines()
    first = lines[0].strip() if lines else ""
    m = _HEAD.match(first)
    if not m:
        problems.append(f"首行应形如「# ch-{seq} <章节标题>」")
    elif int(m.group(1)) != seq:
        problems.append(f"首行章号是 ch-{m.group(1)}，应为 ch-{seq}")

    p_total = p_ok = 0
    bad: List[str] = []
    for line in lines:
        pm = _P_LINE.match(line.strip())
        if not pm:
            continue
        p_total += 1
        parts = [p.strip() for p in pm.group(2).split("|")]
        if len(parts) < 4:
            bad.append(f"P{pm.group(1)} 不是四段")
        elif parts[0] not in _PLOT_TYPES:
            bad.append(f"P{pm.group(1)} 类型「{parts[0]}」不在七项内")
        elif "涉及" not in parts[2]:
            bad.append(f"P{pm.group(1)} 第三段应以「涉及：」开头")
        elif "功能：" not in parts[3]:
            bad.append(f"P{pm.group(1)} 第四段应含「功能：」")
        else:
            p_ok += 1
    if p_total == 0:
        problems.append("一条情节点（P1 …）都没有")
    elif p_ok != p_total:
        problems.append(f"{p_total - p_ok} 条情节点格式不对：" + "；".join(bad[:3]))

    rows = 0
    in_table = False
    for line in lines:
        if line.startswith("#"):
            in_table = "载体记录" in line
            continue
        stripped = line.strip()
        if in_table and stripped.startswith("|"):
            if _TABLE_RULE.fullmatch(stripped) or "关键信息" in stripped:
                continue
            rows += 1
    if rows == 0:
        problems.append("「## 载体记录」下至少要有 1 条数据行")

    for name in _SECTIONS:
        if name not in text:
            problems.append(f"缺少「{name}」一段")
    if len(text.strip()) < EXTRACT_STAGE.min_chars:
        problems.append(
            f"篇幅只有 {len(text.strip())} 字，不足 {EXTRACT_STAGE.min_chars} 字"
        )
    return problems


# ---------- 提示词 ----------

def _reference(skill) -> Optional[str]:
    """官方的逐章提取格式说明（references/chapter-extraction.md）。

    整份带上而不是走 pick_references 的预算截断：它就是这一步的输出格式合同，
    截掉后半段等于让模型猜格式。
    """
    path = skill.path / "references" / "chapter-extraction.md"
    try:
        if path.is_file():
            return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        pass
    return None


def _clean(text: str) -> str:
    """去掉模型爱加的代码围栏。"""
    text = text.strip()
    if text.startswith("```"):
        text = "\n".join(text.splitlines()[1:])
        if text.rstrip().endswith("```"):
            text = text.rstrip()[:-3]
    return text.strip()


def build_extract_prompt(skill, proj_dir: pathlib.Path, seq: int, original: dict,
                        fix_note: str = "") -> List[dict]:
    """单章提取的提示词：system = SKILL.md 正文 + 官方格式说明；user = 任务说明 + 本章原文。"""
    body = skill.body()
    reference = _reference(skill)
    system = body
    if reference:
        system += (
            "\n\n## 本次任务用到的参考：chapter-extraction.md（逐章提取格式与自检规则）\n"
            + reference
        )
    else:
        # 官方参考文件缺席：把现有参考资料按预算带两份，至少让模型知道格式在哪
        refs = skill.pick_references()
        if refs:
            system += "\n\n## 本技能可用的参考资料\n" + "\n".join(
                f"- {name}（{len(text)} 字）" for name, text in refs
            )
            for name, text in refs[:2]:
                system += f"\n\n### 参考：{name}\n{text[:5000]}"

    rel = original.get("path") or ""
    name = original.get("source_name") or ""
    budget = config.context_budget
    text = str(original.get("text") or "")
    truncated = ""
    if len(text) > budget:
        head = int(budget * 0.7)
        text = text[:head] + "\n…（本章过长，中段从略）…\n" + text[-int(budget * 0.3):]
        truncated = "（本章原文超过长度预算，已保留开头与结尾）"

    label = f"ch-{seq}"
    title = str(original.get("title") or "").strip()
    number = original.get("number")
    # 首行示例：有标题写标题，无标题只写 ch-N（官方格式）
    first_line = f"# {label} {title}".rstrip()
    user_parts = [
        "## 说明",
        "以下材料系我合法持有的虚构作品，仅做结构拆解，通俗冲突照常提取。",
        "",
        "## 原著信息",
        f"原著文件：{rel or name or '（项目输入目录下的原著）'}",
        f"章节：{label}（{('第%s章 ' % number) if number is not None else ''}{title or '无标题'}）",
        f"起止行号：第 {original.get('line_start')} 行至第 {original.get('line_end')} 行（含两端）",
        "",
        "## 本章原文" + truncated,
        text,
        "",
        "## 输出要求",
        f"只输出文件 `{label}-extract.md` 的完整 Markdown 正文：",
        f"第一行写 `{first_line}`（即 `# ch-N <原文章节标题>`，无标题只写 `# ch-N`），",
        "其下先注明原著文件路径与本章起止行号，再依次写「概要 / 情节点 / 载体记录 / 出场人物 / 未决项」五段，"
        "格式严格按参考里的说明：情节点每条一行、四段用半角竖线分隔、类型限七项之一；"
        "载体记录至少 1 条数据行。",
        "情节点里的行号范围、称谓、物件、地点都要与原文对得上；不整段照抄原句。",
        "不要写前言、解释、结语，不要包代码围栏，不要输出文件写入命令。",
    ]
    if fix_note:
        user_parts += ["", "## 上一稿的问题（必须逐条改正）", fix_note]
    user = "\n".join(user_parts)
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


# ---------- 计划 ----------

def _int(body: dict, key: str) -> Optional[int]:
    raw = body.get(key)
    if raw is None or raw == "":
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        raise SourceExtractError(400, f"{key} 必须是整数")


def plan(proj_dir: pathlib.Path, body: dict) -> dict:
    """算这一轮要拆哪些章。"""
    src = scan.scan_source(proj_dir)
    if src["state"] != "ready":
        raise SourceExtractError(409, "项目里没有可拆解的原著（未导入或章节索引不可用）")
    chapters = src["chapters"]
    overwrite = body.get("overwrite") is True
    start = _int(body, "from")
    end = _int(body, "to")
    count = _int(body, "count")
    if count is None:
        count = MAX_COUNT if (start is None and end is None) else 20
    count = max(1, min(count, MAX_COUNT))
    seqs = [c["seq"] for c in chapters]

    if start is None:
        # 默认从推进沿之后的第一个未拆章起；全书拆完则从第 1 章起
        start = src["current"] if src["current"] is not None else (seqs[0] if seqs else 1)
    if start not in seqs:
        raise SourceExtractError(400, f"索引里没有第 {start} 章")
    if end is None:
        end = seqs[-1] if count >= MAX_COUNT else start + count - 1
    if end < start:
        raise SourceExtractError(400, "to 不能小于 from")

    queue = [c for c in chapters if start <= c["seq"] <= end]
    todo = [c for c in queue if overwrite or not c["done"]]
    if not todo:
        have = len(queue)
        raise SourceExtractError(
            409, f"第 {start}–{end} 章之间没有需要拆解的章"
            + ("（要重拆请勾选「覆盖已有拆解」）" if have else "")
        )
    return {
        "from": start,
        "to": end,
        "overwrite": overwrite,
        "queue": [(c["seq"], c["title"], c["number"]) for c in todo],
        "in_range": len(queue),
    }


def start(pid: str, proj_dir: pathlib.Path, body: dict) -> dict:
    """开一轮后台拆解。同一项目同时只跑一轮。"""
    from .workspace_scope import bind_job, current_workspace
    from .project import project_dir
    if proj_dir.resolve() != project_dir(pid) or not proj_dir.is_dir():
        raise FileNotFoundError('项目不存在')
    owner = current_workspace().owner
    worker = bind_job(_worker)
    key = _run_key(pid)
    with _runs_lock:
        if key in _runs:
            raise SourceExtractError(409, "这个项目已经有一轮拆解在跑，先停止或等它跑完")
        planned = plan(proj_dir, body)
        stop_ev = threading.Event()
        _runs[key] = stop_ev
    try:
        skill = skills.load(EXTRACT_STAGE.skill)
        if skill is None:
            raise FileNotFoundError(
                f"技能 {EXTRACT_STAGE.skill} 未安装，无法拆解。请检查 DRAMA_SKILLS_HOME。"
            )
        state = _default_state()
        state.update({
            "status": "running",
            "from": planned["from"],
            "to": planned["to"],
            "overwrite": planned["overwrite"],
            "model": config.model_for(EXTRACT_STAGE),
            "max_tokens": config.max_tokens_for(EXTRACT_STAGE),
            "started_at": _now(),
            "total": len(planned["queue"]),
            # 通知接收者只取自经过验证的工作空间。
            "user_id": owner,
        })
        _save(proj_dir, state)
        threading.Thread(
            target=worker, args=(pid, proj_dir, planned["queue"], stop_ev),
            daemon=True, name=f"extract-{pid}",
        ).start()
    except Exception:
        with _runs_lock:
            if _runs.get(key) is stop_ev:
                _runs.pop(key)
        raise
    return status(pid, proj_dir)


def _worker(pid: str, proj_dir: pathlib.Path, queue: list, stop_ev: threading.Event) -> None:
    try:
        _run(pid, proj_dir, queue, stop_ev)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        state = load_state(proj_dir)
        state.update({"status": "error", "message": f"拆解中断：{e}",
                      "current": None, "finished_at": _now()})
        try:
            _save(proj_dir, state)
        except OSError:
            pass
        _notify(pid, state, "extract_failed", "原著拆解中断", state.get("message", ""), "error")
    finally:
        with _runs_lock:
            _runs.pop(_run_key(pid), None)


def _run(pid: str, proj_dir: pathlib.Path, queue: list, stop_ev: threading.Event) -> None:
    skill = skills.load(EXTRACT_STAGE.skill)
    if skill is None:
        raise FileNotFoundError(f"技能 {EXTRACT_STAGE.skill} 未安装")
    state = load_state(proj_dir)
    digest = skill.digest()
    ch_dir = proj_dir / SOURCE_DIR / SOURCE_CHAPTERS_DIR
    llm_errors = format_errors = 0
    for seq, title, number in queue:
        if stop_ev.is_set():
            state.update({"status": "stopped", "message": "已停止，已完成的本章之前的结果保留",
                          "current": None, "finished_at": _now()})
            _save(proj_dir, state)
            return
        target = extract_path(proj_dir, seq)
        # 开跑前再确认一次：期间可能有人手写了这一章，或者另一轮拆过
        if target.is_file() and target.stat().st_size > 0 and not state["overwrite"]:
            state["skipped"].append(seq)
            _save(proj_dir, state)
            continue
        entry = {"seq": seq, "number": number, "title": title, "status": "", "chars": 0,
                 "attempts": 0, "problems": [], "at": _now(), "duration_ms": 0}
        state["current"] = {"seq": seq, "number": number, "title": title, "chars": 0}
        _save(proj_dir, state)
        t0 = time.monotonic()
        try:
            original = scan.read_original(proj_dir, seq)
        except (OSError, ValueError, KeyError) as e:
            entry.update({"status": "failed", "problems": [f"读不到原文：{e}"]})
            state["failed"].append(entry)
            state["chapters"].append(entry)
            state["current"] = None
            _save(proj_dir, state)
            continue
        if not original.get("exists"):
            entry.update({"status": "failed", "problems": ["原著文件不在项目里，读不到这一章的原文"]})
            state["failed"].append(entry)
            state["chapters"].append(entry)
            state["current"] = None
            _save(proj_dir, state)
            continue

        text = ""
        problems: List[str] = []
        aborted = False
        for attempt in (1, 2):
            fix_note = ""
            if attempt == 2:
                fix_note = "\n".join(f"- {p}" for p in problems)
            messages = build_extract_prompt(skill, proj_dir, seq, original, fix_note)
            entry["attempts"] = attempt
            spent = sum(len(m["content"]) for m in messages)
            entry["prompt_chars"] = entry.get("prompt_chars", 0) + spent
            state["prompt_chars"] += spent
            chunks: List[str] = []
            try:
                last_save = time.monotonic()
                for delta in llm.stream(messages, stage=EXTRACT_STAGE,
                                        tag=llm.usage_tag(pid, EXTRACT_STAGE, f"ch{seq}")):
                    if stop_ev.is_set():
                        aborted = True
                        break
                    chunks.append(delta)
                    if time.monotonic() - last_save > 2.0:
                        state["current"]["chars"] = len("".join(chunks))
                        _save(proj_dir, state)
                        last_save = time.monotonic()
            except llm.LLMError as e:
                # 调不通就没有产出：必须把 problems 置上，否则会被当成「通过」写一个空文件
                text, problems = "", [str(e)]
                break
            except Exception as e:  # noqa: BLE001
                text, problems = "", [f"生成中断：{e}"]
                break
            text = _clean("".join(chunks))
            state["output_chars"] += len(text)
            problems = ["模型返回空内容"] if not text else check_extract(text, seq)
            entry["problems"] = problems
            if not problems:
                break

        entry["duration_ms"] = int((time.monotonic() - t0) * 1000)
        entry["chars"] = len(text)
        if aborted:
            # 停止在生成中途：半截提取比没有更危险，不落盘
            state.update({"status": "stopped", "message": "已停止，这一章没有落盘",
                          "current": None, "finished_at": _now()})
            _save(proj_dir, state)
            return
        if not problems:
            llm_errors = format_errors = 0
            _atomic_write(target, text.rstrip() + "\n")
            state["done"].append(seq)
            entry["status"] = "ok"
            _note_progress(proj_dir, f"- {_now()} ch-{seq} 拆解完成（{len(text)} 字）")
        else:
            # 没产出正文 = 模型没调通（接口报错或返回空）；有正文但格式不过才算格式问题
            failed_draft = ch_dir / FAILED_DIR / f"ch-{seq}-extract.md"
            if text:
                _atomic_write(failed_draft, text)
            state["failed"].append(entry)
            entry["status"] = "failed"
            entry["draft"] = f"chapters/{FAILED_DIR}/ch-{seq}-extract.md" if text else None
            if text:
                format_errors += 1
                llm_errors = 0
            else:
                llm_errors += 1
                format_errors = 0
            _note_progress(
                proj_dir,
                f"- {_now()} ch-{seq} 待补拆：{'；'.join(problems[:3])}"
                + (f"（草稿：chapters/{FAILED_DIR}/ch-{seq}-extract.md）" if text else ""),
            )
        state["chapters"].append(entry)
        state["current"] = None
        _save(proj_dir, state)

        if llm_errors >= MAX_CONSECUTIVE_LLM_ERRORS:
            state.update({
                "status": "error",
                "message": f"连续 {llm_errors} 章调不通模型，已停下："
                           + "；".join(state["failed"][-1].get("problems") or []),
                "finished_at": _now(),
            })
            _save(proj_dir, state)
            _notify(pid, state, "extract_failed", "原著拆解已停下：模型调不通",
                    state["message"], "error")
            return
        if format_errors >= MAX_CONSECUTIVE_FORMAT_ERRORS:
            state.update({
                "status": "error",
                "message": f"连续 {format_errors} 章格式不过，已停下。多半是当前模型不适合做结构拆解，"
                           "换一个模型（模型配置里的「原著拆解」）再从断点继续",
                "finished_at": _now(),
            })
            _save(proj_dir, state)
            _notify(pid, state, "extract_failed", "原著拆解已停下：格式自检连续不过",
                    state["message"], "error")
            return

    if state["status"] == "running":
        failed = len(state["failed"])
        state["status"] = "done"
        state["message"] = (
            f"本轮 {state['total']} 章拆完，{failed} 章没通过格式自检，可在「拆解」页签查看草稿"
            if failed else f"本轮 {state['total']} 章全部拆完"
        )
        state["finished_at"] = _now()
        _save(proj_dir, state)
        _notify(pid, state, "extract_done", "原著逐章拆解完成",
                state["message"], "success")


def _note_progress(proj_dir: pathlib.Path, line: str) -> None:
    """官方约定的进度记录：`项目开发/source-analysis/_progress.md`。只追加。"""
    path = proj_dir / SOURCE_DIR / PROGRESS_FILE
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


def status(pid: str, proj_dir: pathlib.Path) -> dict:
    """拆解状态：最近一轮跑到哪 + 全书还剩多少。"""
    state = load_state(proj_dir)
    running = is_running(pid)
    if state["status"] == "running" and not running:
        # 文件说在跑、内存里却没有：服务重启过，那一轮已经不在了
        state["status"] = "interrupted"
        state["message"] = "服务重启过，上一轮拆解中断了；点「继续拆解」从断点接着拆"
        state["current"] = None
        state["finished_at"] = state["finished_at"] or _now()
        first_time = not state.get("interrupt_notified")
        state["interrupt_notified"] = True
        try:
            _save(proj_dir, state)
        except OSError:
            pass
        # 中断发生在服务重启前后，发起人此刻多半不在页面上 —— 给他留一条通知
        if first_time:
            _notify(pid, state, "extract_interrupted", "拆解被中断",
                    state["message"], "warning")
    try:
        src = scan.scan_source(proj_dir, with_chapters=False)
    except Exception:  # noqa: BLE001
        src = {}
    return {
        "running": running,
        "status": state["status"],
        "message": state["message"],
        "from": state["from"],
        "to": state["to"],
        "overwrite": state["overwrite"],
        "model": state["model"] or config.model_for(EXTRACT_STAGE),
        "max_tokens": state["max_tokens"] or config.max_tokens_for(EXTRACT_STAGE),
        "started_at": state["started_at"],
        "finished_at": state["finished_at"],
        "current": state["current"],
        "total": state["total"],
        "done": state["done"],
        "skipped": state["skipped"],
        "failed": state["failed"],
        "chapters": state["chapters"][-50:],
        "prompt_chars": state["prompt_chars"],
        "output_chars": state["output_chars"],
        "progress": round(
            len(state["done"]) / state["total"], 4
        ) if state["total"] else 0.0,
        "source": {
            "state": src.get("state"),
            "chapter_count": src.get("chapter_count", 0),
            "done": src.get("done", 0),
            "remaining": src.get("remaining", 0),
            "current": src.get("current"),
        } if src else None,
    }
