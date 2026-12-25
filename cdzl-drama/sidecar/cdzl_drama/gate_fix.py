"""门禁未通过时的「让 AI 修复」：问题单 + 当前全文 → 修正稿 → 重跑门禁。

一键跑本集 / 只跑门禁卡在门禁时，用户不是导演：除了告诉他哪条规则没过，
还要能一键把问题交回模型修。最多修两轮（每轮都用最新问题单 + 最新稿），
如实返回最终门禁结果：没过就是没过，不谎报通过，也不替用户决定是否再试。

修复要把整篇文档重新输出，所以输出预算按文本长度给足；模型输出撞上限
被截断时不写回（原稿保持不动）并明确报错，绝不把半截稿覆盖进去。

写回走 Project.write_doc：覆盖前自动快照旧稿（版本历史可回滚）。
"""

import threading
from dataclasses import replace
from typing import Callable, List, Optional

from . import cloud_upgrade, llm, pipeline
from .config import config
from .project import (
    Project,
    align_video_durations,
    build_prompt,
    fix_durations,
    is_skeleton_text,
    load_skill_for,
    resolve_pending_refs_to_text2video,
    strip_copyable_intruders,
    strip_empty_unshot,
)
from .stages import BY_ID, Stage

# 修复是重写整篇文档：输出预算下限按阶段建议，按原文长度补足，封顶防失控。
_FIX_MAX_OUTPUT = 16384
# 第一轮修完仍不过门禁，自动带新问题单再修一轮（每轮覆盖前都会快照）。
_FIX_ROUNDS = 2


class GateFixError(RuntimeError):
    """门禁修复的前置条件不满足（不是模型/网络错误，按 400 返回）。"""


# 门禁修复互斥锁：按 (项目, 集) 粒度，进程内全局共享。
# 服务端是多线程 HTTP server，不加锁时两次点击会并发重写同一篇文档互相覆盖。
_fix_lock_guard = threading.Lock()
_fix_locks = set()


def _fix_key(pid: str, episode: str) -> tuple:
    return (str(pid or ""), str(episode or "").upper())


def try_begin_fix(pid: str, episode: str) -> bool:
    """尝试占用该集的修复锁；已有修复在跑时返回 False（纯内存操作，不依赖请求上下文）。

    与流水线的互斥由 HTTP 路由层在调用前检查 pipeline.busy 保证。
    """
    key = _fix_key(pid, episode)
    with _fix_lock_guard:
        if key in _fix_locks:
            return False
        _fix_locks.add(key)
        return True


def end_fix(pid: str, episode: str) -> None:
    key = _fix_key(pid, episode)
    with _fix_lock_guard:
        _fix_locks.discard(key)


def is_fixing(pid: str, episode: str = "") -> bool:
    with _fix_lock_guard:
        if episode:
            return _fix_key(pid, episode) in _fix_locks
        return any(k[0] == str(pid or "") for k in _fix_locks)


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


