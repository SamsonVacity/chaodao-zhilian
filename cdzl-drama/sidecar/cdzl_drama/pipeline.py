"""流水线编排：按阶段依赖顺序跑「逐步确认」和「一键跑本集」，可断点续跑。

为什么单独一层，而不是让前端连点 8 次 /run/{stage}：
  前端连点有两个真问题 —— ① 每次都要重新握手、重新拼上下文，中间断了用户不知道
  停在哪一步；② "下一步该谁" 只能由认识门禁的一方回答，前端算就是第二套状态机。

五条设计决定：

1. **状态落在项目里，不落在内存**。`.cdzl-pipeline.json` 记每一步的结果，
   服务重启、浏览器关掉、第 5 步卡住，回来还看得到上次停在哪。内存里只留
   「正在跑」标记（那是运行时状态，不该持久化 —— 进程挂了它一定是假的）。

2. **判定仍然只有一套**。能不能跑只看 `Project.can_run`，过没过只看 `Project.gate`。
   编排层只回答"下一步该谁"，不重判依赖、不自判门禁。

3. **默认逐步确认**。mode=step 跑完一步就停，把结论摆出来等人看。

4. **auto 一路跑到底**。遇到「已有内容但没通过门禁」的旧稿不暂停：
   重新生成并覆盖（覆盖前 write_doc 自动快照旧稿，版本历史可回滚）；
   只有门禁真没过、或模型/服务出错时才停下。
   卡在门禁时不糊弄用户：step_done / 落盘都带结构化问题单，前端给出
   「自己改」或「让 AI 修复」两条路（AI 修复见 gate_fix.py）。

5. **可选阶段默认跳过**。原著分析 / 对标拆解是「有素材才做」，项目里没导原著
   还去跑，纯烧 token。要跑就 include_optional=true 或直接点名 stage。

每一步都走 drama 技能：stage.skill → SKILL.md 正文进 system prompt。事件里带
skill_digest（SKILL.md 的 sha1 前 12 位），前端据此能证明"这一步确实装了技能"，
而不是模型裸跑。
"""

import datetime
import json
import pathlib
import threading
import time
from typing import Dict, Iterator, List, Optional, Set, Tuple

from . import llm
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
)
from .stages import BY_ID, STAGES, Stage

# 流水线状态文件。放项目根目录、以点开头 —— scan.file_tree 会跳过隐藏文件，
# 不会混进"项目文件清单"吓人。
PIPE_FILE = ".cdzl-pipeline.json"

# 一次运行最多推进多少步。防的是「门禁说过了但记录没更新」这类异常导致的死循环。
MAX_STEPS = 12


class PipelineBusy(RuntimeError):
    """同一集已经有一条流水线在跑。"""


class PipelineStopped(RuntimeError):
    """收到停止指令。"""


# ---------- 运行时登记（内存，不持久化） ----------

_runs: Dict[Tuple[str, str, str], threading.Event] = {}
# 整季连跑标记：(用户, 项目) → 停止事件。按集顺序跑，同一时刻只有一集在 _runs 里，
# 但跨集之间不能让其它请求插进来（状态会乱），所以 series 单独占位。
_series: Dict[Tuple[str, str], threading.Event] = {}
_runs_lock = threading.Lock()


def _series_key(pid: str) -> Tuple[str, str]:
    from .workspace_scope import current_workspace
    return current_workspace().owner, pid


def _key(pid: str, ep: str) -> Tuple[str, str, str]:
    return (*_series_key(pid), ep)


def series_running(pid: str) -> bool:
    with _runs_lock:
        return _series_key(pid) in _series


def is_running(pid: str, ep: str = "") -> bool:
    with _runs_lock:
        if ep:
            # 整季连跑对任何一集都算在跑（前端按当前集轮询也能看到停止按钮）
            return _key(pid, ep) in _runs or _series_key(pid) in _series
        key = _series_key(pid)
        return key in _series or any(k[:2] == key for k in _runs)


def busy(pid: str, ep: str) -> bool:
    return is_running(pid, ep)


def _begin(pid: str, ep: str) -> threading.Event:
    with _runs_lock:
        k = _key(pid, ep)
        if k in _runs:
            raise PipelineBusy(f"{ep} 已经有一条流水线在跑")
        ev = threading.Event()
        _runs[k] = ev
        return ev


