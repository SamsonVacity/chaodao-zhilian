# -*- coding: utf-8 -*-
"""配乐落位（``CUE-*`` 条目）：全剧曲库 × 本集分镜的自动对表。

核心理念
--------
曲库 ``MUSIC-*`` 跨集复用、不写镜头号（``music_prompts.MU-003`` 禁止）；
「哪首曲子放在哪个镜头区间」是**另一层** —— 每集一份《配乐落位.md》。
两层分开，曲库才能保持全剧一致，落位才能逐集不同。

- ``plan_slots``：规则引擎，纯确定性地从分镜字段预排槽位（集开场 / 集尾钩子 /
  情绪爆点 / 打戏 / 静默留白 / 角色首登场）。零 token、可解释、可单测、可回滚。
- 模型职责：按预排从曲库选曲确认，补 ``进出`` 淡变与 ``强度``，**不改镜头区间**。
- ``check``：落位单自洽性门禁（见各 CU 编号），引用完整性 blocker、
  时长/重叠/覆盖 warning，不因外部文档缺失把阶段卡死。

条目格式（与 ``SHOT-``/``MUSIC-`` 同构：二级标题 + 字段列表）::

    ## CUE-EP001-001 · 开场铺底
    - 镜头：SHOT-EP001-001 ~ SHOT-EP001-002
    - 时长：13s
    - 曲目：MUSIC-05
    - 进出：淡入 1.5s，段末淡出 2s
    - 强度：30%
    - 触发：集开场，情绪铺垫
"""
from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

from . import lint as _lint
from . import music_prompts as _music

DOC_NAME = "配乐落位.md"

_HEAD = re.compile(r"^##[ \t]+(CUE-[A-Za-z0-9-]+)([^\n]*)$")
_FIELD = re.compile(r"^\s*[-*]\s*\**([^：:*\n]+?)\**\s*[:：]\s*(.+?)\s*$")
_ID_OK = re.compile(r"^CUE-[A-Z0-9-]+$")
_SHOT_TOKEN = re.compile(r"\bSHOT-[A-Z0-9-]+\b")
_MUSIC_TOKEN = re.compile(r"\bMUSIC-[A-Z0-9-]+\b")
_DUR = re.compile(r"时长[）\]]?\s*[:：]\s*(\d+(?:\.\d+)?)\s*s")

# 规则引擎的关键词（出现在镜头字段值或标题里即命中；先命中者优先级低，见 _RULES）
_SILENCE_KW = ("留白", "静默", "无声", "无对白", "只有环境")
# 打戏关键词用词组/明确动词，不用裸「打/斗/战」——「打开门」「战略」这类日常词会误报
_COMBAT_KW = ("打斗", "交手", "过招", "挥拳", "挥刀", "出拳", "飞踢", "猛踢",
              "斩", "砍", "劈", "擒拿", "砸", "摔", "袭击", "开战", "对战", "拳风", "剑气")
_CLIMAX_KW = ("高潮", "反转", "揭晓", "爆发", "真相", "对决", "摊牌", "怒吼", "泪崩", "崩溃", "嘶吼")
_CAST_RE = re.compile(r"人物[「『]([^」』]+)[」』]")

_RULE_ORDER = ("silence", "combat", "climax", "character")
_RULE_TITLES = {
    "opening": "开场铺底",
    "ending": "集尾钩子",
    "silence": "静默留白",
    "combat": "打戏高燃",
    "climax": "情绪爆点",
    "character": "登场动机",
    "bed": "场景铺底",
}
_RULE_KINDS = {
    "opening": ("主题曲", "转场音乐"),
    "ending": ("转场音乐", "主题曲"),
    "silence": (),
    "combat": ("情绪配乐",),
    "climax": ("情绪配乐",),
    "character": ("角色主题", "情绪配乐"),
    "bed": ("情绪配乐", "插曲"),
}


# ─────────────────────────── 解析 ───────────────────────────

