"""全剧配乐提示词（`MUSIC-*` 文本条目）：书级《配乐方案.md》的解析、lint、摘要与提示词。

核心理念：**配乐是贯穿整部剧的全局资产，不是每一集各写一套的东西。**
- 全剧唯一文档：`项目开发/配乐方案.md`（书级阶段 `music` 的 `book_rel`），所有集共用。
- 结构：文首 `## 音乐总纲`（声音基调、核心动机 Leitmotif、乐器色板、铺乐与留白原则），
  之后顺次写 `## MUSIC-01 · <名称>` 曲库条目（编号不带集号），分为五类：
  主题曲 / 角色主题 / 情绪配乐 / 插曲 / 转场音乐。
- 《视频提示词.md》只写 MOTION / GROUP 视频条目，不再附 MUSIC-*（避免按集重复造音乐、
  挤占视频提示词输出预算）。老项目《视频提示词.md》里已有的 `MUSIC-*` 仍可被解析与导出。

边界：这里只处理**提示词文本**，不调音乐/音频生成接口。
条目格式兼容官方 `short-drama-video-prompts/references/format-spec.md` 第五节：
    ## MUSIC-01 · 主题曲《追光》
    - 类型：主题曲
    - 使用时机：片头全曲、主角重大抉择与季末高潮
    - 剧情作用：...
    - 情绪与乐器：...
    - 禁用：...
    ### 可复制提示词
    > ...
"""

from __future__ import annotations

import re
from typing import Dict, List

from . import lint as _lint

KINDS = ["主题曲", "角色主题", "情绪配乐", "插曲", "转场音乐"]
LEGACY_KINDS = ["主题曲", "插曲", "过渡音乐", "背景音乐"]
DOC_REL = "项目开发/配乐方案.md"
DOC_NAME = "配乐方案.md"

_HEAD = re.compile(r"^##[ \t]+(MUSIC-[A-Za-z0-9-]+)([^\n]*)$")
_SUB = re.compile(r"^###[ \t]+(.+?)[ \t]*$")
_FIELD = re.compile(r"^\s*[-*]\s*\**([^：:*\n]+?)\**\s*[:：]\s*(.+?)\s*$")
_QUOTE = re.compile(r"^\s{0,3}>[ \t]?(.*)$")
_SHOT = re.compile(r"\bSHOT-[A-Z0-9-]+\b")
_SLOT = re.compile(r"\b(?:REF|PLAN)-[A-Z0-9-]+\b", re.I)
_ID_OK = re.compile(r"^MUSIC-[A-Z0-9-]+$")


def _classify(name: str, fields: Dict[str, str]) -> str:
    """显式写了 `- 类型：` 时优先按五类标准归类；否则走关键词兼容旧稿。"""
    explicit = (fields.get("类型") or "").strip()
    if explicit:
        for k in KINDS:
            if k in explicit:
                return k
        if any(w in explicit for w in ("片头", "片尾", "主题")):
            return "主题曲"
        if any(w in explicit for w in ("角色", "人物", "势力", "动机")):
            return "角色主题"
        if "插曲" in explicit:
            return "插曲"
        if any(w in explicit for w in ("转场", "过渡", "桥接")):
            return "转场音乐"
        return "情绪配乐"

    blob = (name + " " + (fields.get("剧情作用") or "") + " " + (fields.get("用途") or "")).lower()
    if "主题曲" in blob or "theme" in blob or "片头曲" in blob or "片尾曲" in blob:
        return "主题曲"
    if "角色主题" in blob or "人物主题" in blob:
        return "角色主题"
    if "插曲" in blob or "insert" in blob:
        return "插曲"
    if "过渡" in blob or "转场" in blob or "桥接" in blob or "衔接" in blob:
        # 旧稿无显式类型字段时保留旧类名，避免老数据展示跳变
        return "过渡音乐" if not fields.get("使用时机") else "转场音乐"
    if "背景" in blob or "铺底" in blob or "bgm" in blob or "underscore" in blob:
        return "背景音乐" if not fields.get("使用时机") else "情绪配乐"
    return "未分类"


