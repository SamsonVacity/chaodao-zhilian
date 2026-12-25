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
from dataclasses import replace
from typing import Dict, Iterator, List, Optional, Set, Tuple

from . import cloud_upgrade, llm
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


def _breakdown_required(proj: Project) -> bool:
    """项目放入了对标素材（输入/对标/ 或 对标/ 下有字幕/文本）时，「对标拆解」不再算可选。

    与原著分析同构：素材放着不拆，故事开发就看不到对标节奏；没有素材时不触发，
    纯原创项目照旧跳过，不会因为「可选依赖未通过」被卡住。
    """
    try:
        return bool(proj.has_benchmark_material())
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
    breakdown_required = _breakdown_required(proj)
    # 「原著分析」只读逐章提取：没导入原著时即便 include_optional=True（如勾了含可选阶段）
    # 也不排进计划，否则 preflight 会拿 analyze 的 block_reason 拦住只想跑对标拆解的项目。
    # 「对标拆解」有对标素材时默认排入；用户显式 include_optional=True 时也允许排入（无素材靠额外指令并禁止编造）。
    has_source = False
    if include_optional and not analyze_required:
        try:
            has_source = proj.source_summary() is not None
        except Exception:  # noqa: BLE001
            has_source = False
    return [
        s.id for s in STAGES
        if (s.id not in passed or s.id in up_stale) and (
            (s.id == "analyze" and (analyze_required or (include_optional and has_source)))
            or (s.id == "breakdown" and (breakdown_required or include_optional))
            or not s.optional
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
    breakdown_required = _breakdown_required(proj)
    for s in STAGES:
        if s.id in passed and s.id not in up_stale:
            continue
        if s.optional and not include_optional and not (
            (s.id == "analyze" and analyze_required)
            or (s.id == "breakdown" and breakdown_required)
        ):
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
    try:
        bq = load_state(proj).get("batch_queue")
    except Exception:  # noqa: BLE001
        bq = None
    if isinstance(bq, dict) and bq.get("status") == "running":
        bq = {**bq, "running": True}
    elif isinstance(bq, dict):
        bq = {**bq, "running": False}
    return {
        "id": pid,
        "ep": ep,
        "running": running,
        "state": state,
        "batch_queue": bq,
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


def _gen_attempt(
    messages, stage_obj, tag: str, stop_ev, override: Optional[dict] = None,
    progress: Optional[dict] = None,
) -> Iterator[Tuple[str, dict]]:
    """单次模型流式生成（不落盘）。yield delta 事件，return 本次调用的完整结果字典。

    通过 llm.set_stream_hooks 传停止事件与思考回调（保持 llm.stream 调用参数不变）：
    思考阶段虽然没有正文 delta，也能立即被 stop_ev 掐断读流并关闭上游连接。
    progress 字典与 server 的 SSE 心跳线程共享，实时刷新 thinking_chars 供前端展示。
    """
    chunks: List[str] = []
    t0 = time.monotonic()
    aborted = False
    transport_err = ""
    max_tok = int((override or {}).get("max_tokens") or config.max_tokens_for(stage_obj))
    model_used = (override or {}).get("model") or config.model_for(stage_obj)
    if progress is not None:
        progress["thinking_chars"] = 0

    def _on_reasoning(piece: str) -> None:
        if progress is not None:
            progress["thinking_chars"] = int(progress.get("thinking_chars") or 0) + len(piece)

    stream_iter = None
    llm.set_stream_hooks(stop_event=stop_ev, on_reasoning=_on_reasoning)
    try:
        stream_iter = (
            llm.stream(messages, stage=stage_obj, tag=tag, override=override)
            if override is not None
            else llm.stream(messages, stage=stage_obj, tag=tag)
        )
        for delta in stream_iter:
            if stop_ev.is_set():
                aborted = True
                break
            chunks.append(delta)
            yield ("delta", {"text": delta})
    except llm.StreamAborted:
        aborted = True
    except llm.LLMError as e:
        transport_err = str(e)
    except Exception as e:  # noqa: BLE001
        transport_err = f"生成中断：{e}"
    finally:
        llm.set_stream_hooks()
        if stream_iter is not None and hasattr(stream_iter, "close"):
            try:
                stream_iter.close()
            except Exception:  # noqa: BLE001
                pass

    duration = int((time.monotonic() - t0) * 1000)
    fr = llm.finish_reason()
    ch = llm.channel_info()
    channel = ch.get("channel") or "primary"
    if channel == "backup" and config.llm_backup_model:
        model_used = config.llm_backup_model
    text = "" if aborted else _clean("".join(chunks))
    limit = max_tok
    if transport_err:
        err_msg = transport_err
    elif fr == "length":
        err_msg = f"「{stage_obj.name}」模型输出达到上限（{limit} tokens）被截断，文档未写入"
    elif not text and not aborted:
        err_msg = "模型返回空内容，检查模型是否支持长上下文 / 增大 max_tokens"
    else:
        err_msg = ""
    return {
        "ok": not aborted and not transport_err and bool(text) and fr != "length",
        "text": text,
        "chars": len(text),
        "error": err_msg,
        "aborted": aborted,
        "transport": bool(transport_err),
        "duration_ms": duration,
        "usage": llm.usage(),
        "finish_reason": fr,
        "channel": channel,
        "channel_reason": ch.get("fallback_reason") or "",
        "model": model_used,
        "max_tokens": limit,
    }


def _drive_attempt(
    messages, stage_obj, tag: str, stop_ev, override: Optional[dict] = None,
    sink: Optional[dict] = None, progress: Optional[dict] = None,
):
    """把 `_gen_attempt` 的 delta 逐条 yield 给 SSE，最终结果写进 sink['result']。"""
    gen = _gen_attempt(messages, stage_obj, tag, stop_ev, override, progress=progress)
    while True:
        try:
            ev = next(gen)
            yield ev
        except StopIteration as stop:
            if sink is not None:
                sink["result"] = stop.value or {}
            break


def _post_process_text(stage: Stage, text: str, storyboard_text: str, proj: Project) -> str:
    text, _cleaned = strip_copyable_intruders(text)
    if stage.id == "storyboard":
        text, _ = strip_empty_unshot(text)
        text, _ = fix_durations(text, proj.target_seconds())
    elif stage.id == "video-prompts" and storyboard_text:
        text, _ = align_video_durations(text, storyboard_text)
    return text


def _run_episode(
    proj: Project,
    ep: str,
    mode: str = "step",
    instruction: str = "",
    stage_id: Optional[str] = None,
    include_optional: bool = False,
    overwrite: bool = False,
    stages: Optional[List[str]] = None,
    use_cloud: bool = False,
    upgrade_reason: str = "",
    progress: Optional[dict] = None,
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
        breakdown_required = _breakdown_required(proj)
        for s in STAGES:
            if s.optional and s.id not in passed and not (
                (s.id == "analyze" and analyze_required)
                or (s.id == "breakdown" and breakdown_required)
            ):
                reason = (
                    "未检测到对标素材（可将字幕/文本放入项目「输入/对标/」或「对标/」目录），自动跳过对标拆解"
                    if s.id == "breakdown"
                    else "可选阶段（有素材才做），自动流程跳过"
                )
                yield ("step_skip", {
                    "stage": s.id, "name": s.name,
                    "reason": reason,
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
                    br_msg = ""
                    for sid_b in rest:
                        try:
                            br0 = proj.block_reason(BY_ID[sid_b], ep)
                        except Exception:  # noqa: BLE001
                            br0 = None
                        if br0:
                            br_msg = f"{BY_ID[sid_b].name}：{br0}"
                            break
                    yield ("pipeline_done", _finish(
                        proj, data, ep, "blocked",
                        br_msg or "没有可以推进的阶段：上游还没通过门禁"))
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
                    breakdown_required = _breakdown_required(proj)
                    need = [
                        BY_ID[d].name for d in stage.deps
                        if d not in proj.passed(ep) and (
                            not BY_ID[d].optional
                            or (d == "analyze" and analyze_required)
                            or (d == "breakdown" and breakdown_required)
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
                        # 系统跨阶段改稿后立刻同步分镜哈希基线，避免分镜被误标「需重跑」
                        from . import impact as _impact_mod
                        _impact_mod.refresh_after_system_edit(proj, sb_stage.id, ep)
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
                "model": cloud_upgrade.cloud_model() if use_cloud else config.model_for(stage),
                "max_tokens": (
                    cloud_upgrade.cloud_stage(stage).max_tokens
                    if use_cloud else config.max_tokens_for(stage)
                ),
                # 技能正文 / 参考资料 / 上游产物各自的量，界面上直接摊开
                "inject": inject,
            })

            # ---- 生成（含本地预自愈与云端质量升级；只影响当前这一步） ----
            proj.mark_running(stage, ep)
            tag = llm.usage_tag(pid, stage, ep)
            used_cloud = False
            active_reason = ""
            rollback_vid: Optional[str] = None
            offer: Optional[dict] = None
            signal = ""
            signal_detail = ""
            local_boost_tried = False

            if use_cloud:
                if not config.cloud_allow:
                    msg = "「允许云端增强」总开关未开启：请先在「模型与图片设置」里开启并确认费用提示，再重跑。"
                    yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg})
                    yield ("pipeline_done", _finish(proj, data, ep, "error", msg))
                    return
                eff_stage = cloud_upgrade.cloud_stage(stage)
                ov = cloud_upgrade.cloud_override(stage)
                # 提示词是否夹带原著原文必须在真正请求前检查（消息在生成循环外一次性校验）
                from . import cloud_upgrade as _cu
                chk = _cu.privacy_check(proj, messages)
                if not chk["ok"]:
                    msg = chk["reason"]
                    _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                       "chars": 0, "gate_ok": False, "error": msg, "at": _now(),
                                       "used_cloud": False, "skill_digest": digest})
                    save_state(proj, data)
                    yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg})
                    yield ("pipeline_done", _finish(proj, data, ep, "error", msg))
                    return
                used_cloud = True
                active_reason = upgrade_reason or cloud_upgrade.SIGNAL_MANUAL
            else:
                eff_stage = stage
                ov = None

            box: dict = {}
            for _ev in _drive_attempt(messages, eff_stage, tag, stop_ev, ov, sink=box, progress=progress):
                yield _ev
            res = box.get("result") or {}
            stream_text = res.get("text") or ""

            # 中止：不落盘，与旧行为一致
            if res.get("aborted"):
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "stopped",
                                   "chars": res.get("chars", 0), "gate_ok": False,
                                   "at": _now(), "duration_ms": res.get("duration_ms", 0),
                                   "usage": res.get("usage") or {}, "finish_reason": res.get("finish_reason") or "",
                                   "model_used": res.get("model"), "skill_digest": digest})
                save_state(proj, data)
                yield ("pipeline_done", _finish(proj, data, ep, "stopped",
                                                f"「{stage.name}」生成中被停止，这一阶段没有落盘"))
                return

            # 传输层错误：已在 llm 层做过备用渠道降级（若配置了备用渠道），这里如实报错
            if res.get("transport"):
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": 0, "gate_ok": False, "error": res.get("error"),
                                   "at": _now(), "duration_ms": res.get("duration_ms", 0),
                                   "model_used": res.get("model"), "channel": res.get("channel"),
                                   "skill_digest": digest})
                save_state(proj, data)
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": res.get("error"),
                                      "channel": res.get("channel")})
                yield ("pipeline_done", _finish(proj, data, ep, "error", res.get("error") or "模型接口失败"))
                return

            def _run_cloud_once():
                """在当前步骤内用云端强模型再跑一次（不落盘，返回 cres 字典）。"""
                yield ("step_retry", {"stage": stage.id, "name": stage.name, "cloud": True,
                                      "reason": f"正在用云端强模型「{cloud_upgrade.cloud_model()}」重跑本步…"})
                cbox: dict = {}
                for _ev in _drive_attempt(
                    messages, cloud_upgrade.cloud_stage(stage), tag, stop_ev,
                    cloud_upgrade.cloud_override(stage), sink=cbox, progress=progress,
                ):
                    yield _ev
                cres = (cbox.get("result") or {})
                return cres

            # 本地未要求云端时：先按硬信号做本地自愈（截断调大上限重试 1 次、空输出重试 1 次）
            if not used_cloud and not res.get("ok"):
                fr0 = res.get("finish_reason") or ""
                if fr0 == "length":
                    base_max = int(config.max_tokens_for(stage) or 0)
                    cap = int(getattr(config, "llm_max_tokens_cap", 0) or 0) or 32768
                    boost_max = min(int(base_max * 1.5), cap)
                    if boost_max > base_max:
                        local_boost_tried = True
                        bst = replace(stage, max_tokens=boost_max)
                        yield ("step_retry", {"stage": stage.id, "name": stage.name,
                                              "reason": f"输出达到 {base_max} tokens 被截断，本地调大到 {boost_max} 重试一次…"})
                        box = {}
                        # 用 override 直接指定 max_tokens：否则运行时 llm_stage_max_tokens 会盖住 stage.max_tokens
                        for _ev in _drive_attempt(messages, bst, tag, stop_ev, {"max_tokens": boost_max}, sink=box, progress=progress):
                            yield _ev
                        res = box.get("result") or {}
                        stream_text = res.get("text") or ""
                        if res.get("aborted"):
                            yield ("pipeline_done", _finish(proj, data, ep, "stopped",
                                                            f"「{stage.name}」重试中被停止，未落盘"))
                            return
                        if not res.get("transport") and res.get("finish_reason") == "length":
                            signal = cloud_upgrade.SIGNAL_LENGTH
                            signal_detail = f"上限已从 {base_max} 调大到 {boost_max} tokens 仍被截断"
                    else:
                        signal = cloud_upgrade.SIGNAL_LENGTH
                        signal_detail = f"已达本地输出上限 {base_max} tokens 仍被截断（调大被上限封顶）"
                elif not stream_text.strip():
                    yield ("step_retry", {"stage": stage.id, "name": stage.name,
                                          "reason": "模型返回空内容，本地原模型再试一次…"})
                    box = {}
                    for _ev in _drive_attempt(messages, stage, tag, stop_ev, None, sink=box, progress=progress):
                        yield _ev
                    res = box.get("result") or {}
                    stream_text = res.get("text") or ""
                    if res.get("aborted"):
                        yield ("pipeline_done", _finish(proj, data, ep, "stopped",
                                                        f"「{stage.name}」重试中被停止，未落盘"))
                        return
                    if not res.get("transport") and not stream_text.strip():
                        signal = cloud_upgrade.SIGNAL_EMPTY_LINT
                        signal_detail = "本地连续两次返回空内容"

            if res.get("transport"):
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": 0, "gate_ok": False, "error": res.get("error"),
                                   "at": _now(), "duration_ms": res.get("duration_ms", 0),
                                   "model_used": res.get("model"), "channel": res.get("channel"),
                                   "skill_digest": digest})
                save_state(proj, data)
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": res.get("error")})
                yield ("pipeline_done", _finish(proj, data, ep, "error", res.get("error") or "模型接口失败"))
                return

            # 写盘前的失败（截断/空输出）：本地失败稿绝不落盘；先看是否可自动切云端，否则交 upgrade offer 给用户
            pre_write_failed = bool(signal) and not used_cloud
            if pre_write_failed:
                offer = cloud_upgrade.make_offer(stage, signal, signal_detail, proj, messages)
                if offer.get("can_auto") and offer.get("privacy_ok"):
                    cbox2: dict = {}
                    for _ev in _drive_attempt(
                        messages, cloud_upgrade.cloud_stage(stage), tag, stop_ev,
                        cloud_upgrade.cloud_override(stage), sink=cbox2, progress=progress,
                    ):
                        yield _ev
                    cres = cbox2.get("result") or {}
                    ctext = cres.get("text") or ""
                    if not cres.get("aborted") and ctext and cres.get("finish_reason") != "length":
                        used_cloud = True
                        active_reason = signal
                        rollback_vid = cloud_upgrade.snapshot_before_id(proj, stage, ep)
                        stream_text = ctext
                        res = {**res, "duration_ms": cres.get("duration_ms"), "usage": cres.get("usage"),
                               "finish_reason": cres.get("finish_reason"), "model": cres.get("model"),
                               "channel": cres.get("channel") or "cloud", "error": ""}
                    else:
                        offer["cloud_failed"] = cres.get("error") or ("已中止" if cres.get("aborted") else "云端模型未返回完整正文")
                if not used_cloud:
                    msg = f"{signal_detail}，文档未写入、原稿保持不变"
                    _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                       "chars": len(stream_text), "gate_ok": False, "error": msg,
                                       "at": _now(), "duration_ms": int(res.get("duration_ms") or 0),
                                       "usage": res.get("usage") or {}, "finish_reason": res.get("finish_reason") or "",
                                       "model_used": res.get("model") or config.model_for(stage),
                                       "channel": res.get("channel") or "primary", "skill_digest": digest})
                    save_state(proj, data)
                    done_err = _finish(proj, data, ep, "error", msg)
                    done_err["upgrade"] = offer
                    yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg, "upgrade": offer})
                    yield ("pipeline_done", done_err)
                    return

            # 手动云端重跑同样受「截断不落盘」保护：length 时即便拿到了文本（如思考兜底）
            # 也是未写完的残稿，绝不写入项目文档。
            if used_cloud and (res.get("finish_reason") == "length" or not stream_text.strip()):
                msg = res.get("error") or f"「{stage.name}」云端模型未返回完整正文，文档未写入"
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": 0, "gate_ok": False, "error": msg,
                                   "at": _now(), "duration_ms": int(res.get("duration_ms") or 0),
                                   "usage": res.get("usage") or {},
                                   "finish_reason": res.get("finish_reason") or "",
                                   "model_used": res.get("model") or cloud_upgrade.cloud_model(),
                                   "channel": res.get("channel") or "cloud",
                                   "used_cloud": True, "skill_digest": digest})
                save_state(proj, data)
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg})
                yield ("pipeline_done", _finish(proj, data, ep, "error", msg))
                return

            duration = int(res.get("duration_ms") or 0)
            u_snapshot = res.get("usage") or {}
            fr_snapshot = res.get("finish_reason") or ""
            channel_used = res.get("channel") or "primary"
            model_used = res.get("model") or (cloud_upgrade.cloud_model() if used_cloud else config.model_for(stage))
            if not stream_text:
                _record(data, ep, {"stage": stage.id, "name": stage.name, "status": "error",
                                   "chars": 0, "gate_ok": False,
                                   "error": res.get("error") or "模型返回空内容",
                                   "at": _now(), "duration_ms": duration,
                                   "usage": u_snapshot, "finish_reason": fr_snapshot,
                                   "model_used": model_used, "channel": channel_used,
                                   "skill_digest": digest})
                save_state(proj, data)
                msg = res.get("error") or f"「{stage.name}」模型未返回正文，文档未写入"
                yield ("step_error", {"stage": stage.id, "name": stage.name, "message": msg})
                yield ("pipeline_done", _finish(proj, data, ep, "error", msg))
                return

            text = _post_process_text(stage, stream_text, storyboard_text, proj)
            if used_cloud and not rollback_vid:
                rollback_vid = cloud_upgrade.snapshot_before_id(proj, stage, ep)
            proj.write_doc(stage, ep, text)
            gate = proj.gate(stage, ep)
            ok = bool(gate.get("ok"))

            # 门禁后触发的升级信号：官方解析失败，或结构/lint 全崩；本地模式先看能否自动切云端
            if not used_cloud and not ok:
                if (gate.get("official") or {}).get("parse_failed"):
                    signal = cloud_upgrade.SIGNAL_PARSE
                    signal_detail = "官方检查脚本非零退出且未产出任何可识别的结构化错误（疑似解析失败）"
                else:
                    sb = [i for i in (gate.get("issues") or [])
                          if isinstance(i, dict) and i.get("stage") == stage.id and i.get("level") == "blocker"]
                    if len(sb) >= 2 and all(str(i.get("source") or "sidecar") != "official" for i in sb):
                        signal = cloud_upgrade.SIGNAL_EMPTY_LINT
                        signal_detail = "产出结构/规则检查多项失败（本地单次产出结构崩）"
                if signal:
                    offer = cloud_upgrade.make_offer(stage, signal, signal_detail, proj, messages)
                    if offer.get("can_auto") and offer.get("privacy_ok"):
                        # 自动升级：覆盖前显式快照本地稿，跑完仍过同一 proj.gate
                        old_rb = rollback_vid or cloud_upgrade.snapshot_before_id(proj, stage, ep)
                        cbox3: dict = {}
                        for _ev in _drive_attempt(
                            messages, cloud_upgrade.cloud_stage(stage), tag, stop_ev,
                            cloud_upgrade.cloud_override(stage), sink=cbox3, progress=progress,
                        ):
                            yield _ev
                        cres = cbox3.get("result") or {}
                        ctext = cres.get("text") or ""
                        if not cres.get("aborted") and ctext and cres.get("finish_reason") != "length":
                            used_cloud = True
                            active_reason = signal
                            rollback_vid = old_rb
                            text = _post_process_text(stage, ctext, storyboard_text, proj)
                            proj.write_doc(stage, ep, text)
                            gate = proj.gate(stage, ep)
                            ok = bool(gate.get("ok"))
                            duration = int(cres.get("duration_ms") or 0)
                            u_snapshot = cres.get("usage") or {}
                            fr_snapshot = cres.get("finish_reason") or ""
                            channel_used = cres.get("channel") or "cloud"
                            model_used = cres.get("model") or cloud_upgrade.cloud_model()
                        else:
                            offer["cloud_failed"] = cres.get("error") or "云端模型未返回完整正文"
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
            step_rec = {
                "stage": stage.id, "name": stage.name,
                "status": "passed" if ok else "failed",
                "chars": len(text), "gate_ok": ok, "gate_reasons": reasons[:6],
                "gate_issues": stage_issues,
                "at": _now(), "duration_ms": duration,
                "usage": u_snapshot, "finish_reason": fr_snapshot,
                "skill": stage.skill, "skill_digest": digest,
                "model_used": model_used, "channel": channel_used,
                "used_cloud": used_cloud,
            }
            if active_reason:
                step_rec["upgrade_reason"] = active_reason
            if rollback_vid and used_cloud:
                step_rec["rollback_version_id"] = rollback_vid
            _record(data, ep, step_rec)
            st_ep["current"] = stage.id
            save_state(proj, data)
            ran.append(stage.id)

            done_payload = {
                "ep": ep, "stage": stage.id, "name": stage.name, "chars": len(text),
                "gate": {"ok": ok, "reasons": reasons[:6], "issues": stage_issues},
                "duration_ms": duration, "skill_digest": digest, "usage": u_snapshot,
                # 故事开发通过后可能按分集地图补建了 EP002…EP00N 骨架：把最新集列表带给前端
                "episodes": proj.episodes(),
                "model_used": model_used, "channel": channel_used,
                "used_cloud": used_cloud, "upgrade_reason": active_reason,
                "rollback_version_id": rollback_vid if used_cloud else None,
            }
            if offer and not ok and not used_cloud:
                done_payload["upgrade"] = offer
            yield ("step_done", done_payload)

            if not ok:
                done_end = _finish(
                    proj, data, ep, "blocked",
                    f"「{stage.name}」没通过门禁：" + ("；".join(reasons[:2]) or "见明细"),
                )
                if offer and not used_cloud:
                    done_end["upgrade"] = offer
                yield ("pipeline_done", done_end)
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
        # 门禁抛异常或连接中断时，项目元数据里的阶段状态也要从 running 复位
        try:
            proj.mark_idle(ep)
        except Exception:  # noqa: BLE001
            pass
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