def parse(text: str) -> List[dict]:
    """抽出全部 ``## CUE-...`` 条目（标题 + 字段）。"""
    lines = (text or "").splitlines()
    heads: List[Tuple[str, str, int]] = []
    for i, ln in enumerate(lines):
        m = _HEAD.match(ln)
        if m:
            heads.append((m.group(1), m.group(2).strip(), i))
    out: List[dict] = []
    for idx, (cid, tail, start) in enumerate(heads):
        end = len(lines)
        for j in range(start + 1, len(lines)):
            if lines[j].startswith("## "):
                end = j
                break
        fields: Dict[str, str] = {}
        for ln in lines[start + 1:end]:
            mf = _FIELD.match(ln)
            if mf:
                fields[mf.group(1).strip().strip("*").strip()] = mf.group(2).strip()
        title = tail.lstrip("·•:：").strip()
        shot_field = fields.get("镜头", "")
        out.append({
            "id": cid,
            "title": title or cid,
            "shots": _SHOT_TOKEN.findall(shot_field),
            "shot_field": shot_field,
            "duration": _dur_seconds(fields.get("时长", "")),
            "music": _MUSIC_TOKEN.search(fields.get("曲目", "")).group(0)
            if _MUSIC_TOKEN.search(fields.get("曲目", "")) else "",
            "music_field": fields.get("曲目", ""),
            "inout": fields.get("进出", ""),
            "intensity": fields.get("强度", ""),
            "trigger": fields.get("触发", ""),
            "fields": fields,
        })
    return out


def _dur_seconds(v: str) -> Optional[float]:
    m = re.search(r"(\d+(?:\.\d+)?)\s*s", v or "")
    return float(m.group(1)) if m else None


def parse_shots(storyboard_text: str) -> List[dict]:
    """解析分镜的 SHOT 条目：编号、标题、时长、声音/叙事字段拼成的关键词面。

    兼容字段写法（``- 时长：5s``）与 ``- **字段**：值`` 强调写法；
    不依赖单一字段名（分镜在 ``目的``/``叙事目的``、``画面内容``/``动作`` 之间
    有历史差异），把所有字段值拼成 haystack 做关键词匹配，规则引擎才不会因
    字段改名而静默失效。
    """
    lines = (storyboard_text or "").splitlines()
    shots: List[dict] = []
    cur: Optional[dict] = None
    for ln in lines:
        m = re.match(r"^##[ \t]+(SHOT-[A-Za-z0-9-]+)(?:[ \t]*·[ \t]*(.*))?$", ln)
        if m:
            if cur:
                shots.append(cur)
            cur = {"id": m.group(1), "title": (m.group(2) or "").strip(),
                   "seconds": None, "fields": {}, "parts": []}
            continue
        if cur is None:
            continue
        if ln.startswith("## "):
            shots.append(cur)
            cur = None
            continue
        mf = _FIELD.match(ln)
        if mf:
            k = mf.group(1).strip().strip("*").strip()
            v = mf.group(2).strip()
            cur["fields"][k] = v
            cur["parts"].append(v)
            if k == "时长" and cur["seconds"] is None:
                cur["seconds"] = _dur_seconds(v)
    if cur:
        shots.append(cur)
    for s in shots:
        s["haystack"] = " ".join([s["title"], *s["parts"]])
        s["sound"] = s["fields"].get("声音", "")
        s["cast"] = s["fields"].get("出场设定", "")
    return shots


# ─────────────────────── 规则引擎（预排） ───────────────────────

def _rule_of(shot: dict, first_id: str, last_id: str, seen_cast: set) -> str:
    """单镜头命中哪条规则。优先级：开场/集尾 > 静默 > 打戏 > 情绪爆点 > 角色登场。

    无论命中哪条规则，本镜 ``出场设定`` 里的人物都算「已登场」——否则开场镜里
    的主角不会被登记，第二镜就会误报「首次登场」（实测踩过：主角在开场落座、
    第二镜静默对视，预排给静默镜报了「沈默登场」）。
    """
    sid = shot["id"]
    names = [n for n in _CAST_RE.findall(shot["cast"]) if n]
    new_names = [n for n in names if n not in seen_cast]
    if sid == first_id and sid == last_id:
        rule = "opening"          # 单镜集：开场即集尾，渲染时合并说明
    elif sid == first_id:
        rule = "opening"
    elif sid == last_id:
        rule = "ending"
    elif any(k in shot["sound"] for k in _SILENCE_KW):
        rule = "silence"
    elif any(k in shot["haystack"] for k in _COMBAT_KW):
        rule = "combat"
    elif any(k in shot["haystack"] for k in _CLIMAX_KW):
        rule = "climax"
    elif new_names:
        rule = "character"
        shot["_new_char"] = new_names[0]
    else:
        rule = "bed"
    seen_cast.update(names)
    return rule