def _kind_bucket(kind: str) -> str:
    """把新旧 kind 归到五类标准桶，用于 by_kind 统计与前端筛选计数。"""
    if kind in KINDS:
        return kind
    if kind in ("背景音乐",):
        return "情绪配乐"
    if kind in ("过渡音乐",):
        return "转场音乐"
    return kind


def _quote_block(lines: List[str]) -> str:
    out: List[str] = []
    for ln in lines:
        m = _QUOTE.match(ln)
        if m:
            out.append(m.group(1).rstrip())
        elif out and not ln.strip():
            out.append("")
        elif out:
            break
    return "\n".join(out).strip()


def parse(text: str) -> List[dict]:
    """从配乐文档（或旧版视频提示词）里抽出全部 `## MUSIC-...` 条目。"""
    lines = (text or "").splitlines()
    chunks: List[tuple] = []
    cur = None
    for i, ln in enumerate(lines):
        m = _HEAD.match(ln)
        if m:
            if cur:
                chunks.append(cur)
            cur = (m.group(1), m.group(2).strip(), i)
            continue
        if cur and ln.startswith("## "):
            chunks.append(cur)
            cur = None
    if cur:
        chunks.append(cur)

    out: List[dict] = []
    for mid, tail, start in chunks:
        title = tail.lstrip("·•:：").strip()
        end = len(lines)
        for j in range(start + 1, len(lines)):
            if lines[j].startswith("## "):
                end = j
                break
        body_lines = lines[start + 1 : end]
        fields: Dict[str, str] = {}
        in_prompt = False
        prompt_lines: List[str] = []
        for ln in body_lines:
            ms = _SUB.match(ln)
            if ms:
                in_prompt = "提示词" in ms.group(1)
                continue
            if in_prompt:
                prompt_lines.append(ln)
                continue
            mf = _FIELD.match(ln)
            if mf:
                fields[mf.group(1).strip().strip("*").strip()] = mf.group(2).strip()
        prompt = _quote_block(prompt_lines)
        kind = _classify(title, fields)
        usage = fields.get("使用时机") or fields.get("区间") or fields.get("铺乐区间") or ""
        rng = fields.get("区间") or fields.get("铺乐区间") or usage
        out.append({
            "id": mid,
            "title": title,
            "label": f"{mid} · {title}" if title else mid,
            "kind": kind,
            "kind_bucket": _kind_bucket(kind),
            "usage": usage,
            "range": rng,
            "role": fields.get("剧情作用") or fields.get("用途") or "",
            "mood": fields.get("情绪与乐器") or "",
            "forbid": fields.get("禁用") or "",
            "prompt": prompt,
            "shots": _SHOT.findall(fields.get("区间") or ""),
        })
    return out


def parse_overview(text: str) -> str:
    """提取文首 `## 音乐总纲` 小节正文（不含标题行，遇到下一个 `## ` 标题即止）。"""
    lines = (text or "").splitlines()
    out: List[str] = []
    collecting = False
    for ln in lines:
        s = ln.strip()
        if s.startswith("## "):
            if collecting:
                break
            collecting = "音乐总纲" in s and not _HEAD.match(ln)
            continue
        if collecting:
            out.append(ln.rstrip())
    return "\n".join(out).strip()


def _opt_out(text: str, kind: str) -> bool:
    """允许文档显式声明某类本片不需要（例如纯写实剧没有插曲）。"""
    short = kind.replace("音乐", "")
    pat = rf"(?:{re.escape(kind)}|{re.escape(short)})[^\n。；]{{0,12}}不需要|不需要[^\n。；]{{0,8}}(?:{re.escape(kind)}|{re.escape(short)})"
    return bool(re.search(pat, text or ""))