def _autofix(text: str, stage: Stage, target: Optional[float], storyboard_text: str = "") -> tuple:
    """确定性修复：清可复制提示词小节侵入行；清「未拍场次：无」；分镜时长吸附档位并凑目标；视频提示词时长对齐分镜。"""
    text, removed = strip_copyable_intruders(text)
    adjusted = False
    if stage.id == "storyboard":
        text, n_unshot = strip_empty_unshot(text)
        removed += n_unshot
        text, adjusted = fix_durations(text, target)
    elif stage.id == "video-prompts" and storyboard_text:
        text, adjusted = align_video_durations(text, storyboard_text)
    return text, removed, adjusted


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
        "- 不要新增技能规范里没有的字段或小节（不要自造 `画外清单：`、`待建档连戏物件：` 这类行），"
        "原文没有的字段不要加；\n"
        "- 不要删减与问题无关的原有内容；\n"
        "- 提示词正文语种：所有提示词小节（`### 可复制提示词` / `### 首帧提示词` / `### 尾帧提示词`）正文必须直接用简体中文书写"
        "（固定英文段落标签、机读编号、<d> 标签与槽位标记除外），原稿里遗留的英文提示词正文也一并改写成中文；"
        "非提示词的说明文字保持原语种，不要顺带全文乱翻译；\n"
        "- 只输出文档正文本身，不要解释、不要道歉、不要用 ``` 代码围栏包起来。\n"
        "\n【格式硬约束（官方 checker 只认这一种）】\n"
        "- `### 可复制提示词` / `### 首帧提示词` / `### 尾帧提示词` 小节里只允许顶格以 `>` 开头的引用行；\n"
        "- 小节内不得出现 `---` 分隔线、编号、列表、备注、路径等任何不以 `>` 开头的行；\n"
        "- 分隔线只能放到下一个 `##`/`###` 标题之前，或直接删掉，绝不能留在这些 `###` 小节内。\n"
        + (
            "\n- `未拍场次`：全部场次都拍时**整行不要写**（绝不能写 `未拍场次：无`）；"
            "确有未拍场次才写 `- 未拍场次：<场景ID>（理由：……）`。"
            if stage.id == "storyboard" else ""
        )
        + "\n\n【本阶段技能规范】\n" + skill_body
    )
    # 参考文档里有「未拍场次」「画外」「九列字段」的精确语法；生成时 build_prompt 会带，
    # 修复时以前漏了，模型只能凭记忆编格式（写错画外清单/未拍场次语法）。
    picker = getattr(skill, "pick_references_with_report", None)
    if callable(picker):
        try:
            refs, _dropped = picker(
                budget=getattr(stage, "refs_budget", None) or 18000,
                prefer=stage.refs,
            )
        except Exception:  # noqa: BLE001
            refs = []
        for name, text in refs:
            system += f"\n\n### 参考：{name}\n{text}"
    parts = [
        "【门禁未通过的问题（必须全部解决）】",
        _issue_text(blockers),
        "逐条核对并解决以上问题；问题里点名「小节内有不以 `>` 开头的行」的，"
        "必须把这些行（常见是 `---` 分隔线）从对应 `###` 小节删掉或移到下一个标题之前。"
        "若问题单要求增删镜头或调整总时长，按问题单与技能规范把整份文档重新规划后完整输出。",
    ]
    joined = "\n".join(str(b.get("message") or "") for b in blockers)
    hints = []
    if "未拍场次" in joined:
        hints.append(
            "未拍场次写法：先判断是不是所有场次都已拍——如果是，直接把原文的 `- 未拍场次…` 整行删掉，"
            "千万不要写「无」（官方 checker 不接受「无」）。只有确有场次未拍时才在第一个 `## SHOT-` 之前独占一行写："
            "`- 未拍场次：EP001-SC003（理由：……）`；场景 ID 后必须是全角括号里的理由"
            "（不要写场景名、破折号或冒号解释），多个用全角分号 `；` 分隔。"
        )
    if "画外" in joined:
        hints.append(
            "画外写法：不要另起「画外清单：」行。只有 `视觉设定.md` 已有条目在镜头正文提到但未入画时，"
            "才在该镜 `- 出场设定：` 行末尾追加 `；画外：<人物|造型|地点|道具>「<名称>」`；"
            "未建档的自造名称不要写进出场设定或画外。"
        )
    if "时长" in joined:
        hints.append("时长写法：`- 时长：<秒>s`，数值只能是 5/8/10/15/20/30。")
    if hints:
        parts += [""] + hints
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


def _ask(messages: List[dict], stage: Stage, tag: str, before_chars: int,
         cloud: bool = False, on_delta: Optional[Callable[[str], None]] = None) -> str:
    """调模型重写全文：输出预算按文本长度给足，撞上限被截断则不返回半截稿。

    cloud=True 时用云端强模型 override（单次生效，不改全局阶段模型配置）。
    on_delta 提供时走 llm.stream 边生成边回调（前端可实时看到修复正文，不再几分钟干等）。
    """
    cap = 32768 if cloud else _FIX_MAX_OUTPUT
    budget = min(cap, max(config.max_tokens_for(stage), int(before_chars) + 2048))
    eff_stage = replace(cloud_upgrade.cloud_stage(stage), max_tokens=budget) if cloud else replace(stage, max_tokens=budget)
    override = cloud_upgrade.cloud_override(stage) if cloud else None
    if override is not None:
        override = {**override, "max_tokens": budget}
    if on_delta is not None:
        chunks: List[str] = []
        for d in llm.stream(messages, stage=eff_stage, tag=tag, override=override):
            chunks.append(d)
            if d:
                on_delta(d)
        raw = "".join(chunks)
    else:
        raw = (
            llm.complete(messages, stage=eff_stage, tag=tag, override=override)
            if override is not None
            else llm.complete(messages, stage=eff_stage, tag=tag)
        )
    text = pipeline._clean(raw)
    if llm.finish_reason() == "length":
        raise llm.LLMError(
            f"{'云端模型' if cloud else 'AI'}输出达到上限（{budget} tokens）被截断，文档未写入、原稿保持不变；可重试或升级处理"
        )
    return text