def _suggest(kind_key: str, tracks: List[dict], context: str = "") -> str:
    """按槽位类型从曲库挑建议曲目（确定性：同类型内按语境二元组重合度，平手取编号小）。

    只按类型取编号最小会把「反转高潮」建议成同类型的「压迫铺底」（实测踩过）；
    用槽位标题+触发理由与曲目 使用时机/标题 的二字组重合度打分，仍是纯函数零成本。
    """
    want = _RULE_KINDS.get(kind_key, ())
    if not want:
        return "无"
    ctx = _grams(context)
    for k in want:
        cands = sorted(
            (t for t in tracks if t.get("kind_bucket") == k and t.get("id")),
            key=lambda t: t["id"],
        )
        if not cands:
            continue
        if not ctx:
            return cands[0]["id"]

        def _score(t: dict) -> tuple:
            hay = f"{t.get('title', '')}{t.get('usage', '')}{t.get('mood', '')}"
            return (-len(ctx & _grams(hay)), t["id"])

        return sorted(cands, key=_score)[0]["id"]
    return ""   # 曲库该类型空缺：留给模型在提示里处理


_CJK = re.compile(r"[一-鿿]")


def _grams(s: str) -> set:
    """只取含汉字的二元组——数字/空格二元组是伪匹配源（「起 1 镜」会撞上「110 BPM」）。"""
    s = s or ""
    return {s[i:i + 2] for i in range(len(s) - 1) if _CJK.search(s[i:i + 2])}


def plan_slots(storyboard_text: str, music_text: str) -> dict:
    """规则引擎预排：分镜 → 落位槽位。纯函数，同输入同输出。"""
    shots = parse_shots(storyboard_text)
    if not shots:
        return {"slots": [], "shot_count": 0,
                "notes": ["分镜里没有解析到 SHOT 条目，无法预排。"]}
    tracks = _music.parse(music_text or "")
    first_id, last_id = shots[0]["id"], shots[-1]["id"]
    seen_cast: set = set()

    # 逐镜归类 → 同规则连续镜合并成一个槽位
    raw: List[List[dict]] = []
    for s in shots:
        rule = _rule_of(s, first_id, last_id, seen_cast)
        s["_rule"] = rule
        if raw and raw[-1][0]["_rule"] == rule:
            raw[-1].append(s)
        else:
            raw.append([s])

    slots: List[dict] = []
    for group in raw:
        rule = group[0]["_rule"]
        seconds = sum(g["seconds"] or 0 for g in group)
        title = _RULE_TITLES.get(rule, "场景铺底")
        if rule == "character":
            title = f"{group[0].get('_new_char', '')}登场"
        slots.append({
            "title": title,
            "rule": rule,
            "shots": [g["id"] for g in group],
            "seconds": seconds,
            "suggest": _suggest(rule, tracks, f"{title} {_reason(rule, group)}"),
            "reason": _reason(rule, group),
        })

    notes: List[str] = []
    if not tracks:
        notes.append("《配乐方案.md》未解析到 MUSIC-* 曲库条目：先生成全剧配乐再落位。")
    if len(slots) > 8:
        notes.append(f"预排 {len(slots)} 个槽位偏多，模型可把相邻同类场景铺底合并，落位单保留 ≤8 条为宜。")
    return {"slots": slots, "shot_count": len(shots), "notes": notes}


def _reason(rule: str, group: List[dict]) -> str:
    head = group[0]
    if rule == "opening":
        return "集开场，建立本集情绪起点"
    if rule == "ending":
        return "集尾钩子收束，留悬念 sting"
    if rule == "silence":
        return "镜头声明留白/静默，音乐同步让位"
    if rule == "combat":
        return f"打戏段（{head['id']} 起 {len(group)} 镜）"
    if rule == "climax":
        return "叙事目的含高潮/反转节点"
    if rule == "character":
        return f"{head.get('_new_char', '角色')}首次登场，用角色主题动机"
    return "常规场景铺底，对白下不抢戏"