def check(text: str, storyboard_text: str = "", book: bool = False) -> List[_lint.Issue]:
    """对 MUSIC-* 条目跑自有确定性规则，全部只给 warning（结构门禁由 project 把守）。

    - `book=True`：全剧《配乐方案.md》模式。按五类曲库检查「使用时机」等字段，不查单集 SHOT 区间，
      只温和提示是否缺主题曲/情绪配乐。
    - `book=False`：旧版《视频提示词.md》内嵌 MUSIC 兼容检查（保留 MU-003 镜头区间核对与四类覆盖提示）。
    """
    out: List[_lint.Issue] = []
    doc = DOC_NAME if book else "视频提示词.md"
    stage_id = "music" if book else "video-prompts"
    entries = parse(text)
    shot_ids = set(_SHOT.findall(storyboard_text or ""))

    def warn(wid: str, msg: str, fix: str = "", ref: str = "") -> None:
        out.append(_lint.Issue(
            id=wid, level="warning", source="sidecar", doc=doc, ref=ref,
            stage=stage_id, message=msg, fix=fix,
        ))

    if not entries and not (text or "").strip():
        if not book:
            warn("MU-004", "还没有配乐提示词（MUSIC-*）条目",
                 "全剧配乐统一在「全剧音乐」页生成，写在项目级《配乐方案.md》")
        return out

    seen = set()
    for e in entries:
        eid = e["id"]
        if not _ID_OK.match(eid) or eid in seen:
            warn("MU-001", f"{eid}：编号须为大写 A-Z0-9- 且全剧唯一",
                 "改成如 MUSIC-01、MUSIC-02 的唯一大写编号（不带集号）", eid)
        seen.add(eid)
        if not e["title"]:
            warn("MU-001", f"{eid}：标题缺少名称", f"写成 `## {eid} · 主题曲《…》` 带 `· <名称>` 的形式", eid)

        if book:
            missing = [k for k, v in (("类型", e["kind"] if e["kind"] != "未分类" else ""),
                                      ("使用时机", e["usage"]), ("剧情作用", e["role"]),
                                      ("情绪与乐器", e["mood"]), ("禁用", e["forbid"])) if not v]
        else:
            missing = [k for k, v in (("区间", e["range"]), ("剧情作用", e["role"]),
                                      ("情绪与乐器", e["mood"]), ("禁用", e["forbid"])) if not v]
        if missing:
            fix = ("按 `- 类型：` `- 使用时机：` `- 剧情作用：` `- 情绪与乐器：` `- 禁用：` 补齐，字段名后不加括注"
                   if book else "按 `- 区间：` `- 剧情作用：` `- 情绪与乐器：` `- 禁用：` 补齐，字段名后不加括注")
            warn("MU-002", f"{eid}：缺少字段 {'、'.join(missing)}", fix, eid)
        if not e["prompt"]:
            warn("MU-001", f"{eid}：`### 可复制提示词` 为空",
                 "在该小节放唯一一段顶格 `> ` 引用块，只写简体中文配乐提示词正文", eid)
        elif len(re.findall(r"[\u3400-\u9fff]", e["prompt"])) < 15:
            warn("MU-008", f"{eid}：配乐提示词中文内容偏少（可能是旧英文稿）",
                 "提示词已统一为简体中文，重跑全剧配乐或直接改写该段提示词为中文（纯音乐类结尾写「纯音乐、无人声」，人声主题曲写人声方向）", eid)
        if book and _SHOT.search(e["usage"] or ""):
            warn("MU-003", f"{eid}：`使用时机` 里写了单集镜头编号 {(_SHOT.findall(e['usage']) or [''])[0]}",
                 "全剧曲库写通用使用情境（如「反派登场」「集尾悬念收束」），具体镜头区间留给剪辑时按曲库映射", eid)
        if not book and shot_ids and e["shots"]:
            bad = [s for s in e["shots"] if s not in shot_ids]
            if bad:
                warn("MU-003", f"{eid}：区间引用了分镜里不存在的镜头 {'、'.join(bad[:3])}",
                     "区间里的 SHOT 编号要与分镜表一致", eid)
        body_chunk = "\n".join([e["usage"], e["role"], e["mood"], e["prompt"]])
        if _SLOT.search(body_chunk):
            warn("MU-007", f"{eid}：配乐条目里不要引用 REF-/PLAN- 参考图槽位",
                 "配乐只写使用时机与音乐描述，删掉 REF-/PLAN- 编号", eid)

    present = {e["kind_bucket"] for e in entries}
    if book:
        if not entries:
            warn("MU-004", "《配乐方案.md》里还没有 MUSIC-* 曲库条目",
                 "在「音乐总纲」之后按 `## MUSIC-01 · <名称>` 编写全剧曲库条目")
        else:
            missing_kinds = [k for k in ("主题曲", "情绪配乐") if k not in present and not _opt_out(text, k)]
            if missing_kinds:
                warn("MU-005", f"全剧核心曲库建议补充：{'、'.join(missing_kinds)}",
                     "主题曲与情绪配乐是贯穿全剧的支柱，建议各至少有 1 首；角色主题/插曲/转场音乐按剧型选配")
    else:
        legacy_present = {e["kind"] for e in entries}
        missing_kinds = [k for k in LEGACY_KINDS if k not in legacy_present and not _opt_out(text, k)]
        if not entries:
            warn("MU-004", "还没有配乐提示词（MUSIC-*）条目",
                 "配乐提示词现统一在项目级《配乐方案.md》维护，也可手工添加")
        elif missing_kinds:
            warn("MU-005", f"配乐提示词未覆盖类型：{'、'.join(missing_kinds)}",
                 "旧稿按四类提示；新项目配乐统一在全剧《配乐方案.md》维护")
    return out


