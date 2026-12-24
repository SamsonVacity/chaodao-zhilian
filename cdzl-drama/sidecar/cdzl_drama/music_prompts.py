"""剧情配乐提示词（`MUSIC-*` 文本条目）：解析、确定性 lint 与状态摘要。

边界：这里只处理**提示词文本**，不调音乐/音频生成接口。
格式遵循官方 `short-drama-video-prompts/references/format-spec.md` 第五节：
    ## MUSIC-EP001-01 · 主题曲《追光》
    - 区间：全片或 SHOT-EP001-001 至 SHOT-EP001-006（约 22s）
    - 剧情作用：...
    - 情绪与乐器：...
    - 禁用：...
    ### 可复制提示词
    > ...

官方 checker 对本区的硬要求（不能让它们变 blocker）：
- 标题必须 `## MUSIC-... · <名称>`（名称非空，ID 大写 A-Z0-9-、不重复）；
- 字段名不能带括注、同一条目内字段不能重复（只写 4 个标准字段名最稳）；
- `### 可复制提示词` 有且只有一个非空引用块；正文不写 `- ` 列表行；
- 不引用 `REF-` / `PLAN-` 槽位（避免触发参考图槽位校验）。
"""

from __future__ import annotations

import re
from typing import Dict, List

from . import lint as _lint

KINDS = ["主题曲", "插曲", "过渡音乐", "背景音乐"]

_HEAD = re.compile(r"^##[ \t]+(MUSIC-[A-Za-z0-9-]+)([^\n]*)$")
_SUB = re.compile(r"^###[ \t]+(.+?)[ \t]*$")
_FIELD = re.compile(r"^\s*[-*]\s*\**([^：:*\n]+?)\**\s*[:：]\s*(.+?)\s*$")
_QUOTE = re.compile(r"^\s{0,3}>[ \t]?(.*)$")
_SHOT = re.compile(r"\bSHOT-[A-Z0-9-]+\b")
_SLOT = re.compile(r"\b(?:REF|PLAN)-[A-Z0-9-]+\b", re.I)
_ID_OK = re.compile(r"^MUSIC-[A-Z0-9-]+$")


def _classify(name: str, fields: Dict[str, str]) -> str:
    blob = (name + " " + (fields.get("剧情作用") or "") + " " + (fields.get("用途") or "")).lower()
    if "主题曲" in blob or "theme" in blob or "片头曲" in blob:
        return "主题曲"
    if "插曲" in blob or "insert" in blob:
        return "插曲"
    if "过渡" in blob or "转场" in blob or "桥接" in blob or "衔接" in blob:
        return "过渡音乐"
    if "背景" in blob or "铺底" in blob or "bgm" in blob or "underscore" in blob:
        return "背景音乐"
    return "未分类"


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
    """从视频提示词文档里抽出全部 `## MUSIC-...` 条目。"""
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
        prompt = ""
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
        out.append({
            "id": mid,
            "title": title,
            "label": f"{mid} · {title}" if title else mid,
            "kind": _classify(title, fields),
            "range": fields.get("区间") or fields.get("铺乐区间") or "",
            "role": fields.get("剧情作用") or fields.get("用途") or "",
            "mood": fields.get("情绪与乐器") or "",
            "forbid": fields.get("禁用") or "",
            "prompt": prompt,
            "shots": _SHOT.findall(fields.get("区间") or ""),
        })
    return out


def _opt_out(text: str, kind: str) -> bool:
    """允许文档显式声明某类本片不需要（例如纯写实剧没有插曲）。"""
    short = kind.replace("音乐", "")
    pat = rf"(?:{re.escape(kind)}|{re.escape(short)})[^\n。；]{{0,12}}不需要|不需要[^\n。；]{{0,8}}(?:{re.escape(kind)}|{re.escape(short)})"
    return bool(re.search(pat, text or ""))


def check(text: str, storyboard_text: str = "") -> List[_lint.Issue]:
    """对 MUSIC-* 条目跑自有确定性规则，全部只给 warning（不拦门禁）。"""
    out: List[_lint.Issue] = []
    doc = "视频提示词.md"
    if not (text or "").strip():
        return out
    entries = parse(text)
    shot_ids = set(_SHOT.findall(storyboard_text or ""))

    def warn(wid: str, msg: str, fix: str = "", ref: str = "") -> None:
        out.append(_lint.Issue(
            id=wid, level="warning", source="sidecar", doc=doc, ref=ref,
            stage="video-prompts", message=msg, fix=fix,
        ))

    seen = set()
    for e in entries:
        eid = e["id"]
        if not _ID_OK.match(eid) or eid in seen:
            warn("MU-001", f"{eid}：编号须为大写 A-Z0-9- 且同集不重复",
                 "改成如 MUSIC-EP001-01 的唯一大写编号", eid)
        seen.add(eid)
        if not e["title"]:
            warn("MU-001", f"{eid}：标题缺少名称", f"写成 `## {eid} · 主题曲《…》` 带 `· <名称>` 的形式", eid)
        missing = [k for k, v in (("区间", e["range"]), ("剧情作用", e["role"]),
                                  ("情绪与乐器", e["mood"]), ("禁用", e["forbid"])) if not v]
        if missing:
            warn("MU-002", f"{eid}：缺少字段 {'、'.join(missing)}",
                 "按 `- 区间：` `- 剧情作用：` `- 情绪与乐器：` `- 禁用：` 补齐，字段名后不加括注", eid)
        if not e["prompt"]:
            warn("MU-001", f"{eid}：`### 可复制提示词` 为空",
                 "在该小节放唯一一段顶格 `> ` 引用块，只写配乐提示词正文", eid)
        if shot_ids and e["shots"]:
            bad = [s for s in e["shots"] if s not in shot_ids]
            if bad:
                warn("MU-003", f"{eid}：区间引用了分镜里不存在的镜头 {'、'.join(bad[:3])}",
                     "区间里的 SHOT 编号要与分镜表一致", eid)
        body_chunk = "\n".join([e["range"], e["role"], e["mood"], e["prompt"]])
        if _SLOT.search(body_chunk):
            warn("MU-007", f"{eid}：配乐条目里不要引用 REF-/PLAN- 参考图槽位",
                 "配乐只写区间与音乐描述，删掉 REF-/PLAN- 编号", eid)

    present = {e["kind"] for e in entries}
    missing_kinds = [k for k in KINDS if k not in present and not _opt_out(text, k)]
    if not entries:
        warn("MU-004", "还没有配乐提示词（MUSIC-*）条目",
             "重跑「视频提示词」时会按四类补齐配乐提示词文本，或手工按 `## MUSIC-... · <名称>` 添加")
    elif missing_kinds:
        warn("MU-005", f"配乐提示词未覆盖类型：{'、'.join(missing_kinds)}",
             "主题曲/插曲/过渡音乐/背景音乐四类尽量写齐；某类本片确不需要时可注明「本片不需要」")

    return out