def render_plan(plan: dict) -> str:
    """把预排渲染成给模型看的 markdown 区块。"""
    slots = plan.get("slots") or []
    if not slots:
        return ""
    out = ["### 系统预排（规则引擎产出，零成本；选曲可微调，镜头区间不要改）"]
    for i, s in enumerate(slots, 1):
        suggest = s["suggest"] or "（曲库该类型缺位，可从最接近类型选或留待补曲）"
        out.append(
            f"{i}. **{s['title']}**：{' ~ '.join(s['shots'])}"
            f"（合计 {s['seconds']:g}s）→ 建议 {suggest}｜触发：{s['reason']}"
        )
    for n in plan.get("notes") or []:
        out.append(f"> {n}")
    return "\n".join(out)


def plan_note() -> str:
    """music-cue 阶段的输出格式硬约束（写进「本次任务」）。"""
    return "\n".join([
        "【配乐落位：本次任务的输出范围与硬格式】",
        "这份文档是集级 `剧集/<EP>/配乐落位.md`，把全剧曲库的 MUSIC-* 映射到本集分镜区间；"
        "**不写新曲、不改分镜、不输出 MUSIC-* 正文**（曲子本体在《配乐方案.md》）。",
        "结构：一级标题 `# 配乐落位 · <EP>`，之后顺次写 `## CUE-<EP>-001 · <名称>` 条目"
        "（编号从 001 递增、全角中点带名称、全文不重复）。",
        "每条严格按下面字段（字段名一字不差，不加括号、不重复）：",
        "## CUE-EP001-001 · 开场铺底",
        "- 镜头：SHOT-EP001-001 ~ SHOT-EP001-002",
        "- 时长：13s",
        "- 曲目：MUSIC-05",
        "- 进出：淡入 1.5s，段末淡出 2s",
        "- 强度：30%",
        "- 触发：集开场，情绪铺垫",
        "硬性纪律：",
        "1. 镜头区间必须是本集《分镜.md》里真实存在、按镜号顺序连续的 SHOT-*；"
        "`时长` 必须等于区间内各 SHOT `- 时长：` 之和（本阶段时长是区间和，不受单镜档位限制）。",
        "2. `曲目` 只能写《配乐方案.md》已有的 MUSIC-* 编号；静默槽位写 `无`（仅限触发为留白/静默的条目）。",
        "3. 以上方系统预排为底稿：镜头区间与触发理由照用；选曲可在同类型内换更贴合的一首；"
        "相邻同类的常规铺底可合并，落位单以 3–8 条为宜；集开场与集尾钩子两条必须保留。",
        "4. `进出` 写淡入/淡出秒数或急停，`强度` 写百分比（铺底 20–40%、情绪 50–75%、高潮 80–95%、静默 0%）。",
        "5. 只输出这份 Markdown 正文，从 `# 配乐落位` 开始，不要前言、解释或代码围栏。",
    ])


# ─────────────────────────── 门禁 ───────────────────────────