def _end(pid: str, ep: str) -> None:
    with _runs_lock:
        _runs.pop(_key(pid, ep), None)


def stop(pid: str, ep: str) -> bool:
    """请求停止。返回是否真有在跑的任务（没在跑就别谎报成功）。

    整季连跑时页面可能停在别的集上：停止要掐掉该项目的所有在跑事件，
    否则「停止」要等当前这一集跑完才生效。
    """
    with _runs_lock:
        ev = _runs.get(_key(pid, ep))
        key = _series_key(pid)
        sev = _series.get(key)
        all_ev = (
            [v for k, v in _runs.items() if k[:2] == key] if sev is not None else []
        )
    hit = False
    for x in [ev, sev, *all_ev]:
        if x is not None:
            x.set()
            hit = True
    return hit


# ---------- 状态文件 ----------


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _state_path(proj: Project) -> pathlib.Path:
    from .project import project_dir
    directory = project_dir(proj.path.name)
    if proj.path != directory or not directory.is_dir():
        raise FileNotFoundError('项目不存在')
    state = directory / PIPE_FILE
    if state.is_symlink() or state.resolve() != state:
        raise FileNotFoundError('流水线状态不可用')
    return state


def load_state(proj: Project) -> dict:
    p = _state_path(proj)
    data: dict = {}
    if p.is_file():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError, UnicodeDecodeError):
            # 状态文件坏了不该挡住创作：当成没有状态，下一步重写
            data = {}
    if not isinstance(data, dict):
        data = {}
    if not isinstance(data.get("episodes"), dict):
        data["episodes"] = {}
    return data


def save_state(proj: Project, data: dict) -> None:
    p = _state_path(proj)
    data["version"] = 1
    data["updated_at"] = _now()
    # 原子写：先落临时文件再 rename，避免读到半截 JSON
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


def episode_state(proj: Project, ep: str) -> Optional[dict]:
    st = load_state(proj)["episodes"].get(ep)
    return st if isinstance(st, dict) else None


# ---------- 提示词预检 ----------


def preview(proj: Project, ep: str, stage_id: str) -> dict:
    """不调模型，只算这一步会注入什么。

    界面上「这一步注入」那块就是它：技能正文多少字、带了几份参考、
    上游产物几份、合计多少字、有没有撞到上下文预算。
    组提示词只读文件，毫秒级，随便点。
    """
    stage = BY_ID.get(stage_id)
    if stage is None:
        raise KeyError(stage_id)
    skill = load_skill_for(stage)
    _, inject = build_prompt(stage, skill, proj, ep, "")
    return {
        "stage": stage.id,
        "name": stage.name,
        "doc": stage.doc,
        "skill_digest": skill.digest(),
        "model": config.model_for(stage),
        "max_tokens": config.max_tokens_for(stage),
        "can_run": proj.can_run(stage, ep),
        "block_reason": proj.block_reason(stage, ep),
        "deps": [
            {"id": d, "name": BY_ID[d].name, "passed": d in proj.passed(ep)}
            for d in stage.deps
        ],
        **inject,
    }


# ---------- 计划 ----------


def _analyze_required(proj: Project) -> bool:
    """项目导入了原著且至少拆出 1 章时，「原著分析」不再算可选。

    拆解产物的唯一消费者就是原著分析：零拆解时它本来就被 block_reason 拦着；
    有拆解还默认跳过，等于拆了白拆、故事开发只能靠剧名编。
    """
    try:
        return bool(proj.source_extract_started())
    except Exception:  # noqa: BLE001
        return False


def _impact_upstream_stale(proj: Project, ep: str) -> Set[str]:
    """上游内容在通过后发生变化的已通过阶段（自动流水线应刷新它们）。"""
    try:
        from . import impact
        return set(impact.evaluate(proj, ep).get("upstream_stale") or [])
    except Exception:  # noqa: BLE001
        return set()


