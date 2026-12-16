"""短剧工坊 · 连载记忆与一致性检查（纯文本、零外部依赖）。

记忆落在项目目录 `记忆/` 下，固定 7 份 Markdown：
    角色.md  关系.md  伏笔.md  时间线.md  风格锚.md  世界规则.md  待解悬念.md

设计原则：
  1. 记忆是创作者可读可改的 Markdown，不藏 JSON、不建第二套数据库；
  2. 所有阶段提示词都会自动带上这份记忆（见 project.build_prompt / memory_text）；
  3. 自动同步只做「追加去重」，不覆盖创作者手写内容，也不改写原文；
  4. 一致性检查只是启发式清单（22 项），用于提醒，不冒充官方门禁。
"""

import datetime
import pathlib
import re
from typing import Any, Dict, List, Optional, Tuple

MEMORY_DIR = "记忆"

# key 是接口里用的稳定标识，name 是落盘文件名（中文可读）
MEMORY_FILES: List[Tuple[str, str, str, str]] = [
    ("characters", "角色.md", "角色", "人物姓名、身份、硬事实、说话方式；跨集不可变项"),
    ("relations", "关系.md", "关系", "角色关系与立场变化（双向写清）"),
    ("foreshadow", "伏笔.md", "伏笔", "埋设集/回收集/状态：未收、已收、废弃"),
    ("timeline", "时间线.md", "时间线", "事件顺序、时间锚、发生地点"),
    ("style", "风格锚.md", "风格锚", "导演风格、影像/对白基调、母题意象、固定用语"),
    ("rules", "世界规则.md", "世界规则", "世界观硬规则、能力代价、不可违背设定"),
    ("threads", "待解悬念.md", "待解悬念", "每集留下的悬念与到期集数"),
]

KEY_BY_NAME = {name: key for key, name, _, _ in MEMORY_FILES}
NAME_BY_KEY = {key: name for key, name, _, _ in MEMORY_FILES}
LABEL_BY_KEY = {key: label for key, _, label, _ in MEMORY_FILES}
HINT_BY_KEY = {key: hint for key, _, _, hint in MEMORY_FILES}


def memory_dir(proj) -> pathlib.Path:
    return proj.path / MEMORY_DIR


def ensure(proj) -> None:
    d = memory_dir(proj)
    d.mkdir(parents=True, exist_ok=True)
    for _, name, label, _ in MEMORY_FILES:
        p = d / name
        if not p.is_file():
            p.write_text(f"# {label}\n\n", encoding="utf-8")


def _resolve(value: str) -> Optional[str]:
    """接口传 key 或中文文件名都接受，只允许白名单内的 7 份。"""
    v = (value or "").strip()
    if v in KEY_BY_NAME:          # 传的是中文文件名（如 角色.md）
        return v
    if v in NAME_BY_KEY:          # 传的是稳定 key（如 characters）
        return NAME_BY_KEY[v]
    if v.endswith(".md") and v in KEY_BY_NAME:
        return v
    return None


def read_files(proj) -> List[dict]:
    ensure(proj)
    out = []
    for key, name, label, hint in MEMORY_FILES:
        p = memory_dir(proj) / name
        text = p.read_text(encoding="utf-8") if p.is_file() else ""
        out.append(
            {
                "key": key,
                "name": name,
                "label": label,
                "hint": hint,
                "chars": len(text.strip()),
                "text": text,
                "updated": datetime.datetime.fromtimestamp(p.stat().st_mtime).strftime(
                    "%Y-%m-%d %H:%M:%S"
                ) if p.is_file() else "",
            }
        )
    return out