def status(proj, episode: str = "") -> dict:
    """给项目详情与前端「全剧音乐」面板用的摘要。

    - 全剧《配乐方案.md》已有有效内容：`exists=True`，展示全剧曲库与音乐总纲（跨集一致）。
    - 尚未建立全剧文档：回退汇集各集旧《视频提示词.md》里的 MUSIC-* 条目供查看复制，
      返回 `exists=False`、`from_legacy=True`，前端据此提示「当前是旧稿汇集，尚未生成全剧统一方案」。
    """
    from .project import is_skeleton_text
    from .stages import BY_ID

    ep0 = episode or (proj.episodes()[0] if proj.episodes() else "EP001")
    p = proj.doc_path(BY_ID["music"], ep0)
    text = p.read_text(encoding="utf-8") if p.is_file() else ""
    has_book_doc = bool(text.strip()) and not is_skeleton_text(text) and "## MUSIC-" in text

    base = {
        "scope": "project",
        "doc_rel": DOC_REL,
        "stage": "music",
        "exists": has_book_doc,
        "ep": ep0,
        "kinds": list(KINDS),
    }
    if has_book_doc:
        entries = parse(text)
        issues = check(text, book=True)
        by_kind = {k: 0 for k in KINDS}
        for e in entries:
            b = e["kind_bucket"]
            if b in by_kind:
                by_kind[b] += 1
        present = set(by_kind.keys()) & {e["kind_bucket"] for e in entries}
        missing_kinds = [k for k in ("主题曲", "情绪配乐") if k not in present and not _opt_out(text, k)]
        return {
            **base,
            "count": len(entries),
            "chars": len(text.strip()),
            "overview": parse_overview(text),
            "by_kind": by_kind,
            "missing_kinds": missing_kinds,
            "from_legacy": False,
            "legacy_count": 0,
            "entries": entries,
            "issues": [i.to_dict() for i in issues],
        }

    # 兼容旧项目：汇集各集《视频提示词.md》里的旧配乐条目，去重（优先保留靠前集）
    legacy_entries: List[dict] = []
    seen_ids = set()
    try:
        eps = proj.episodes()
    except Exception:  # noqa: BLE001
        eps = []
    for ep in eps:
        vp_text = proj.read_doc(BY_ID["video-prompts"], ep)
        for e in parse(vp_text):
            if e["id"] in seen_ids:
                continue
            seen_ids.add(e["id"])
            legacy_entries.append({**e, "from_legacy": True, "source_ep": ep})
    by_kind = {k: 0 for k in KINDS}
    for e in legacy_entries:
        b = e["kind_bucket"]
        if b in by_kind:
            by_kind[b] += 1
    return {
        **base,
        "count": len(legacy_entries),
        "chars": 0,
        "overview": "",
        "by_kind": by_kind,
        "missing_kinds": [],
        "from_legacy": bool(legacy_entries),
        "legacy_count": len(legacy_entries),
        "entries": legacy_entries,
        "issues": [],
    }