def plan(proj: Project, ep: str, include_optional: bool = False) -> List[str]:
    """这一集还需要自动推进的阶段（未通过 + 因上游改动需重跑的）。

    只判断要不要跑，不判断依赖是否满足 —— 依赖不满足时那是「锁着」，
    列出来正好让人看见卡在上游。人工改稿（own_modified）不在这里自动覆盖。
    """
    passed = proj.passed(ep)
    up_stale = _impact_upstream_stale(proj, ep)
    analyze_required = _analyze_required(proj)
    return [
        s.id for s in STAGES
        if (s.id not in passed or s.id in up_stale) and (
            include_optional or not s.optional
            or (s.id == "analyze" and analyze_required)
        )
    ]


def _pick(proj: Project, ep: str, include_optional: bool) -> Optional[Stage]:
    """按 STAGES 的顺序找第一个「现在能跑」的阶段。

    STAGES 的顺序本身就是合法拓扑序（deps 一定排在前面），所以顺着走、
    跳过已通过且无需刷新 / 锁着的，第一个 can_run 的就是下一步。
    """
    passed = proj.passed(ep)
    up_stale = _impact_upstream_stale(proj, ep)
    analyze_required = _analyze_required(proj)
    for s in STAGES:
        if s.id in passed and s.id not in up_stale:
            continue
        if s.optional and not include_optional and not (s.id == "analyze" and analyze_required):
            continue
        if proj.can_run(s, ep):
            return s
    return None


def status(proj: Project, ep: str, include_optional: bool = False) -> dict:
    """给前端的流水线快照：上次跑到哪 + 现在的计划 + 模型来源。"""
    pid = proj.meta.get("id", "")
    running = is_running(pid, ep)
    state = episode_state(proj, ep)
    # 自愈：连接异常断开后旧状态可能停在 running（busy 已释放），
    # 读快照时顺手改成 stopped，避免界面显示「运行中」却永远点不了停止。
    if state and state.get("status") == "running" and not running:
        try:
            data = load_state(proj)
            st = data["episodes"].get(ep)
            if st and st.get("status") == "running":
                st.update({
                    "status": "stopped",
                    "reason": "上次连接已断开，生成已中止（未落盘）",
                    "current": "",
                    "finished_at": _now(),
                })
                save_state(proj, data)
                state = episode_state(proj, ep)
        except Exception:  # noqa: BLE001
            pass
    return {
        "id": pid,
        "ep": ep,
        "running": running,
        "state": state,
        "plan": plan(proj, ep, include_optional),
        "passed": sorted(proj.passed(ep)),
        "upstream_stale": sorted(_impact_upstream_stale(proj, ep)),
        "stages": [
            {
                "id": s.id,
                "name": s.name,
                "doc": s.doc,
                "optional": s.optional,
                # 这一阶段生效的模型与上限：前端直接在阶段轨道上显示，
                # 不用再去查 /api/llm/config
                "model": config.model_for(s),
                "max_tokens": config.max_tokens_for(s),
            }
            for s in STAGES
        ],
        "llm": {
            "configured": config.llm_configured,
            "model": config.llm_model,
            "provider": config.llm_provider,
            "source": config.llm_source,
            "max_tokens": config.llm_max_tokens,
            "max_tokens_cap": config.llm_max_tokens_cap,
            "base_url": config.llm_base_url,
            "stages": config.stage_table(),
        },
    }


# ---------- 工具 ----------


def _clean(text: str) -> str:
    """去掉模型爱加的代码围栏。"""
    text = text.strip()
    if text.startswith("```"):
        text = "\n".join(text.splitlines()[1:])
        if text.rstrip().endswith("```"):
            text = text.rstrip()[:-3]
    return text.strip()


def after_stage_pass(proj: Project, stage: Stage, ep: str) -> None:
    """阶段刚过门禁后的副作用：落记忆、切节拍、贴情绪标签。

    流水线生成通过后要走，门禁卡住经「AI 修复」通过后也要走 ——
    两条路径共用这一处，免得修复过的稿子少了节拍/记忆，下游跟着缺料。
    """
    try:
        from . import memory
        memory.on_stage_done(proj, stage.id, ep)
    except Exception:  # noqa: BLE001
        pass
    if stage.id == "write":
        try:
            proj.split_beats(ep)
        except Exception:  # noqa: BLE001
            pass
        try:
            proj.label_beats(ep)
        except Exception:  # noqa: BLE001
            pass