def write_file(proj, value: str, text: str) -> dict:
    name = _resolve(value)
    if not name:
        raise KeyError(f"未知记忆文件：{value}")
    ensure(proj)
    text = str(text or "")
    # 文件头不允许被删空：正文没标题时补回，保证 UI/提示词可读
    key = KEY_BY_NAME[name]
    label = LABEL_BY_KEY[key]
    if not text.lstrip().startswith("#"):
        text = f"# {label}\n\n{text}"
    p = memory_dir(proj) / name
    p.write_text(text, encoding="utf-8")
    return {"ok": True, "name": name, "key": KEY_BY_NAME[name], "chars": len(text.strip())}


def _existing(text: str) -> str:
    return text or ""


def _append_missing(text: str, lines: List[str]) -> Tuple[str, int]:
    added = 0
    for line in lines:
        line = line.strip()
        if not line:
            continue
        if line in text:
            continue
        if not text.endswith("\n"):
            text += "\n"
        text += line + "\n"
        added += 1
    return text, added


def _headings(text: str) -> List[str]:
    return [m.group(2).strip() for m in re.finditer(r"^(#{2,4})\s+(.+)$", text, re.M)]


def _ep_blocks(text: str) -> List[Tuple[str, str]]:
    """把「## EP001 …」这类二级标题拆成 (标题, 正文)。"""
    matches = list(re.finditer(r"^##\s+([^\n]+)$", text or "", re.M))
    out = []
    for i, m in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        out.append((m.group(1).strip(), text[m.end():end].strip()))
    return out


def sync_from_docs(proj, episode: Optional[str] = None) -> dict:
    """从现有文档追加式同步硬事实到记忆（不覆盖手写内容）。

    只收确定性高的结构信号：
      - 视觉设定：角色/场景标题、`LOCK-*` 连戏锁、画面固定短语
      - 分集大纲：每集标题、含「钩子/悬念/伏笔」的句子
      - 导演定调：视听决策/母题意象/节奏规划段里的关键条目
      - 剧本：场次标题（只取标题行，不搬全文）
    """
    from .stages import BY_ID

    ensure(proj)
    eps = [episode] if episode else proj.episodes()
    eps = [e for e in eps if e]

    def doc(sid: str, ep: str) -> str:
        s = BY_ID.get(sid)
        try:
            return proj.read_doc(s, ep) if s else ""
        except Exception:
            return ""

    contents = {name: (memory_dir(proj) / name).read_text(encoding="utf-8") for _, name, _, _ in MEMORY_FILES}
    added = {name: 0 for _, name, _, _ in MEMORY_FILES}

    assets_all = "\n\n".join(doc("assets", e) for e in eps)
    director_all = "\n\n".join(doc("director", e) for e in eps)
    develop_all = "\n\n".join(doc("develop", e) for e in eps)
    write_all = "\n\n".join(doc("write", e) for e in eps)

    def push(name: str, lines: List[str]) -> None:
        text, n = _append_missing(contents[name], lines)
        contents[name] = text
        added[name] += n

    # 角色.md：视觉设定里的角色/造型标题
    if assets_all:
        role_lines = []
        for h in _headings(assets_all):
            if re.search(r"人物|角色|造型|主角|反派|配角", h) and len(h) < 80:
                clean = re.sub(r"[#*`]", "", h).strip()
                if clean and clean not in ("人物", "角色"):
                    role_lines.append(f"- {clean}")
        push("角色.md", role_lines)
        # 风格锚.md：连戏锁 + 固定短语
        style_lines = []
        for m in re.finditer(r"(LOCK-[A-Za-z0-9_-]+)[：:]\s*(.+)", assets_all):
            style_lines.append(f"- {m.group(1)}：{m.group(2).strip()[:120]}")
        push("风格锚.md", style_lines)
        # 关系.md：关系/立场标题
        rel_lines = [f"- {h}" for h in _headings(assets_all) if re.search(r"关系|立场|敌友", h)]
        push("关系.md", rel_lines)
        # 世界规则.md：规则/设定标题
        rule_lines = [f"- {h}" for h in _headings(assets_all) if re.search(r"规则|设定|世界观|铁律|代价", h)]
        push("世界规则.md", rule_lines)

    # 导演定调 → 风格锚 / 时间线（节奏）
    if director_all:
        style_lines = []
        for h in _headings(director_all):
            if re.search(r"导演风格|视听|母题|意象|风格|基调|色彩|声音", h) and len(h) < 80:
                style_lines.append(f"- {re.sub(r'[#*`]', '', h).strip()}")
        style = (proj.meta.get("brief") or {}).get("director_style")
        if style:
            style_lines.append(f"- 项目导演风格：{style}")
        push("风格锚.md", style_lines)

    # 分集大纲 → 时间线 / 伏笔 / 待解悬念
    if develop_all:
        line_lines = []
        for h in _headings(develop_all):
            if re.search(r"EP\d+|第\s*\d+\s*集|集", h) and len(h) < 120:
                line_lines.append(f"- {re.sub(r'[#*`]', '', h).strip()}")
        push("时间线.md", line_lines)
        hook_lines = []
        for line in re.split(r"[\n。；;]", develop_all):
            if re.search(r"钩子|伏笔|悬念", line) and 4 <= len(line.strip()) <= 160:
                hook_lines.append(f"- {line.strip().strip('-* ')}")
        push("伏笔.md", hook_lines[:40])

    # 剧本 → 时间线（场景标题）
    if write_all:
        scene_lines = []
        for h in _headings(write_all):
            if re.search(r"EP\d+[-_ ]?SC\d+|第\s*\d+\s*场|场景", h) and len(h) < 120:
                scene_lines.append(f"- {re.sub(r'[#*`]', '', h).strip()}")
        push("时间线.md", scene_lines[:60])

    for _, name, _, _ in MEMORY_FILES:
        (memory_dir(proj) / name).write_text(contents[name].rstrip() + "\n", encoding="utf-8")

    return {"ok": True, "added": added, "total_added": sum(added.values())}