def status(proj, episode: str) -> dict:
    """给项目详情与前端配乐面板用的摘要。"""
    from .stages import BY_ID

    text = proj.read_doc(BY_ID["video-prompts"], episode)
    sb = proj.read_doc(BY_ID["storyboard"], episode)
    entries = parse(text)
    issues = check(text, sb)
    by_kind = {k: 0 for k in KINDS}
    for e in entries:
        if e["kind"] in by_kind:
            by_kind[e["kind"]] += 1
    present = set(by_kind.keys()) & {e["kind"] for e in entries}
    missing_kinds = [k for k in KINDS if k not in present and not _opt_out(text, k)]
    return {
        "ep": episode,
        "count": len(entries),
        "by_kind": by_kind,
        "kinds": list(KINDS),
        "missing_kinds": missing_kinds,
        "entries": entries,
        "issues": [i.to_dict() for i in issues],
    }


def prompt_note(episode: str) -> str:
    """video-prompts 阶段要求模型在 MOTION 写完后附四类 MUSIC-* 提示词的提示块。"""
    m1 = f"MUSIC-{episode}-01"
    return "\n".join([
        "【另：配乐提示词条目（文本，本次必须附在文档末尾）】",
        "先完整写完所有 `MOTION-*`（及可选 `GROUP-*`）条目；然后在文档末尾、不加其它 `##` 大标题，"
        f"顺次写 `MUSIC-{episode}-01` 起的配乐提示词条目，覆盖四类：**主题曲、插曲、过渡音乐、背景音乐**。"
        "（背景铺乐如需按不同情绪段落分 2～3 段，编号顺次递增即可；某类本片确不需要时不写该条，"
        "另起一行 `- 说明：本片不需要<类别>`。）",
        "每条严格按下面的样子写（字段名一字不差、不要给字段名加括号、同一字段不重复；`### 可复制提示词` 只有一段）：",
        f"## {m1} · 主题曲《曲名》",
        f"- 区间：SHOT-{episode}-001 至 SHOT-{episode}-003（约 15s，前奏淡入）",
        "- 剧情作用：点出全剧复仇/逆袭主题，强化主角登场记忆点",
        "- 情绪与乐器：冷峻克制转昂扬，低音大提琴持续音、暗色合成器铺底、后段铜管渐强，90 BPM",
        "- 禁用：人声哼唱、欢快鼓点、电子舞曲高频音色",
        "### 可复制提示词",
        "> Dark cinematic theme underscore, restrained minor key, 90 bpm, low cello ostinato, analog synth pad, brass swell in the middle, clean fade out, instrumental, no vocals.",
        "要求：",
        "1. 格式以参考文档 `format-spec.md` 第五节为准；编号只用大写字母/数字/连字符，标题写全 `## MUSIC-... · <名称>`。",
        "2. `区间` 用分镜表里的真实 `SHOT-...` 编号写起止（如 `SHOT-... 至 SHOT-...`），并与分镜时长对齐；主题曲可写「片头/全剧主题，本集区间 …」。",
        "3. `### 可复制提示词` 只放一段顶格 `> ` 引用块，写**英文配乐生成标签**（顺序：曲风 → 情绪 → BPM → 核心乐器/音色 → 结构/起伏 → 收尾方式 → `instrumental, no vocals` 或禁用项；40–80 个英文词，紧凑专业）。"
        "配乐提示词不受上方 prompt_language 限制，统一用英文标签便于配乐模型识别；禁用项里的英文否定词写进 `no ...`（如 no drums, no vocals）。",
        "4. 歌词纪律：严禁编造歌词。除用户来稿或定稿剧本里已明确写出的歌词/唱词外，一律写纯音乐 `instrumental, no vocals`。",
        "5. 配乐条目里**不要写 `REF-` / `PLAN-` 编号**（那是参考图槽位，写了会触发图片参考校验）。",
    ])
