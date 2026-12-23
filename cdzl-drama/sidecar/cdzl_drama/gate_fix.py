"""门禁未通过时的「让 AI 修复」：问题单 + 当前全文 → 修正稿 → 重跑门禁。

一键跑本集 / 只跑门禁卡在门禁时，用户不是导演：除了告诉他哪条规则没过，
还要能一键把问题交回模型修。最多修两轮（每轮都用最新问题单 + 最新稿），
如实返回最终门禁结果：没过就是没过，不谎报通过，也不替用户决定是否再试。

修复要把整篇文档重新输出，所以输出预算按文本长度给足；模型输出撞上限
被截断时不写回（原稿保持不动）并明确报错，绝不把半截稿覆盖进去。

写回走 Project.write_doc：覆盖前自动快照旧稿（版本历史可回滚）。
"""

from dataclasses import replace
from typing import List

from . import llm, pipeline
from .config import config
from .project import (
    Project,
    build_prompt,
    is_skeleton_text,
    load_skill_for,
    strip_copyable_intruders,
)
from .stages import Stage

# 修复是重写整篇文档：输出预算下限按阶段建议，按原文长度补足，封顶防失控。
_FIX_MAX_OUTPUT = 16384
# 第一轮修完仍不过门禁，自动带新问题单再修一轮（每轮覆盖前都会快照）。
_FIX_ROUNDS = 2


class GateFixError(RuntimeError):
    """门禁修复的前置条件不满足（不是模型/网络错误，按 400 返回）。"""


def _blockers(gate: dict, stage: Stage) -> List[dict]:
    """本阶段必须改的问题单；老项目没结构化问题单时退回纯文本 reasons。"""
    blocked = [
        i for i in (gate.get("issues") or [])
        if isinstance(i, dict) and i.get("level") == "blocker"
        and i.get("stage") == stage.id
    ]
    if blocked:
        return blocked
    return [
        {"id": f"ISSUE-{n}", "ref": "", "doc": stage.doc,
         "message": str(r), "fix": ""}
        for n, r in enumerate(gate.get("reasons") or [], 1)
    ]


def _issue_text(blockers: List[dict]) -> str:
    lines = []
    for it in blockers:
        head = f"- [{it.get('id') or 'ISSUE'}]"
        if it.get("ref"):
            head += f" {it['ref']}"
        if it.get("doc"):
            head += f"（{it['doc']}）"
        line = f"{head} {it.get('message') or ''}".rstrip()
        if it.get("fix"):
            line += f"　改法：{it['fix']}"
        lines.append(line)
    return "\n".join(lines)


def build_fix_messages(
    stage: Stage, skill, proj: Project, episode: str,
    before: str, blockers: List[dict], instruction: str = "",
) -> List[dict]:
    """修复提示词：技能规范（格式基准）+ 问题单（要解决什么）+ 当前全文（要改什么）。"""
    skill_body = skill.body()
    if len(skill_body) > 12000:
        skill_body = skill_body[:12000] + "\n…（技能正文过长已截断，以问题单为准）"
    system = (
        f"你是短剧工坊的文档修复助手。现在要修的是「{stage.name}」的产出文件 `{stage.doc}`。\n"
        "门禁脚本按下面的技能规范做确定性检查，未通过项列在用户消息里。\n"
        "请直接输出修复后的完整文档全文：\n"
        "- 保留原文中已经正确的内容、结构与条目，只针对问题清单逐条修正；\n"
        "- 有定位（ref / 条目 ID）的问题改对应条目，结构类问题按改法补齐；\n"
        "- 问题单要求增删镜头、补条目或调整总时长时，必须按技能规范真正重新规划并写全每一条，"
        "不要只改个别数字交差；\n"
        "- 如果原文有截断迹象（例如最后一条只写了半句、缺首帧提示词正文或结尾），按技能规范补完整；\n"
        "- 不要删减与问题无关的原有内容；\n"
        "- 只输出文档正文本身，不要解释、不要道歉、不要用 ``` 代码围栏包起来。\n"
        "\n【格式硬约束（官方 checker 只认这一种）】\n"
        "- `### 可复制提示词` / `### 首帧提示词` / `### 尾帧提示词` 小节里只允许顶格以 `>` 开头的引用行；\n"
        "- 小节内不得出现 `---` 分隔线、编号、列表、备注、路径等任何不以 `>` 开头的行；\n"
        "- 分隔线只能放到下一个 `##`/`###` 标题之前，或直接删掉，绝不能留在这些 `###` 小节内。\n"
        "\n【本阶段技能规范】\n" + skill_body
    )
    parts = [
        "【门禁未通过的问题（必须全部解决）】",
        _issue_text(blockers),
        "逐条核对并解决以上问题；问题里点名「小节内有不以 `>` 开头的行」的，"
        "必须把这些行（常见是 `---` 分隔线）从对应 `###` 小节删掉或移到下一个标题之前。"
        "若问题单要求增删镜头或调整总时长，按问题单与技能规范把整份文档重新规划后完整输出。",
    ]
    target = None
    if proj is not None:
        try:
            target = proj.target_seconds()
        except Exception:  # noqa: BLE001
            target = None
    if target:
        lo, hi = round(target * 0.9, 1), round(target * 1.1, 1)
        parts.append(f"【单集目标时长】{target:g}s（镜头/条目时长合计必须落在 {lo:g}–{hi:g}s 之间）")
    parts += [
        "",
        f"【当前《{stage.doc}》全文】",
        before,
    ]
    if (instruction or "").strip():
        parts += ["", "【用户补充要求】", instruction.strip()]
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": "\n".join(parts)},
    ]