def on_stage_done(proj, stage_id: str, episode: str) -> None:
    """流水线阶段通过后的回写钩子（尽力而为，失败不影响主流程）。"""
    if stage_id not in ("develop", "write", "assets", "director", "storyboard", "video-prompts", "review"):
        return
    try:
        sync_from_docs(proj, episode)
    except Exception:  # noqa: BLE001
        pass


def memory_text(proj, budget: int = 6000) -> str:
    """给阶段提示词用的记忆正文；按预算截断，空记忆不占位置。"""
    ensure(proj)
    chunks = []
    used = 0
    for _, name, label, _ in MEMORY_FILES:
        p = memory_dir(proj) / name
        if not p.is_file():
            continue
        text = p.read_text(encoding="utf-8", errors="replace").strip()
        # 只有标题行的空文件跳过
        body = re.sub(r"^#.*$", "", text, flags=re.M).strip()
        if not body:
            continue
        remain = budget - used
        if remain <= 200:
            break
        part = text if len(text) <= remain else text[: remain - 40] + "\n…（记忆已截断）"
        chunks.append(part)
        used += len(part)
    if not chunks:
        return ""
    return "## 项目记忆（跨集硬事实 · 必须遵守）\n" + "\n\n".join(chunks)


# ---------------- 22 项一致性检查 ----------------

_AI_TELLS = [
    "仿佛", "不禁", "嘴角勾起", "眼中闪过一丝", "这一刻", "仿佛整个世界",
    "心中一凛", "空气仿佛凝固", "不由自主", "微微一愣", "深邃的眼眸", "嘴角微微上扬",
]


def _count(pattern: str, text: str) -> int:
    return len(re.findall(pattern, text or ""))