def _result(stage: Stage, episode: str, gate: dict, text: str, cleaned: int, ok: bool,
            used_cloud: bool = False, upgrade_reason: str = "",
            rollback_version_id: Optional[str] = None, upgrade: Optional[dict] = None,
            model_used: Optional[str] = None) -> dict:
    out = {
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
        "used_cloud": bool(used_cloud),
        "model_used": model_used or (cloud_upgrade.cloud_model() if used_cloud else config.model_for(stage)),
        "at": pipeline._now(),
    }
    if upgrade_reason:
        out["upgrade_reason"] = upgrade_reason
    if rollback_version_id:
        out["rollback_version_id"] = rollback_version_id
    if upgrade is not None:
        out["upgrade"] = upgrade
    return out


def _cloud_guard(proj: Project, messages: List[dict]) -> None:
    if not config.cloud_allow:
        raise GateFixError("「允许云端增强」总开关未开启：请先在「模型与图片设置」里开启并确认费用提示。")
    chk = cloud_upgrade.privacy_check(proj, messages)
    if not chk["ok"]:
        raise GateFixError(chk["reason"])


def fix(proj: Project, stage: Stage, episode: str, instruction: str = "",
        extra_blockers: Optional[List[dict]] = None,
        use_cloud: bool = False, upgrade_reason: str = "",
        on_delta: Optional[Callable[[str], None]] = None,
        on_event: Optional[Callable[[str, dict], None]] = None) -> dict:
    """让模型按问题单修（最多两轮）；覆盖前自动快照，改完立刻重跑门禁。

    extra_blockers：外部补充的修改要求（如审查报告 REV-* 问题单）。
    传入后即便原文本身已过门禁也会按这些要求改写，且改写结果仍须过本阶段门禁。
    use_cloud=True：直接用云端强模型修（要求 cloud_allow 已开启、通过原文检查）。
    本地两轮不过且开了 cloud_allow + cloud_mode=auto 时，自动再跑最多两轮云端修复；
    cloud_mode=ask（默认）时只在结果里带 `upgrade` 建议，由用户确认后再发请求。
    """
    before_raw = proj.read_doc(stage, episode)
    before = "" if is_skeleton_text(before_raw) else before_raw
    storyboard_text = ""
    if stage.id == "video-prompts":
        sb_stage = BY_ID.get("storyboard")
        if sb_stage is not None:
            sb = proj.read_doc(sb_stage, episode)
            sb2, n_pending = resolve_pending_refs_to_text2video(sb)
            if n_pending:
                proj.write_doc(sb_stage, episode, sb2)
                # 即便随后 video-prompts 原稿已过门禁提前返回，也不能把分镜留在脏基线上
                from . import impact as _impact_mod
                _impact_mod.refresh_after_system_edit(proj, sb_stage.id, episode)
                sb = sb2
            storyboard_text = sb
    force_by_review = bool(extra_blockers)
    extra_list = [b for b in (extra_blockers or []) if isinstance(b, dict)]
    gate = proj.gate(stage, episode)
    if gate.get("ok") and before and not force_by_review and not use_cloud:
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
            "cleaned": 0, "used_cloud": False, "model_used": config.model_for(stage),
        }

    def _emit(event: str, data: dict) -> None:
        if on_event is not None:
            on_event(event, data)

    cleaned = 0
    target = proj.target_seconds()
    if before and not use_cloud:
        before, removed, adjusted = _autofix(before, stage, target, storyboard_text)
        cleaned += removed
        if removed or adjusted:
            proj.write_doc(stage, episode, before)
            gate = proj.gate(stage, episode)
            _emit("fix_progress", {
                "phase": "autofix", "stage": stage.id, "ep": episode,
                "cleaned": removed, "adjusted": bool(adjusted), "ok": bool(gate.get("ok")),
            })
            if gate.get("ok") and not force_by_review:
                pipeline.after_stage_pass(proj, stage, episode)
                return _result(stage, episode, gate, before, cleaned, ok=True)

    skill = load_skill_for(stage)
    pid = proj.meta.get("id", "")
    tag = llm.usage_tag(pid, stage, episode)
    used_cloud = False
    used_reason = ""
    rollback_vid: Optional[str] = None
    last_messages: List[dict] = []

    def _run_rounds(is_cloud: bool, rounds: int, cur_text: str, cur_gate: dict) -> tuple:
        nonlocal cleaned, rollback_vid, used_cloud, used_reason
        nonlocal gate, last_messages
        rounds_left = rounds
        cur = cur_text
        cur_g = cur_gate
        if not cur and is_cloud:
            if not proj.can_run(stage, episode):
                raise GateFixError(proj.block_reason(stage, episode) or f"「{stage.name}」还没解锁")
            messages, _inj = build_prompt(stage, skill, proj, episode, instruction)
            last_messages = messages
            if is_cloud:
                _cloud_guard(proj, messages)
                rollback_vid = rollback_vid or cloud_upgrade.snapshot_before_id(proj, stage, episode)
            cur = _ask(messages, stage, tag, 0, cloud=True)
            cur, removed, _a = _autofix(cur, stage, target, storyboard_text)
            cleaned += removed
            if not cur:
                raise llm.LLMError("云端模型返回空内容，未写入文档")
            proj.write_doc(stage, episode, cur)
            gate = proj.gate(stage, episode)
            cur_g = gate
            if cur_g.get("ok"):
                used_cloud = True
                used_reason = upgrade_reason or cloud_upgrade.SIGNAL_MANUAL
                return True, cur
        total_rounds = rounds
        round_idx = 0
        while rounds_left > 0:
            rounds_left -= 1
            round_idx += 1
            blockers = list(extra_list) + _blockers(cur_g, stage)
            _emit("fix_progress", {
                "phase": "round_start", "round": round_idx, "rounds": total_rounds,
                "cloud": bool(is_cloud), "stage": stage.id, "ep": episode,
                "blockers": len(blockers),
            })
            messages = build_fix_messages(stage, skill, proj, episode, cur, blockers, instruction)
            last_messages = messages
            if is_cloud:
                _cloud_guard(proj, messages)
                rollback_vid = rollback_vid or cloud_upgrade.snapshot_before_id(proj, stage, episode)
            text = _ask(messages, stage, tag, len(cur), cloud=is_cloud, on_delta=on_delta)
            text, removed, _adjusted = _autofix(text, stage, target, storyboard_text)
            cleaned += removed
            if not text:
                raise llm.LLMError(f"{'云端' if is_cloud else ''}模型返回空内容：可以调大 max_tokens 或重试")
            proj.write_doc(stage, episode, text)
            gate = proj.gate(stage, episode)
            cur_g = gate
            _emit("fix_progress", {
                "phase": "round_done", "round": round_idx, "rounds": total_rounds,
                "cloud": bool(is_cloud), "stage": stage.id, "ep": episode,
                "ok": bool(cur_g.get("ok")), "chars": len(text),
            })
            if cur_g.get("ok"):
                if is_cloud:
                    used_cloud = True
                    used_reason = upgrade_reason or cloud_upgrade.SIGNAL_GATE_ROUNDS
                return True, text
            cur = text
        return False, cur

    if use_cloud:
        ok_c, before = _run_rounds(True, _FIX_ROUNDS, before, gate)
        if ok_c:
            pipeline.after_stage_pass(proj, stage, episode)
        return _result(
            stage, episode, gate, before, cleaned, ok=ok_c,
            used_cloud=True, upgrade_reason=used_reason or upgrade_reason or cloud_upgrade.SIGNAL_MANUAL,
            rollback_version_id=rollback_vid,
            model_used=cloud_upgrade.cloud_model(),
        )

    if not before:
        if not proj.can_run(stage, episode):
            reason = proj.block_reason(stage, episode) or f"「{stage.name}」还没解锁：需要先通过上游阶段"
            raise GateFixError(reason)
        messages, _inject = build_prompt(stage, skill, proj, episode, instruction)
        last_messages = messages
        text = _ask(messages, stage, tag, 0)
        text, removed, _adjusted = _autofix(text, stage, target, storyboard_text)
        cleaned += removed
        if not text:
            raise llm.LLMError("模型返回空内容：可以调大本阶段的 max_tokens，或重试一次")
        proj.write_doc(stage, episode, text)
        gate = proj.gate(stage, episode)
        if gate.get("ok"):
            pipeline.after_stage_pass(proj, stage, episode)
            return _result(stage, episode, gate, text, cleaned, ok=True)
        before = text

    ok_l, before = _run_rounds(False, _FIX_ROUNDS, before, gate)
    if ok_l:
        pipeline.after_stage_pass(proj, stage, episode)
        return _result(stage, episode, gate, before, cleaned, ok=True)

    detail = "；".join((gate.get("reasons") or [])[:2]) or f"2 轮定向修复未过门禁"
    offer = cloud_upgrade.make_offer(stage, cloud_upgrade.SIGNAL_GATE_ROUNDS, detail, proj, last_messages)
    if offer.get("can_auto"):
        try:
            ok_c, after_text = _run_rounds(True, _FIX_ROUNDS, before, gate)
            before = after_text or before
            if ok_c:
                pipeline.after_stage_pass(proj, stage, episode)
            return _result(
                stage, episode, gate, before, cleaned, ok=ok_c, used_cloud=True,
                upgrade_reason=upgrade_reason or cloud_upgrade.SIGNAL_GATE_ROUNDS,
                rollback_version_id=rollback_vid, model_used=cloud_upgrade.cloud_model(),
            )
        except llm.LLMError as e:
            offer["cloud_error"] = str(e)
    return _result(stage, episode, gate, before, cleaned, ok=False, upgrade=offer)