def vp_no_music_note() -> str:
    """video-prompts 阶段：明确不再在《视频提示词.md》末尾附配乐条目。"""
    return (
        "【配乐不在本文件编写】配乐是贯穿全剧的全局资产，统一由项目级《项目开发/配乐方案.md》维护。"
        "本次只写 `MOTION-*`（及可选 `GROUP-*`）条目；**不要在文档末尾或中间写任何 `## MUSIC-` 配乐条目**，"
        "也不要另起「配乐方案/配乐提示词」小节。"
    )


def book_prompt_note() -> str:
    """music 阶段（全剧配乐）：全剧曲库与总纲的输出格式硬约束。"""
    return "\n".join([
        "【全剧配乐方案：本次任务的输出范围与硬格式】",
        "这份文档是 `项目开发/配乐方案.md`，**整本书/整部剧所有分集共用这一份**，不是某一集的配乐。"
        "即使项目简报里提到「当前分集 EP001」，也绝不把内容写成 EP001 专属配乐或按集重复列曲。",
        "结构严格只有两部分（按此顺序）：",
        "1. `# 全剧配乐方案` 一级标题 + `## 音乐总纲` 小节：写清全剧声音基调、核心主题动机（Leitmotif，给出音程/节奏/代表乐器特征）、"
        "主力乐器编制与调性/BPM 色板、全剧铺乐与留白原则（何时静默、何时进主题）、片头片尾与集尾钩子的用乐规范。"
        "小节内写普通段落或少量短句，**不要使用 `## MUSIC-` 标题**。",
        "2. 紧接其后顺次写 6–10 条全剧曲库条目（至少 4 条），标题格式 `## MUSIC-01 · <曲名/主题名>`（编号从 01 递增，**不带 EP 集号**，只用大写字母/数字/连字符）。",
        "   分类只从这五类里选（写在 `- 类型：` 字段值里，一字不差）：**主题曲、角色主题、情绪配乐、插曲、转场音乐**。",
        "   - 主题曲 1–2 首（含全剧主主题，片尾曲可单列一首主题曲）、角色主题 1–3 首（主角/对手动机及变奏）、情绪配乐 3–5 首（按本剧主情绪铺底，如悬疑/热血/虐心/温情）、插曲 0–2 首（剧型需要才写）、转场音乐 1–2 首（含集尾钩子 sting）。",
        "   - 不要为了凑类硬塞不适合剧型的插曲；所有曲目必须共享音乐总纲里的核心动机或音色色板，形成统一听觉世界。",
        "每条严格按下面的字段与引用块格式（字段名一字不差、不加括号、不重复）：",
        "## MUSIC-01 · 主题曲《追光》",
        "- 类型：主题曲",
        "- 使用时机：片头全曲、主角重大抉择与季末高潮；日常集只在情绪顶点后露出 8 小节动机",
        "- 剧情作用：确立全剧精神内核，成为观众听到前奏就想起主角的声音标识",
        "- 情绪与乐器：冷峻克制转昂扬，D 小调，92 BPM，独奏钢琴四音动机开场，弦乐群渐强，后段铜管与定音鼓推起",
        "- 禁用：人声歌词与哼唱、欢快鼓点、电子舞曲高频音色",
        "### 可复制提示词",
        "> 冷峻电影感主题配乐，小调，92 BPM，独奏钢琴四音动机开场，弦乐群固定音型铺底渐强，暖色铜管与定音鼓在中后段层层推起，四小节引子进入完整发展并在高潮后干净收束回落，纯音乐、无人声，不要电子舞曲高频合成器主音，不要欢快鼓点。",
        "   （上例为纯音乐主题曲；**人声主题曲**示例：`冷峻转昂扬的都市主题曲，D 小调 92 BPM，钢琴动机开场，清澈女声主唱第二段进唱，弦乐群与定音鼓层层推起，高潮后人声渐隐干净收束，不要说唱。`）",
        "硬性纪律：",
        "1. 禁止输出任何 `MOTION-` / `GROUP-` / `SHOT-` 条目或分镜镜头号区间；`使用时机` 写全剧通用的剧情情境与情绪场景（如「反派亮底牌时」「真相揭开前的压抑对峙」「集尾反转钩子收束」）。",
        "2. `### 可复制提示词` 小节内**只放一段顶格 `> ` 简体中文引用块**（60–120 字），顺序：曲风 → 情绪与调式 → BPM → 核心乐器/音色 → 结构/起伏 → （可选）制作质感 → 收尾方式 → 尾段（纯音乐类写「纯音乐、无人声」；主题曲人声版写人声方向与进退）及中文禁用项（如「不要鼓点」「不要说唱」）。"
        "「制作质感」为可选半句（5–15 字混音质地，如「干净现代混音、低频温暖」），不写不破格式。"
        "不要写英文句子，不要写 `REF-` / `PLAN-` 编号（BPM、D 小调等记法与乐器专名可保留通用符号）。",
        "3. 写的是**全剧可反复使用的完整配乐母带提示词**（描述 60–150 秒完整起承转合，铺底类可注明「可持续铺底、便于无缝循环或淡入淡出」），不是某 5 秒镜头的音效切片。风格与乐器措辞可参考 `music-tags.md` 的中文栏。",
        "4. 歌词纪律（分类型）：**主题曲（含片尾曲）允许人声**——歌词优先用用户来稿，无来稿可原创（片头/片尾曲不是剧情台词，不进剧本契约），提示词改写人声方向与进退（如「清澈女声主唱、第二段进唱、高潮后渐隐」），不写「纯音乐、无人声」；"
        "其余四类（角色主题/情绪配乐/插曲/转场音乐）一律写「纯音乐、无人声」——它们铺在对白之下，人声抢戏。来稿或剧本唱词原字保留、不改写；歌词本体交给生成环节（平台按描述原创或贴用户来稿），本文档只承载风格提示词。",
        "5. 只输出这份 Markdown 正文，从 `# 全剧配乐方案` 开始，不要前言、解释或代码围栏。",
    ])