def _finish(proj: Project, data: dict, ep: str, status_: str, reason: str = "") -> dict:
    """收尾：把结论落盘，并算一下下一条该谁。"""
    st = data["episodes"].setdefault(ep, {})
    st["status"] = status_
    st["reason"] = reason
    st["awaiting"] = status_ == "awaiting"
    st["current"] = ""
    st["finished_at"] = _now()
    save_state(proj, data)

    passed = proj.passed(ep)
    # 「下一步」要和 auto 模式的取舍一致：可选阶段不算下一步，
    # 否则界面上会一直提示「下一步：原著分析」，但一键跑根本不会去跑它。
    remaining = plan(proj, ep)
    nxt = BY_ID[remaining[0]] if remaining else None
    return {
        "ep": ep,
        "status": status_,
        "reason": reason,
        "awaiting": st["awaiting"],
        "ran": [s.get("stage") for s in (st.get("steps") or [])],
        "next": ({"stage": nxt.id, "name": nxt.name, "doc": nxt.doc} if nxt else None),
        "passed": len(passed),
        "total": len(STAGES),
    }


def _record(data: dict, ep: str, step: dict) -> None:
    st = data["episodes"].setdefault(ep, {})
    steps = st.setdefault("steps", [])
    if not isinstance(steps, list):
        steps = st["steps"] = []
    steps.append(step)


# ---------- 主流程 ----------


