"""导出：把中文 Markdown 变成 ComfyUI 能直接吃的结构化提示词包。

严格按 drama-skills 的格式规范解析（见各技能 references/format-spec.md）：
  图片：`## IMG-... · 名称` + `- 字段：值` + `### 可复制提示词` 下的 `>` 引用块
  视频：`## MOTION-... · 名称`，必需字段 `- 分镜：` / `- 时长：` / `- 生成方式：` / `- 输入参考图：`
  分镜：`## SHOT-... · 名称`，首帧在 `### 首帧提示词` 的引用块里

纯规则解析，不调模型 —— 因此可离线自测、结果可复现、可 diff。
"""

import json
import re
from typing import Dict, List, Optional, Tuple

SECTION = re.compile(r"^##\s+((?:IMG|MOTION|GROUP|MUSIC|SHOT)-[A-Z0-9-]+)\s*[·:：]?\s*(.*)$", re.M)
FIELD = re.compile(r"^\s*[-*]\s*\**([^：:*]+?)\**\s*[:：]\s*(.+?)\s*$", re.M)
SUBHEAD = re.compile(r"^###\s*(.+?)\s*$", re.M)
SLOT = re.compile(r"\b((?:REF|PLAN)-[A-Z0-9-]+)\b")
SEED = re.compile(r"(?:seed|种子)\s*[:：]\s*(\d+)", re.I)

PROMPT_HEADS = ("可复制提示词", "首帧提示词", "尾帧提示词", "提示词")


def _sections(text: str) -> List[Tuple[str, str, str]]:
    marks = [(m.start(), m.group(1), m.group(2).strip()) for m in SECTION.finditer(text)]
    out = []
    for i, (pos, ident, name) in enumerate(marks):
        end = marks[i + 1][0] if i + 1 < len(marks) else len(text)
        out.append((ident, name, text[pos:end]))
    return out


def _quote_block(chunk: str, heads: Tuple[str, ...] = PROMPT_HEADS) -> str:
    """取 `### xxx提示词` 小节里顶格以 > 开头的引用块正文。"""
    lines = chunk.splitlines()
    collecting = False
    buf: List[str] = []
    for line in lines:
        h = SUBHEAD.match(line)
        if h:
            collecting = any(k in h.group(1) for k in heads)
            continue
        if not collecting:
            continue
        s = line.strip()
        if s.startswith(">"):
            buf.append(re.sub(r"^>\s?", "", s))
        elif s and buf:
            break
    if not buf:
        # 容错：没有小节标题时，退化为「文档里唯一的引用块」
        return "\n".join(
            re.sub(r"^>\s?", "", ln.strip()) for ln in lines if ln.strip().startswith(">")
        ).strip()
    return "\n".join(buf).strip()


def _fields(chunk: str) -> Dict[str, str]:
    out = {}
    body = SECTION.sub("", chunk, count=1)
    for line in body.splitlines():
        if line.strip().startswith("#"):
            break
        m = FIELD.match(line)
        if m:
            key = m.group(1).strip().strip("*").strip()
            val = m.group(2).strip()
            if key and val:
                out[key] = val
    return out


def _slots(*values: str) -> List[str]:
    found: List[str] = []
    for v in values:
        for s in SLOT.findall(v or ""):
            if s not in found:
                found.append(s)
    return found


def _entry(ident: str, name: str, chunk: str, kind: str) -> dict:
    fields = _fields(chunk)
    prompt = _quote_block(chunk)
    refs = _slots(
        fields.get("输入参考图", ""),
        fields.get("参考", ""),
        fields.get("参考图", ""),
        chunk,
    )
    seed_m = SEED.search(chunk)
    return {
        "id": ident,
        "name": name,
        "kind": kind,
        "prompt": prompt[:6000],
        "fields": fields,
        "refs": refs,
        "seed": int(seed_m.group(1)) if seed_m else None,
        "duration": fields.get("时长") or fields.get("时长（秒）"),
        "source_shot": fields.get("分镜"),
        "mode": fields.get("生成方式"),
    }


def _duration_problems(entries: List[dict], tiers) -> List[dict]:
    """导出前校验条目时长：没写的不管（格式归官方 checker），写了就必须在档位内。

    这是时长三处校验的最后一处——分镜与视频提示词由 lint 的 DU-001 拦，
    导出这一层再拦一次，防止绕过 lint 直接拿旧文档出包。
    """
    out = []
    for entry in entries:
        raw = entry.get("duration")
        if raw in (None, ""):
            continue
        m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(?:s|秒)?\s*", str(raw))
        if not m or float(m.group(1)) not in tiers:
            out.append({"id": entry.get("id"), "duration": str(raw)})
    return out