def _ask(messages: List[dict], stage: Stage, tag: str, before_chars: int) -> str:
    """调模型重写全文：输出预算按文本长度给足，撞上限被截断则不返回半截稿。"""
    budget = min(
        _FIX_MAX_OUTPUT,
        max(config.max_tokens_for(stage), int(before_chars) + 2048),
    )
    text = pipeline._clean(llm.complete(
        messages, stage=replace(stage, max_tokens=budget), tag=tag,
    ))
    if llm.finish_reason() == "length":
        raise llm.LLMError(
            f"AI 输出达到上限（{budget} tokens）被截断，文档未写入、原稿保持不变；请重试一次"
        )
    return text


def _result(stage: Stage, episode: str, gate: dict, text: str, cleaned: int, ok: bool) -> dict:
    return {
        "ok": ok,
        "already": False,
        "fixed": ok,
        "stage": stage.id, "name": stage.name, "doc": stage.doc, "ep": episode,
        "chars": len(text),
        "reasons": (gate.get("reasons") or [])[:8] if not ok else [],
        "issues": [
            i for i in (gate.get("issues") or [])
            if isinstance(i, dict) and i.get("stage") == stage.id
        ][:20],
        "warnings": (gate.get("warnings") or [])[:10],
        "blocked_by": (gate.get("blocked_by") or [])[:8],
        "missing": gate.get("missing") or [],
        "official": gate.get("official"),
        "cleaned": cleaned,
        "at": pipeline._now(),
    }


def fix(proj: Project, stage: Stage, episode: str, instruction: str = "") -> dict:
    """让模型按门禁问题单修（最多两轮）；覆盖前自动快照，改完立刻重跑门禁。"""
    before_raw = proj.read_doc(stage, episode)
    before = "" if is_skeleton_text(before_raw) else before_raw
    gate = proj.gate(stage, episode)
    if gate.get("ok") and before:
        return {
            "ok": True, "already": True, "fixed": False,
            "stage": stage.id, "name": stage.name, "doc": stage.doc, "ep": episode,
            "chars": len(before), "reasons": [],
            "issues": [
                i for i in (gate.get("issues") or [])
                if isinstance(i, dict) and i.get("stage") == stage.id
            ][:20],
            "warnings": gate.get("warnings") or [],
            "blocked_by": gate.get("blocked_by") or [],
            "missing": gate.get("missing") or [],
            "cleaned": 0,
        }

    cleaned = 0
    if before:
        # 先做确定性格式清理：可复制提示词小节内混入的 `---`、备注等非 `>` 行
        # 官方 checker 必然判不过，清完若门禁直接通过就不必再调模型。
        before, removed = strip_copyable_intruders(before)
        cleaned += removed
        if removed:
            proj.write_doc(stage, episode, before)
            gate = proj.gate(stage, episode)
            if gate.get("ok"):
                pipeline.after_stage_pass(proj, stage, episode)
                return _result(stage, episode, gate, before, cleaned, ok=True)

    skill = load_skill_for(stage)
    pid = proj.meta.get("id", "")
    tag = llm.usage_tag(pid, stage, episode)

    if not before:
        # 文档还是空的：没东西可修，直接按本阶段技能生成一版
        if not proj.can_run(stage, episode):
            reason = proj.block_reason(stage, episode) or (
                f"「{stage.name}」还没解锁：需要先通过上游阶段"
            )
            raise GateFixError(reason)
        messages, _inject = build_prompt(stage, skill, proj, episode, instruction)
        text = _ask(messages, stage, tag, 0)
        text, removed = strip_copyable_intruders(text)
        cleaned += removed
        if not text:
            raise llm.LLMError("模型返回空内容：可以调大本阶段的 max_tokens，或重试一次")
        proj.write_doc(stage, episode, text)
        gate = proj.gate(stage, episode)
        if gate.get("ok"):
            pipeline.after_stage_pass(proj, stage, episode)
            return _result(stage, episode, gate, text, cleaned, ok=True)
        before = text  # 生成版没过门禁：接着走修复轮次

    for _round in range(_FIX_ROUNDS):
        blockers = _blockers(gate, stage)
        messages = build_fix_messages(stage, skill, proj, episode, before, blockers, instruction)
        text = _ask(messages, stage, tag, len(before))
        # 模型仍可能把小节内的分隔线写回来：写回前同样清掉，再让真实门禁判定
        text, removed = strip_copyable_intruders(text)
        cleaned += removed
        if not text:
            raise llm.LLMError("模型返回空内容：可以调大本阶段的 max_tokens，或重试一次")
        proj.write_doc(stage, episode, text)
        gate = proj.gate(stage, episode)
        if gate.get("ok"):
            pipeline.after_stage_pass(proj, stage, episode)
            return _result(stage, episode, gate, text, cleaned, ok=True)
        before = text

    return _result(stage, episode, gate, before, cleaned, ok=False)