# ---------- 对外入口：单集（默认）/ 整季连跑 / 勾选集数批量队列 ----------


def _save_batch_queue(proj: Project, bq: dict) -> None:
    try:
        data = load_state(proj)
        data["batch_queue"] = bq
        save_state(proj, data)
    except Exception:  # noqa: BLE001
        pass


def run_batch(
    proj: Project,
    episodes: List[str],
    instruction: str = "",
    include_optional: bool = False,
) -> Iterator[Tuple[str, dict]]:
    """勾选集数批量队列：按勾选顺序逐集跑 auto，单集卡住/失败**自动跳过继续下一集**。

    - 只重跑勾选的分集（未勾选的集一律不碰）；
    - 整批永不强制 `use_cloud=True`（是否走云端仍由用户自己在设置里开的 auto 模式决定）；
    - 停止沿用 `/pipeline/stop`（复用 `_series` 停止事件）：用户点停止会掐断当前集并结束队列；
    - 结果汇总写进流水线状态 `batch_queue` 并随 `pipeline_done(scope='batch')` 返回，刷新页面也能看到上次汇总。
    """
    pid = proj.meta.get("id", "")
    all_eps = set(proj.episodes())
    valid_eps: List[str] = []
    for e in episodes or []:
        eu = str(e or "").strip().upper()
        if eu in all_eps and eu not in valid_eps:
            valid_eps.append(eu)
    if not valid_eps:
        yield ("error", {"message": "没有可排队的有效分集（请勾选项目里已存在的集号）"})
        return

    with _runs_lock:
        skey = _series_key(pid)
        if skey in _series or any(k[:2] == skey for k in _runs):
            yield ("error", {"message": "已有流水线或批量任务在跑，先停止或等它跑完"})
            return
        sev = threading.Event()
        _series[skey] = sev

    summary: List[dict] = []
    t_start = _now()
    bq = {
        "status": "running", "reason": "", "started_at": t_start, "finished_at": None,
        "queue": list(valid_eps), "current_ep": "", "index": 0,
        "total": len(valid_eps), "items": summary, "running": True,
    }
    _save_batch_queue(proj, bq)
    try:
        yield ("batch_queue_start", {
            "queue": list(valid_eps), "total": len(valid_eps), "started_at": t_start,
        })
        for idx, cur_ep in enumerate(valid_eps, 1):
            if sev.is_set():
                break
            bq.update({"current_ep": cur_ep, "index": idx})
            _save_batch_queue(proj, bq)
            yield ("series_episode_start", {"ep": cur_ep, "index": idx, "total": len(valid_eps)})
            last_pl: dict = {}
            for ev, pl in _run_episode(
                proj, cur_ep, mode="auto", instruction=instruction,
                include_optional=include_optional, use_cloud=False,
            ):
                last_pl = pl
                # 直播正文与步骤事件照常透传：用户停在对应集就能看到流式正文
                yield (ev, pl)
            st = last_pl.get("status") or "error"
            reason = last_pl.get("reason") or ""
            ok = st == "done"
            entry = {
                "ep": cur_ep, "status": st, "ok": ok, "reason": reason,
                "ran": last_pl.get("ran") or [], "passed": last_pl.get("passed", 0),
            }
            summary.append(entry)
            bq["items"] = list(summary)
            _save_batch_queue(proj, bq)
            yield ("batch_episode_done", {
                "ep": cur_ep, "index": idx, "total": len(valid_eps),
                "status": st, "ok": ok, "reason": reason,
                "done_count": len(summary),
                "succeeded": sum(1 for x in summary if x["ok"]),
            })
            if st == "stopped" and sev.is_set():
                break

        done_eps = {x["ep"] for x in summary}
        unrun_eps = [e for e in valid_eps if e not in done_eps]
        ok_cnt = sum(1 for x in summary if x["ok"])
        skip_cnt = len(summary) - ok_cnt
        stopped = sev.is_set()
        if stopped:
            status_ = "stopped"
            reason = f"已手动停止：成功 {ok_cnt} 集，未过/跳过 {skip_cnt} 集，未跑 {len(unrun_eps)} 集"
        elif not unrun_eps and skip_cnt == 0:
            status_ = "done"
            reason = f"批量队列完成：{ok_cnt} 集必需阶段全部通过门禁"
        else:
            bad_names = "、".join(x["ep"] for x in summary if not x["ok"])
            reason = f"批量队列跑完：成功 {ok_cnt} 集，跳过/未过 {skip_cnt} 集（{bad_names}）"
            if unrun_eps:
                reason += f"，未跑 {len(unrun_eps)} 集"
            status_ = "partial"
        bq.update({
            "status": status_, "reason": reason, "finished_at": _now(),
            "current_ep": "", "items": summary, "running": False,
        })
        _save_batch_queue(proj, bq)
        yield ("pipeline_done", {
            "scope": "batch", "ep": summary[-1]["ep"] if summary else valid_eps[-1],
            "status": status_, "reason": reason, "awaiting": False,
            "episodes": summary, "queue": list(valid_eps),
            "succeeded": ok_cnt, "failed": skip_cnt, "unrun": len(unrun_eps),
            "ran": [x["ep"] for x in summary], "passed": ok_cnt, "total": len(valid_eps),
        })
    finally:
        with _runs_lock:
            _series.pop(_series_key(pid), None)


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
    use_cloud: bool = False,
    upgrade_reason: str = "",
    batch_episodes: Optional[List[str]] = None,
    progress: Optional[dict] = None,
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
    if batch_episodes is not None:
        yield from run_batch(proj, batch_episodes, instruction=instruction,
                             include_optional=include_optional)
        return

    if not all_episodes:
        yield from _run_episode(
            proj, ep, mode=mode, instruction=instruction, stage_id=stage_id,
            include_optional=include_optional, overwrite=overwrite, stages=stages,
            use_cloud=use_cloud, upgrade_reason=upgrade_reason, progress=progress,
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
                progress=progress,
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