def check(text: str, music_text: str = "", storyboard_text: str = "") -> List[_lint.Issue]:
    """落位单自洽性检查。

    - CU-001 曲目必须存在于曲库（blocker；曲库文档缺失时降级跳过，不把阶段卡死）
    - CU-002 镜头必须存在于本集分镜（blocker；分镜缺失时跳过）
    - CU-003 时长 = 区间内 SHOT 时长之和（warning，容许四舍五入误差）
    - CU-004 同一 SHOT 不得被两条 CUE 重复占用（warning）
    - CU-005 集开场与集尾镜头必须被覆盖（warning）
    - CU-006 必填字段齐全：镜头/时长/曲目/触发；进出/强度 缺失也提示（warning）
    """
    out: List[_lint.Issue] = []
    entries = parse(text)

    def add(wid: str, level: str, msg: str, fix: str, ref: str = "") -> None:
        out.append(_lint.Issue(
            id=wid, level=level, source="sidecar", doc=DOC_NAME, ref=ref,
            stage="music-cue", message=msg, fix=fix,
        ))

    if not entries:
        if (text or "").strip():
            add("CU-004", "warning", "没有解析到任何 `## CUE-...` 落位条目",
                "按 `## CUE-EP001-001 · <名称>` 格式编写落位条目")
        return out

    book_ids = {m["id"] for m in _music.parse(music_text or "")} if (music_text or "").strip() else None
    shots = parse_shots(storyboard_text or "")
    shot_ids = {s["id"] for s in shots}
    shot_sec = {s["id"]: s["seconds"] for s in shots}
    first_id = shots[0]["id"] if shots else ""
    last_id = shots[-1]["id"] if shots else ""

    seen_ids: set = set()
    shot_owners: Dict[str, str] = {}
    for e in entries:
        eid = e["id"]
        if not _ID_OK.match(eid) or eid in seen_ids:
            add("CU-001", "blocker",
                f"{eid}：编号须为大写 A-Z0-9- 且本集唯一",
                "改成如 CUE-EP001-001 的唯一大写编号", eid)
        seen_ids.add(eid)

        # 必填字段
        if not e["shots"]:
            add("CU-002", "blocker", f"{eid}：缺 `- 镜头：` 字段或没有 SHOT 编号",
                "写 `- 镜头：SHOT-EP001-001 ~ SHOT-EP001-002`（单镜可只写一个编号）", eid)
        if e["duration"] is None:
            add("CU-003", "warning", f"{eid}：缺 `- 时长：`",
                "写区间内各 SHOT 时长之和，如 `- 时长：13s`", eid)
        if not e["music_field"]:
            add("CU-001", "blocker", f"{eid}：缺 `- 曲目：` 字段",
                "写曲库已有的 `- 曲目：MUSIC-05`（静默条目写 `无`）", eid)
        if not e["trigger"]:
            add("CU-006", "warning", f"{eid}：缺 `- 触发：`",
                "写清这条落位的剧情触发理由", eid)
        if not e["inout"] or not e["intensity"]:
            miss = "、".join(k for k, v in (("进出", e["inout"]), ("强度", e["intensity"])) if not v)
            add("CU-006", "warning", f"{eid}：缺 {miss}",
                "补 `- 进出：淡入…` 与 `- 强度：NN%`", eid)

        # 曲目存在性（曲库缺失时整条跳过，不冤枉落位单）
        if book_ids is not None and e["music"] and e["music"] not in book_ids:
            add("CU-001", "blocker", f"{eid}：曲目 {e['music']} 不在《配乐方案.md》曲库中",
                "改成曲库已有的 MUSIC-* 编号，或先补写该曲目", eid)
        if book_ids is not None and not e["music"] and "无" not in e["music_field"]:
            add("CU-001", "blocker", f"{eid}：`曲目` 未指向有效 MUSIC-*",
                "写曲库编号；仅静默条目可写 `无`", eid)

        # 镜头存在性（分镜缺失时跳过）
        if shot_ids:
            bad = [s for s in e["shots"] if s not in shot_ids]
            if bad:
                add("CU-002", "blocker",
                    f"{eid}：镜头 {', '.join(bad[:3])} 不存在于本集分镜",
                    "改成《分镜.md》里真实存在的 SHOT-* 编号", eid)
            # 时长吻合
            if e["duration"] is not None and not bad:
                total = sum(shot_sec.get(s) or 0 for s in e["shots"])
                if total and abs(total - e["duration"]) > 0.01:
                    add("CU-003", "warning",
                        f"{eid}：时长 {e['duration']:g}s ≠ 区间 SHOT 时长之和 {total:g}s",
                        f"改成 `{total:g}s`（区间内各 SHOT 时长之和）", eid)
            for s in e["shots"]:
                shot_owners.setdefault(s, eid)
                if shot_owners[s] != eid:
                    add("CU-004", "warning",
                        f"{s} 同时被 {shot_owners[s]} 与 {eid} 占用",
                        "一个镜头只归一条 CUE；需要叠两层时拆分说明，不重复占区间", eid)

    # 覆盖检查
    if shot_ids and entries:
        covered = {s for e in entries for s in e["shots"]}
        missing = [s for s in (first_id, last_id) if s and s not in covered]
        if missing:
            add("CU-005", "warning",
                f"集开场/集尾镜头未被覆盖：{'、'.join(missing)}",
                "补开场铺底与集尾钩子两条 CUE（预排已给出建议）")
    return out