def check_consistency(proj, episode: Optional[str] = None) -> dict:
    """22 项启发式检查。缺数据时标 ok=true 并注明「跳过」，不制造假红。"""
    from .stages import BY_ID

    ensure(proj)
    files = {k: (memory_dir(proj) / n).read_text(encoding="utf-8") for k, n, _, _ in MEMORY_FILES}
    eps = proj.episodes()
    ep = episode if episode in eps else (eps[0] if eps else "")
    docs = {}
    for sid in ("develop", "write", "assets", "director", "storyboard", "video-prompts", "review"):
        s = BY_ID.get(sid)
        try:
            docs[sid] = proj.read_doc(s, ep) if (s and ep) else ""
        except Exception:
            docs[sid] = ""
    brief = proj.meta.get("brief") or {}

    def has(text: str) -> bool:
        return bool(text and text.strip())

    items: List[dict] = []

    def add(i: str, title: str, ok: bool, detail: str, level: str = "error") -> None:
        items.append({"id": i, "title": title, "ok": bool(ok), "detail": detail, "level": level})

    # 1 角色记忆非空
    role_h = _headings(files["characters"])
    add("M01", "角色记忆已建立", bool(role_h), "未从视觉设定/手写中登记角色" if not role_h else f"已登记 {len(role_h)} 条", "warn")
    # 2 角色记忆与视觉设定一致
    assets = docs["assets"]
    if role_h and has(assets):
        missing = [h for h in role_h if re.sub(r"^[^·:：]+[·:：]", "", h).strip()[:4] not in assets and h[:4] not in assets]
        add("M02", "角色与视觉设定一致", not missing, "未匹配：" + "、".join(missing[:3]) if missing else "角色名均能在视觉设定中找到")
    else:
        add("M02", "角色与视觉设定一致", True, "缺少角色记忆或视觉设定，跳过")
    # 3 连戏锁唯一
    locks = re.findall(r"LOCK-[A-Za-z0-9_-]+", assets or "")
    dup = sorted({x for x in locks if locks.count(x) > 1})
    add("M03", "连戏锁编号不重复", not dup, "重复：" + "、".join(dup[:3]) if dup else f"共 {len(set(locks))} 个锁")
    # 4 分镜/剧本引用的锁在设定中存在
    all_docs = "\n".join(docs.values())
    used_locks = set(re.findall(r"LOCK-[A-Za-z0-9_-]+", docs["storyboard"] + docs["write"]))
    unknown = sorted(x for x in used_locks if x not in set(locks))
    add("M04", "分镜引用的连戏锁存在", not unknown, "未定义：" + "、".join(unknown[:4]) if unknown else "引用的锁均有定义")
    # 5 分集大纲含钩子/悬念
    add("M05", "分集大纲有钩子或悬念", (not has(docs["develop"])) or bool(re.search(r"钩子|悬念|伏笔", docs["develop"])), "分集大纲未写钩子/悬念" if has(docs["develop"]) else "跳过（无分集大纲）", "warn")
    # 6 剧本场景编号格式
    sc = re.findall(r"EP\d+[-_ ]?SC\d+", docs["write"] or "")
    add("M06", "剧本场景编号规范", (not has(docs["write"])) or bool(sc), "未找到 EPxxx-SCxxx 场景标题" if has(docs["write"]) else "跳过（无剧本）", "warn")
    # 7 有场次顺序
    add("M07", "剧本包含可拍场次", (not has(docs["write"])) or len(sc) >= 1, f"检测到 {len(sc)} 个场次" if sc else "跳过（无剧本）", "warn")
    # 8 SHOT 编号唯一
    shots = re.findall(r"SHOT-[A-Za-z0-9-]+", docs["storyboard"] or "")
    sdup = sorted({x for x in shots if shots.count(x) > 1})
    add("M08", "分镜 SHOT 编号不重复", not sdup, "重复：" + "、".join(sdup[:3]) if sdup else f"共 {len(set(shots))} 个镜头")
    # 9 分镜含九列字段
    keys = ["镜号", "时长", "角度", "景别", "画面内容", "叙事目的"]
    hit = sum(1 for k in keys if k in (docs["storyboard"] or ""))
    add("M09", "分镜包含九列字段", (not has(docs["storyboard"])) or hit >= 4, f"命中字段 {hit}/6" if has(docs["storyboard"]) else "跳过（无分镜）", "warn")
    # 10 视频提示词 MOTION 编号
    motions = re.findall(r"MOTION-[A-Za-z0-9-]+", docs["video-prompts"] or "")
    mdup = sorted({x for x in motions if motions.count(x) > 1})
    add("M10", "视频提示词 MOTION 编号唯一", not mdup, "重复：" + "、".join(mdup[:3]) if mdup else f"共 {len(set(motions))} 条")
    # 11 导演定调存在
    add("M11", "导演定调已建立", has(docs["director"]), "导演定调.md 仍为空" if not has(docs["director"]) else f"{len(docs['director'])} 字", "warn")
    # 12 导演风格已选并与记忆一致
    st = (brief.get("director_style") or "").strip()
    style_ok = bool(st) and (st in files["style"] or st in docs["director"] or not has(docs["director"]))
    add("M12", "导演风格已选择且写入记忆", style_ok, f"当前：{st or '未选择'}", "warn")
    # 13 导演定调含节奏规划
    add("M13", "节奏规划已写明", (not has(docs["director"])) or "节奏" in docs["director"], "导演定调缺少节奏规划" if has(docs["director"]) else "跳过（无导演定调）", "warn")
    # 14 时间线记录
    add("M14", "时间线有事件记录", bool(_headings(files["timeline"])), "建议从文档同步时间线", "warn")
    # 15 伏笔状态
    fh = files["foreshadow"]
    add("M15", "伏笔表已登记", bool(_headings(fh)) or bool(re.search(r"伏笔|钩子", fh)), "伏笔表为空，可从分集大纲同步", "warn")
    # 16 待解悬念
    add("M16", "待解悬念有记录", bool(_headings(files["threads"])), "待解悬念为空（长篇连载建议登记）", "warn")
    # 17 关系表
    add("M17", "角色关系有记录", bool(_headings(files["relations"])), "关系表为空（多角色项目建议登记）", "warn")
    # 18 世界规则
    add("M18", "世界规则有记录", bool(_headings(files["rules"])), "世界规则为空（奇幻/科幻/系统流建议登记）", "warn")
    # 19 视觉设定存在
    add("M19", "视觉设定文档存在", has(assets), "视觉设定.md 为空" if ep else "项目还没有分集")
    # 20 审查报告存在且结论通过
    rv = docs["review"]
    if not has(rv):
        add("M20", "审查报告已生成", False, "审查报告.md 为空（需运行「成片审查」阶段）", "warn")
    else:
        m = re.search(r"结论[：:]\s*([A-Z_]+)", rv)
        concl = m.group(1) if m else ""
        ok = concl in ("APPROVE", "APPROVE_WITH_NOTES")
        add("M20", "审查结论通过", ok, f"结论：{concl or '未识别'}（应为 APPROVE / APPROVE_WITH_NOTES）", "warn")
        blockers = len(re.findall(r"^##\s+Blocker\b", rv, re.M))
        add("M21", "审查无 Blocker", blockers == 0, f"发现 {blockers} 条 Blocker" if blockers else "无 Blocker")
    if not has(rv):
        add("M21", "审查无 Blocker", True, "跳过（无审查报告）")
    # 22 去 AI 味词表
    hits = sum(_count(w, docs["write"]) for w in _AI_TELLS)
    add("M22", "剧本文本 AI 套话较少", hits <= 6, f"命中常见 AI 套话 {hits} 次" + ("（建议对白去 AI 味）" if hits > 6 else ""), "warn")

    passed = sum(1 for x in items if x["ok"])
    blocking = [x for x in items if not x["ok"] and x["level"] == "error"]
    return {
        "ok": not blocking,
        "passed": passed,
        "total": len(items),
        "episode": ep,
        "items": items,
    }