def _run_episode(
    proj: Project,
    ep: str,
    mode: str = "step",
    instruction: str = "",
    stage_id: Optional[str] = None,
    include_optional: bool = False,
    overwrite: bool = False,
    stages: Optional[List[str]] = None,
) -> Iterator[Tuple[str, dict]]:
    """跑单集流水线，逐事件 yield (event, payload)。事件名与前端约定：

        pipeline_start  {ep, mode, plan, llm}
        step_skip       {stage, name, reason}
        step_start      {stage, name, doc, skill, skill_digest, index, total, chars_before,
                         model, max_tokens, inject{skill_chars, refs_*, upstream_*, prompt_chars}}
        delta           {text}
        step_done       {stage, name, chars, gate{ok,reasons}, duration_ms, skill_digest}
        step_error      {stage, name, message}
        pipeline_done   {ep, status, reason, awaiting, ran, next, passed, total}

    stages 给定时（按 STAGES 顺序排好）：只依次重跑这些阶段，即使它们已经通过门禁
    也强制重写（旧稿由 write_doc 自动快照）；每步仍要过依赖检查与门禁，卡住即停。
    用来在改了画幅这类全局设定后，把受影响的既有文档一次性刷新到新设定。

    status 取值：done / awaiting / stopped / blocked / error。
    """
    mode = "auto" if str(mode).lower() == "auto" else "step"
    only: Optional[Set[str]] = None
    pending: Optional[List[str]] = None
    if stages:
        bad = [s for s in stages if s not in BY_ID]
        if bad:
            yield ("error", {"message": f"阶段不存在：{'、'.join(str(x) for x in bad)}"})
            return
        order = {s.id: i for i, s in enumerate(STAGES)}
        pending = sorted({s for s in stages}, key=lambda x: order.get(x, len(order)))
    elif stage_id:
        if stage_id not in BY_ID:
            yield ("error", {"message": f"阶段不存在：{stage_id}"})
            return
        only = {stage_id}

    pid = proj.meta.get("id", "")
    try:
        stop_ev = _begin(pid, ep)
    except PipelineBusy as e:
        yield ("error", {"message": str(e)})
        return

    data = load_state(proj)
    st_ep = data["episodes"].setdefault(ep, {})
    st_ep.update({
        "ep": ep,
        "mode": mode,
        "status": "running",
        "reason": "",
        "awaiting": False,
        "current": "",
        "started_at": _now(),
        "finished_at": None,
        "instruction": instruction[:200],
        "steps": [],
    })
    save_state(proj, data)

    requested: List[str] = list(pending) if pending is not None else []
    planned = pending if pending is not None else plan(proj, ep, include_optional or only is not None)
    yield ("pipeline_start", {
        "ep": ep,
        "mode": mode,
        "plan": planned,
        "stage": (only and sorted(only)[0]) or None,
        "llm": {
            "configured": config.llm_configured,
            "model": config.llm_model,
            "provider": config.llm_provider,
            "source": config.llm_source,
            "max_tokens": config.llm_max_tokens,
        },
    })

    # 可选阶段跳过要说一声：不然用户看着 plan 里没有原著分析，
    # 会以为流水线忘了这一步
    if only is None and pending is None and not include_optional:
        passed = proj.passed(ep)
        analyze_required = _analyze_required(proj)
        for s in STAGES:
            if s.optional and s.id not in passed and not (s.id == "analyze" and analyze_required):
                yield ("step_skip", {
                    "stage": s.id, "name": s.name,
                    "reason": "可选阶段（有素材才做），自动流程跳过",
                })

    ran: List[str] = []
    try:
        while True:
            if stop_ev.is_set():
                yield ("pipeline_done", _finish(proj, data, ep, "stopped", "已停止"))
                return
            if len(ran) >= MAX_STEPS:
                yield ("pipeline_done", _finish(
                    proj, data, ep, "stopped", f"一次最多推进 {MAX_STEPS} 步，剩下的请再跑一次"))
                return

            if pending is not None:
                stage = BY_ID[pending[0]]
            else:
                stage = BY_ID[sorted(only)[0]] if only else _pick(proj, ep, include_optional)
            if stage is None:
                # 三种收尾：全通 / 只剩可选阶段（auto 不跑它们）/ 上游没过导致全锁
                rest = plan(proj, ep, True)
                optional_only = rest and all(BY_ID[i].optional for i in rest)
                if not rest:
                    yield ("pipeline_done", _finish(
                        proj, data, ep, "done", f"本集 {len(STAGES)} 个阶段全部通过"))
                elif optional_only:
                    names = "、".join(BY_ID[i].name for i in rest)
                    yield ("pipeline_done", _finish(
                        proj, data, ep, "done",
                        f"本集必需阶段全部通过（{names}是可选阶段，自动流程不跑）",
                    ))
                else:
                    yield ("pipeline_done", _finish(
                        proj, data, ep, "blocked", "没有可以推进的阶段：上游还没通过门禁"))
                return

            # 点名跑某一步（或强制重跑指定阶段）时也要过依赖检查：
            # 否则用户能在没大纲的情况下直接让模型写剧本
            if (only or pending is not None) and not proj.can_run(stage, ep):
                # 依赖之外还有别的拦截原因时（比如原著分析要求先拆解），先把那个说清楚
                reason = proj.block_reason(stage, ep)
                if reason:
                    msg = reason
                else:
                    analyze_required = _analyze_required(proj)
                    need = [
                        BY_ID[d].name for d in stage.deps
                        if d not in proj.passed(ep) and (
                            not BY_ID[d].optional or (d == "analyze" and analyze_required)
                        )
                    ]
                    msg = (
                        f"{stage.name} 需要先通过：{'、'.join(need)}"
                        if need
                        else f"{stage.name} 当前不能运行（上游还没通过）"
                    )
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg})
                yield ("pipeline_done", _finish(proj, data, ep, "blocked", msg))
                return

            existing = proj.read_doc(stage, ep).strip()
            if is_skeleton_text(existing):
                # 只有骨架（scaffold 预建的 `<!-- 待补全 -->`）不算已有草稿，直接生成
                existing = ""
            # 「一键跑本集」（auto）必须能一路跑到底：已有但未过门禁的旧稿不暂停询问，
            # 直接重跑本阶段；write_doc 覆盖前会自动快照旧稿，可在版本历史里回滚。

            storyboard_text = ""
            if stage.id == "video-prompts":
                # 分镜还挂着「待补参考图」时视频提示词无法收尾（官方 checker 会拦每条
                # MOTION）。自动流水线没有实图可等：纯待补声明改为明确的文生视频并落盘分镜。
                sb_stage = BY_ID.get("storyboard")
                if sb_stage is not None:
                    sb = proj.read_doc(sb_stage, ep)
                    sb2, n_pending = resolve_pending_refs_to_text2video(sb)
                    if n_pending:
                        proj.write_doc(sb_stage, ep, sb2)
                        sb = sb2
                    storyboard_text = sb

            # ---- 装技能 ----
            try:
                skill = load_skill_for(stage)
            except FileNotFoundError as e:
                yield ("step_error", {"stage": stage.id, "name": stage.name,
                                      "message": str(e)})
                yield ("pipeline_done", _finish(proj, data, ep, "error", str(e)))
                return
            digest = skill.digest()
            # 先组提示词再报 step_start：这样「这一步注入了什么」能和开跑同时到达前端，
            # 不用等生成完才知道上下文只有可怜的几百字
            messages, inject = build_prompt(stage, skill, proj, ep, instruction)

            yield ("step_start", {
                "ep": ep, "stage": stage.id, "name": stage.name, "doc": stage.doc,
                "skill": stage.skill, "skill_digest": digest,
                "index": len(ran) + 1, "total": max(1, len(planned)),
                "chars_before": len(existing),
                # 这一步实际用的模型与上限：阶段级配置生效后，光看全局默认会误判
                "model": config.model_for(stage),
                "max_tokens": config.max_tokens_for(stage),
                # 技能正文 / 参考资料 / 上游产物各自的量，界面上直接摊开
                "inject": inject,
            })

            # ---- 生成 ----
            proj.mark_running(stage, ep)
            chunks: List[str] = []
            t0 = time.monotonic()
            aborted = False
            try:
                for delta in llm.stream(messages, stage=stage,
                                        tag=llm.usage_tag(pid, stage, ep)):
                    if stop_ev.is_set():
                        aborted = True
                        break
                    chunks.append(delta)
                    yield ("delta", {"text": delta})
            except llm.LLMError as e:
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": len("".join(chunks)), "gate_ok": False,
                                   "error": str(e), "at": _now(), "skill_digest": digest})
                save_state(proj, data)
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": str(e)})
                yield ("pipeline_done", _finish(proj, data, ep, "error", str(e)))
                return
            except Exception as e:  # noqa: BLE001
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": len("".join(chunks)), "gate_ok": False,
                                   "error": f"生成中断：{e}", "at": _now(),
                                   "skill_digest": digest})
                save_state(proj, data)
                yield ("step_error", {"stage": stage.id, "name": stage.name,
                                      "message": f"生成中断：{e}"})
                yield ("pipeline_done", _finish(proj, data, ep, "error", f"生成中断：{e}"))
                return

            duration = int((time.monotonic() - t0) * 1000)
            u_snapshot = llm.usage()
            fr_snapshot = llm.finish_reason()

            if aborted:
                # 停止了就不落盘：半截文档比没有文档更危险（会被当成草稿继续往下走）
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "stopped",
                                   "chars": len("".join(chunks)), "gate_ok": False,
                                   "at": _now(), "duration_ms": duration,
                                   "usage": u_snapshot, "finish_reason": fr_snapshot,
                                   "skill_digest": digest})
                save_state(proj, data)
                yield ("pipeline_done", _finish(proj, data, ep, "stopped",
                                                f"「{stage.name}」生成中被停止，这一阶段没有落盘"))
                return

            text = _clean("".join(chunks))
            if llm.finish_reason() == "length":
                # 撞到 max_tokens 被截断：半截文档绝不落盘（保留原稿），明确报错
                limit = config.max_tokens_for(stage)
                msg = (
                    f"「{stage.name}」模型输出达到上限（{limit} tokens）被截断，文档未写入；"
                    "可重试，或调大该阶段的输出上限"
                )
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": len(text), "gate_ok": False, "error": msg,
                                   "at": _now(), "duration_ms": duration,
                                   "usage": u_snapshot, "finish_reason": "length",
                                   "skill_digest": digest})
                save_state(proj, data)
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg})
                yield ("pipeline_done", _finish(proj, data, ep, "error", msg))
                return

            if not text:
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": 0, "gate_ok": False, "error": "模型返回空内容",
                                   "at": _now(), "duration_ms": duration,
                                   "usage": u_snapshot, "finish_reason": fr_snapshot,
                                   "skill_digest": digest})
                save_state(proj, data)
                msg = "模型返回空内容，检查模型是否支持长上下文 / 增大 max_tokens"
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg})
                yield ("pipeline_done", _finish(proj, data, ep, "error", msg))
                return

            # 可复制提示词小节内只允许 `>` 引用行：把模型顺手带进来的 `---`、
            # 备注等非引用行清掉，避免合规提示词被官方 checker 判成「整块不算引用块」。
            text, _cleaned = strip_copyable_intruders(text)
            # 分镜时长是硬性档位（5/8/10/15/20/30）且合计要对齐单集目标：
            # 模型常写 6s/9s 或只写 8 个 5s（43s 对 100s），这里确定性纠到合规。
            if stage.id == "storyboard":
                text, _ = fix_durations(text, proj.target_seconds())
            elif stage.id == "video-prompts" and storyboard_text:
                # 每条 MOTION 的时长必须与对应 SHOT 完全相等：以分镜为准对齐
                text, _ = align_video_durations(text, storyboard_text)
            proj.write_doc(stage, ep, text)
            gate = proj.gate(stage, ep)
            ok = bool(gate.get("ok"))
            if ok:
                after_stage_pass(proj, stage, ep)
            reasons = gate.get("reasons") or []
            # 本阶段的结构化问题单（编号 / 定位 / 怎么改）：卡门禁时前端拿它
            # 告诉用户「为什么卡」，也是「让 AI 修复」要解决的问题清单。
            stage_issues = [
                i for i in (gate.get("issues") or [])
                if isinstance(i, dict) and i.get("stage") == stage.id
                and i.get("level") == "blocker"
            ][:12]
            _record(data, ep, {
                "stage": stage.id, "name": stage.name,
                "status": "passed" if ok else "failed",
                "chars": len(text), "gate_ok": ok, "gate_reasons": reasons[:6],
                "gate_issues": stage_issues,
                "at": _now(), "duration_ms": duration,
                "usage": u_snapshot, "finish_reason": fr_snapshot,
                "skill": stage.skill, "skill_digest": digest,
            })
            st_ep["current"] = stage.id
            save_state(proj, data)
            ran.append(stage.id)

            yield ("step_done", {
                "ep": ep, "stage": stage.id, "name": stage.name, "chars": len(text),
                "gate": {"ok": ok, "reasons": reasons[:6], "issues": stage_issues},
                "duration_ms": duration, "skill_digest": digest, "usage": u_snapshot,
                # 故事开发通过后可能按分集地图补建了 EP002…EP00N 骨架：把最新集列表带给前端
                "episodes": proj.episodes(),
            })

            if not ok:
                yield ("pipeline_done", _finish(
                    proj, data, ep, "blocked",
                    f"「{stage.name}」没通过门禁：" + ("；".join(reasons[:2]) or "见明细"),
                ))
                return

            if pending is not None:
                # 强制重跑列表：不因已通过而跳过，也不像 step 那样跑一步就停
                pending.pop(0)
                if not pending:
                    names = "、".join(BY_ID[i].name for i in requested)
                    yield ("pipeline_done", _finish(
                        proj, data, ep, "done", f"已重跑：{names}"))
                    return
                continue

            if mode == "step":
                yield ("pipeline_done", _finish(
                    proj, data, ep, "awaiting",
                    "逐步确认：这一步已经过了门禁，看过没问题再点继续",
                ))
                return
    finally:
        _end(pid, ep)
        # 客户端断开 / 生成器被提前关闭时也要把状态收尾，不能永远停在 running
        try:
            st = data["episodes"].get(ep)
            if st and st.get("status") == "running":
                st.update({
                    "status": "stopped",
                    "reason": "生成连接中断，未落盘",
                    "current": "",
                    "finished_at": _now(),
                })
                save_state(proj, data)
        except Exception:  # noqa: BLE001
            pass