def context_for(proj, episode: str) -> str:
    """为全剧配乐组装剧情与基调上下文（有多少读多少，不要求分镜/视频提示词已完成）。"""
    from .stages import BY_ID

    budget = 18000
    blocks: List[str] = []

    def clip(label: str, text: str, cap: int) -> None:
        text = (text or "").strip()
        if text:
            blocks.append(f"### {label}\n{text[:cap]}")

    eps = proj.episodes()
    # 优先 EP001 的滚动分集大纲（覆盖首批集区间），再补当前集大纲（若不同）
    dev_eps = []
    for e in (["EP001", episode] if episode else ["EP001"]):
        if e and e not in dev_eps:
            dev_eps.append(e)
    for e in dev_eps:
        clip(f"{e} 分集大纲（节选）", proj.read_doc(BY_ID["develop"], e), 5500)
    # 找任意一份已写导演定调
    for e in (["EP001"] + eps):
        d = proj.read_doc(BY_ID["director"], e)
        if d.strip():
            clip(f"{e} 导演定调（视听与母题基调）", d, 4500)
            break
    # 剧本节选
    for e in (["EP001"] + eps):
        w = proj.read_doc(BY_ID["write"], e)
        if w.strip():
            clip(f"{e} 分集剧本（前段节选，感受对白与情绪节奏）", w, 3500)
            break
    # 对标拆解（书级）
    bench = proj.read_doc(BY_ID["breakdown"], episode or (eps[0] if eps else "EP001"))
    clip("对标拆解（声音/节奏参照）", bench, 2500)

    # 旧按集 MUSIC 草稿作为气质参考
    legacy_lines: List[str] = []
    for e in eps[:6]:
        for m in parse(proj.read_doc(BY_ID["video-prompts"], e)):
            legacy_lines.append(f"- {m['id']}《{m['title']}》（{m['kind']}）：{m['prompt'][:180]}")
            if len(legacy_lines) >= 10:
                break
        if len(legacy_lines) >= 10:
            break
    if legacy_lines:
        clip("此前分散在各集的配乐草稿（仅供理解题材气质，请重新统一设计，勿照搬集号）",
             "\n".join(legacy_lines), 2500)

    out = "\n\n".join(blocks)
    return ("## 全剧剧情与基调参考（配乐设计依据）\n" + out)[:budget] if out else ""