def parse(markdown: str, kind: str) -> List[dict]:
    """kind: image | video | shot"""
    allowed = {
        "image": ("IMG-",),
        "video": ("MOTION-", "MUSIC-"),
        "shot": ("SHOT-", "GROUP-"),
    }[kind]
    out = []
    for ident, name, chunk in _sections(markdown):
        if not ident.startswith(allowed):
            continue
        out.append(_entry(ident, name, chunk, kind))
    return out


def build_pack(project, episode: str, image_md: str, video_md: str, storyboard_md: str,
               visual_md: str = "") -> dict:
    images = parse(image_md, "image")
    videos = parse(video_md, "video")
    shots = parse(storyboard_md, "shot")
    shot_by_id = {s["id"]: s for s in shots}

    # 视频条目对齐分镜：补上首帧提示词与出场设定；分镜里没有的就留空并标出
    for v in videos:
        shot_id = v.get("source_shot") or ""
        shot = shot_by_id.get(shot_id)
        if shot:
            v["first_frame"] = shot["prompt"]
            v["shot_name"] = shot["name"]
            v["refs"] = _slots(" ".join(v["refs"]), " ".join(shot["refs"]))
        else:
            v["first_frame"] = ""
            v["orphan"] = True

    # 图片条目：把视觉设定里的连戏锁短语带出来，导出时可直接拼进提示词
    locks = []
    for m in re.finditer(r"^\s*-\s*\**连戏锁\**\s*[:：]\s*(.+)$", visual_md or "", re.M):
        locks.append(m.group(1).strip())
    for img in images:
        hits = [lk for lk in locks if img["id"] in lk]
        img["locks"] = hits

    from .lint import duration_tiers

    return {
        "project": {"id": project.meta["id"], "title": project.meta["title"],
                    "episode": episode, "brief": project.meta.get("brief", {})},
        "counts": {"images": len(images), "videos": len(videos), "shots": len(shots)},
        "images": images,
        "videos": videos,
        "shots": shots,
        "workflow_mapping": project.meta.get("comfy", {}).get("mapping", {}),
        "duration_issues": _duration_problems(shots, set(duration_tiers()))
                          + _duration_problems(videos, set(duration_tiers())),
    }


def _set_path(obj, dotted: str, value) -> bool:
    cur = obj
    for k in dotted.split(".")[:-1]:
        if not isinstance(cur, dict) or k not in cur:
            return False
        cur = cur[k]
    last = dotted.split(".")[-1]
    if isinstance(cur, dict) and last in cur:
        cur[last] = value
        return True
    return False


DEFAULT_MAPPING = {
    "positive": "6.inputs.text",
    "negative": "7.inputs.text",
    "seed": "3.inputs.seed",
    "image": "10.inputs.image",
    "width": "5.inputs.width",
    "height": "5.inputs.height",
}


def render(template: dict, entry: dict, mapping: Optional[dict] = None,
           size: Optional[dict] = None, extra_negative: str = "") -> Tuple[dict, List[str]]:
    wf = json.loads(json.dumps(template))
    m = {**DEFAULT_MAPPING, **(mapping or {})}
    applied, missed = [], []

    def put(key, value):
        if value in (None, ""):
            return
        if _set_path(wf, m.get(key, ""), value):
            applied.append(key)
        else:
            missed.append(f"{key} → {m.get(key)}")

    negative = "，".join(x for x in [
        entry.get("fields", {}).get("负面提示词") or entry.get("fields", {}).get("负面"),
        extra_negative,
    ] if x)
    put("positive", entry.get("prompt"))
    put("negative", negative)
    put("seed", entry.get("seed"))
    if size:
        put("width", size.get("width"))
        put("height", size.get("height"))
    refs = entry.get("refs") or []
    if refs:
        put("image", refs[0])

    wf["_cdzl"] = {
        "entry": entry["id"],
        "name": entry.get("name", ""),
        "kind": entry["kind"],
        "refs": refs,
        "duration": entry.get("duration"),
        "unmapped": missed,
    }
    return wf, missed


def filename_for(entry: dict) -> str:
    return f"{entry['kind']}-{entry['id']}.json"