# ---------- 对外入口：单集（默认）/ 整季连跑 ----------


def run(
    proj: Project,
    ep: str,
    mode: str = "step",
    instruction: str = "",
    stage_id: Optional[str] = None,
    include_optional: bool = False,
    overwrite: bool = False,
    all_episodes: bool = False,
    stages: Optional[List[str]] = None,
) -> Iterator[Tuple[str, dict]]:
    """跑流水线。

    - 默认只跑当前这一集（step / auto 都可），行为与以前完全一致。
    - stages=[…]：只依次强制重跑列出的阶段（可覆盖已通过文档），供改画幅等全局设定后刷新。
    - all_episodes=True（「整季连跑」）：按分集顺序，对每一集跑 auto 全流程；
      某一集全部必需阶段通过后自动进入下一集；任何一集卡住（门禁没过 / 需要确认 /
      出错 / 被停止）立即停在整个系列，并报出是哪一集。已完成的集/阶段会跳过，
      所以再次点「整季连跑」就是从断点续跑。

    整季模式额外事件：
        series_episode_start {ep, index, total}
        pipeline_done {scope:'series', status, reason, episodes:[{ep,status,reason}]}
    """
    if not all_episodes:
        yield from _run_episode(
            proj, ep, mode=mode, instruction=instruction, stage_id=stage_id,
            include_optional=include_optional, overwrite=overwrite, stages=stages,
        )
        return

    eps = proj.episodes()
    if not eps:
        yield ("error", {"message": "项目里还没有分集，先新建一集"})
        return
    if stage_id:
        yield ("error", {"message": "整季连跑不支持指定单阶段，请用「一键跑本集」或逐步确认"})
        return

    pid = proj.meta.get("id", "")
    with _runs_lock:
        # 任何一集已经在跑（包括另一次整季连跑）都不允许再来一条
        series_key = _series_key(pid)
        if series_key in _series or any(k[:2] == series_key for k in _runs):
            yield ("error", {"message": "已有流水线在跑，先停止或等它跑完"})
            return
        series_ev = threading.Event()
        _series[series_key] = series_ev

    summary = []
    try:
        for idx, cur_ep in enumerate(eps):
            if series_ev.is_set():
                yield ("pipeline_done", {
                    "scope": "series", "ep": cur_ep, "status": "stopped",
                    "reason": f"已停止（完成 {len(summary)}/{len(eps)} 集）",
                    "awaiting": False, "episodes": summary,
                    "ran": [], "passed": 0, "total": len(STAGES),
                })
                return
            yield ("series_episode_start", {
                "ep": cur_ep, "index": idx + 1, "total": len(eps),
            })
            last_event, last_payload = "", {}
            for ev, payload in _run_episode(
                proj, cur_ep, mode="auto", instruction=instruction,
                stage_id=None, include_optional=include_optional, overwrite=overwrite,
            ):
                last_event, last_payload = ev, payload
                yield (ev, payload)
            if last_event != "pipeline_done":
                summary.append({"ep": cur_ep, "status": "error",
                                "reason": "流水线意外结束，没有返回结果"})
                yield ("pipeline_done", {
                    "scope": "series", "ep": cur_ep, "status": "error",
                    "reason": f"{cur_ep} 的流水线意外结束，没有返回结果",
                    "awaiting": False, "episodes": summary,
                    "ran": [], "passed": 0, "total": len(STAGES),
                })
                return
            st = last_payload.get("status") or "error"
            reason = last_payload.get("reason") or ""
            summary.append({"ep": cur_ep, "status": st, "reason": reason})
            if st != "done":
                # 任何一集没跑完就停在那一集：blocked / awaiting / error / stopped
                yield ("pipeline_done", {
                    **last_payload,
                    "scope": "series", "ep": cur_ep,
                    "reason": f"{cur_ep} 停在：{reason}" if reason else f"{cur_ep} 未完成",
                    "episodes": summary,
                })
                return
            if series_ev.is_set():
                yield ("pipeline_done", {
                    "scope": "series", "ep": cur_ep, "status": "stopped",
                    "reason": f"已停止（完成 {len(summary)}/{len(eps)} 集）",
                    "awaiting": False, "episodes": summary,
                    "ran": [], "passed": 0, "total": len(STAGES),
                })
                return
        yield ("pipeline_done", {
            "scope": "series", "ep": eps[-1], "status": "done",
            "reason": f"整季连跑完成：{len(eps)} 集的必需阶段全部通过",
            "awaiting": False, "episodes": summary,
            "ran": [x["ep"] for x in summary], "passed": len(STAGES), "total": len(STAGES),
        })
    finally:
        with _runs_lock:
            _series.pop(series_key, None)