def context_for(proj, episode: str) -> str:
    """music-cue 阶段的上下文：曲库节选 + 规则引擎预排。"""
    from .stages import BY_ID

    blocks: List[str] = []
    book = proj.read_doc(BY_ID["music"], episode)
    if (book or "").strip():
        blocks.append(f"### 全剧曲库《配乐方案.md》（节选 6000 字）\n{book[:6000]}")
    else:
        blocks.append("### 全剧曲库《配乐方案.md》\n（尚未建立：请先在「全剧音乐」页生成曲库，再回来落位。）")

    sb = proj.read_doc(BY_ID["storyboard"], episode)
    plan = plan_slots(sb, book)
    rendered = render_plan(plan)
    if rendered:
        blocks.append(rendered)
    elif sb.strip():
        blocks.append("### 系统预排\n（分镜存在但未解析出 SHOT 条目，请按分镜实际镜头手工落位。）")
    else:
        blocks.append("### 系统预排\n（本集《分镜.md》为空或未通过，先完成分镜再落位。）")

    return "\n\n".join(blocks)


def status(proj, episode: str = "") -> dict:
    """给前端「音乐 → 落位单」视图的数据：条目、时间轴、预排对照与问题单。

    - 已有《配乐落位.md》有效内容：`exists=True`，返回解析后的 CUE 条目 +
      按镜头铺好的时间轴（每镜归属哪条 CUE、曲目五类着色用 `music_kind`）。
    - 尚未生成：`exists=False`，仍返回规则引擎预排与分镜镜头，供界面
      「未生成也能量化预览」并一键生成。
    """
    from .project import is_skeleton_text
    from .stages import BY_ID

    ep = episode or (proj.episodes()[0] if proj.episodes() else "EP001")
    text = proj.read_doc(BY_ID["music-cue"], ep)
    book = proj.read_doc(BY_ID["music"], ep)
    sb = proj.read_doc(BY_ID["storyboard"], ep)

    has_doc = bool(text.strip()) and not is_skeleton_text(text) and "## CUE-" in text
    entries = parse(text) if has_doc else []
    book_tracks = {m["id"]: m for m in _music.parse(book or "")}
    shots = parse_shots(sb or "")

    # 镜头 → CUE 归属（重叠时先到先得，重叠本身由 CU-004 报出）
    owner: Dict[str, dict] = {}
    for e in entries:
        for s in e["shots"]:
            owner.setdefault(s, e)

    shots_out = []
    covered = 0.0
    for s in shots:
        e = owner.get(s["id"])
        secs = s["seconds"] or 0.0
        if e:
            covered += secs
        track = book_tracks.get(e["music"]) if e else None
        shots_out.append({
            "id": s["id"],
            "title": s["title"],
            "seconds": secs,
            "cue": e["id"] if e else "",
            "cue_title": e["title"] if e else "",
            "music": (e or {}).get("music", ""),
            "music_kind": (track or {}).get("kind_bucket", "") if e else "",
            "music_title": (track or {}).get("title", "") if e else "",
        })

    plan = plan_slots(sb or "", book or "")
    return {
        "scope": "episode",
        "stage": "music-cue",
        "doc": f"剧集/{ep}/{DOC_NAME}",
        "ep": ep,
        "exists": has_doc,
        "book_exists": bool(book_tracks),
        "count": len(entries),
        "chars": len(text or ""),
        "entries": [
            {**e, "music_kind": (book_tracks.get(e["music"]) or {}).get("kind_bucket", ""),
             "music_title": (book_tracks.get(e["music"]) or {}).get("title", "")}
            for e in entries
        ],
        "issues": [i.to_dict() for i in check(text or "", book or "", sb or "")],
        "plan": plan.get("slots") or [],
        "plan_notes": plan.get("notes") or [],
        "shots": shots_out,
        "total_seconds": sum(x["seconds"] for x in shots_out),
        "covered_seconds": covered,
        "kinds": _music.KINDS,
    }
