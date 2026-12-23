#!/usr/bin/env python3
"""把 Markdown 剧本切成结构化节拍，落 `节拍.json`。

为什么需要这层
--------------
分镜要**认领节拍**（shuohao 的段/分镜/分镜图三层：每个 SHOT 声明
``sceneIndex + beats:[起,止]``，脚本校验"每个节拍恰好被一个镜头认领"），
导演要**按情绪节拍做锚点**（漫剧老李 E01~E15 情境映射）。两者都要求剧本侧
有结构化的 beats——而我们此前只有自由 Markdown，**这层缺失是批2b 的硬前置**。

为什么边界由脚本切、不交给模型
------------------------------
划线是**结构问题**（场次、动作段、说话人切换、制作标记——都可机检），
贴标签是**理解问题**（intent/emotion 才需要模型）。反过来做会出现
"模型把戏切碎/切丢"且**无法机检**。所以：

1. 本脚本按确定性规则切边界 → 产出 ``block_range``；
2. ``intent`` / ``emotion`` 留空，由模型后续填（缺失只报 warning，不阻断）；
3. 校验规则见下，编号 ``BT-*``，与 ``lint.py`` 的 ``DU-001..`` 并列。

校验规则
--------
BT-001  每个 block 恰好属于一个 beat（不重不漏）      blocker
BT-002  beats 在场内顺序连续、无跳跃                  blocker
BT-003  每场 3–5 个 beat（超5 建议拆场，少于3 场太薄） warning
BT-004  intent / emotion 非空（留给模型补）            warning

用法
----
    python beat_split.py --script 剧集/EP001/剧本.md --episode EP001
    python beat_split.py --script ... --out 节拍.json --check   # 只校验不写
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from duration_estimate import parse_script_blocks

# 结构边界规则：出现下列情况就开新 beat
_SPEECH = "dialogue"
_ACTION = "action"
_PARA = "paragraph"          # 解析器对动作行的两种归类，边界上等价看待
_TAG = "production_tag"
# 制作标记里自带"缝"语义的两类
_SEAM_TAGS = ("转场", "连续性")

MIN_BEATS, MAX_BEATS = 3, 5


def _is_action(kind: str | None) -> bool:
    """动作行在解析器里可能落成 `action` 也可能落成 `paragraph`——两者等价。"""
    return kind in (_ACTION, _PARA)


def propose_beats(blocks: list[dict[str, Any]]) -> list[tuple[int, int]]:
    """按确定性规则切边界，返回该场内 ``[(start, end)]`` 闭区间。

    规则（任一命中即开新 beat）：
      - 动作段落在台词之后 —— 行为变化是新节拍的粗粒度代理（McKee）
      - 台词换说话人 —— 行动/反应交替
      - 出现 [转场] / [连续性] —— 剧本自己标的缝

    不做语义判断：intent/emotion 是模型的活，这里只保证"切得开、接得上"。
    切太碎由 BT-003（每场 3–5 拍）报出来，不靠这里硬压。
    """
    if not blocks:
        return []
    starts = [0]
    for i in range(1, len(blocks)):
        prev, cur = blocks[i - 1], blocks[i]
        if _is_action(cur.get("kind")) and prev.get("kind") in (_SPEECH, _ACTION, _PARA):
            starts.append(i)
        elif (cur.get("kind") == _SPEECH and prev.get("kind") == _SPEECH
              and cur.get("speaker") != prev.get("speaker")):
            starts.append(i)
        elif cur.get("kind") == _TAG and cur.get("tag") in _SEAM_TAGS:
            starts.append(i)
    ranges = []
    for n, start in enumerate(starts):
        end = starts[n + 1] - 1 if n + 1 < len(starts) else len(blocks) - 1
        ranges.append((start, end))
    return ranges


def _beat_open(blocks: list[dict[str, Any]]) -> str:
    """节拍由什么开的头——结构事实，不是语义判断。

    跳过 ``scene_heading``：解析器把场次标题也算一个块（它与内容同属一个
    scene_id，所以天然是本场第一块），但标题是场的元数据，不是节拍的开端——
    不跳过的话每个场的第一拍都会显示成 other。
    """
    first = next((b for b in blocks if b.get("kind") != "scene_heading"), None)
    kind = (first or blocks[0]).get("kind")
    if _is_action(kind):
        return "action"
    if kind == _SPEECH:
        return "speech"
    if kind == _TAG:
        return f"tag:{(first or blocks[0]).get('tag') or '?'}"
    return "other"


def _scene_groups(blocks: list[dict[str, Any]]) -> list[tuple[str, list[dict[str, Any]]]]:
    """按 scene_id 分组，保持出现顺序；无场次的块归到 ``(无场次)``。"""
    order: list[str] = []
    grouped: dict[str, list[dict[str, Any]]] = {}
    for b in blocks:
        sid = b.get("scene_id") or "(无场次)"
        if sid not in grouped:
            order.append(sid)
            grouped[sid] = []
        grouped[sid].append(b)
    return [(sid, grouped[sid]) for sid in order]


def build_beats(screenplay: bytes, episode: str) -> dict[str, Any]:
    """解析 → 分场 → 切节拍 → 校验，返回可直接落盘的结构。"""
    blocks, review = parse_script_blocks(screenplay)
    scenes: list[dict[str, Any]] = []
    issues: list[dict[str, Any]] = []
    # 节拍号全集唯一（跨场递增），不按场重来——否则 `认领节拍：B01` 在有两个
    # 场次的集里就是歧义的，对账无从下手。测试 test_all_claimed_in_order 曾抓到这点。
    counter = 0

    for scene_id, group in _scene_groups(blocks):
        ranges = propose_beats(group)
        beats = []
        for start, end in ranges:
            counter += 1
            window = group[start:end + 1]
            speakers = sorted({b["speaker"] for b in window
                               if b.get("kind") == _SPEECH and b.get("speaker")})
            beats.append({
                "beat_id": f"B{counter:02d}",
                "block_range": [start, end],
                "open": _beat_open(window),
                "speakers": speakers,
                # 交给模型填；本脚本只校验非空，缺失报 warning 不阻断
                "intent": "",
                "emotion": "",
            })

        # BT-001 / BT-002：覆盖与连续性由构造保证，这里再断言一次——
        # 构造逻辑以后会改，断言是唯一能拦住"改坏了"的东西。
        covered: list[int] = []
        for b in beats:
            covered.extend(range(b["block_range"][0], b["block_range"][1] + 1))
        if covered != list(range(len(group))):
            issues.append({
                "code": "BT-001", "level": "blocker", "scene_id": scene_id,
                "message": "节拍未恰好覆盖本场全部内容块（重叠或遗漏）",
            })
        prev_end = -1
        for b in beats:
            if b["block_range"][0] != prev_end + 1:
                issues.append({
                    "code": "BT-002", "level": "blocker", "scene_id": scene_id,
                    "message": f"节拍 {b['beat_id']} 起点跳跃（上一拍止于 {prev_end}）",
                })
            prev_end = b["block_range"][1]

        # BT-003 / BT-004：警告级。3–5 是漫剧老李的节奏铁律，但结构规则切出来
        # 的真实场次可能只有2 拍（短场）或7 拍（长场）——报出来让人决定拆不拆，
        # 不阻断既有流程。
        if not (MIN_BEATS <= len(beats) <= MAX_BEATS) and beats:
            issues.append({
                "code": "BT-003", "level": "warning", "scene_id": scene_id,
                "message": f"本场切出 {len(beats)} 个节拍，建议 {MIN_BEATS}–{MAX_BEATS}"
                           + ("（超了，考虑拆场）" if len(beats) > MAX_BEATS else "（偏少，戏可能太薄）"),
            })
        for b in beats:
            if not b["intent"] or not b["emotion"]:
                issues.append({
                    "code": "BT-004", "level": "warning", "scene_id": scene_id,
                    "ref": b["beat_id"],
                    "message": "intent / emotion 待补（由模型填，本脚本不猜）",
                })
                break  # 每场报一次就够，不逐拍刷屏

        scenes.append({"scene_id": scene_id, "beats": beats})

    blockers = [i for i in issues if i["level"] == "blocker"]
    return {
        "episode": episode,
        "generated_by": "beat_split v1",
        "source_parse": review,
        "scenes": scenes,
        "issues": issues,
        "totals": {
            "scenes": len(scenes),
            "beats": sum(len(s["beats"]) for s in scenes),
            "blockers": len(blockers),
            "warnings": len(issues) - len(blockers),
        },
        "ok": not blockers,
    }


def check_claims(beats_doc: dict, shots_md: str) -> list[dict[str, Any]]:
    """对账：分镜的「认领节拍」↔ 节拍.json。

    这是批2b 的核心——shuohao 三层结构的价值全在这一步：
    **每个节拍恰好被一个镜头认领、顺序不乱**。剧本改了重跑，失效的镜头当场点名。

    规则（全是 blocker，因为对账本身就是为了拦住不一致）：
      CL-001  每个 SHOT 必须声明认领（lint 的 SC-001 只警告，这里才是硬校验）
      CL-002  认领的节拍号必须真实存在
      CL-003  每个节拍恰好被认领一次（重复或遗漏都算）
      CL-004  认领顺序与剧本顺序一致（不许跳着认）
    """
    issues: list[dict[str, Any]] = []
    all_beats = [b["beat_id"] for s in beats_doc.get("scenes", []) for b in s["beats"]]
    known = set(all_beats)

    shots = _split_shots(shots_md)
    if not shots:
        return issues

    claimed_by: dict[str, list[str]] = {}
    for shot_id, body in shots:
        m = _CLAIM_RE.search(body)
        if not m:
            issues.append({"code": "CL-001", "level": "blocker", "ref": shot_id,
                           "message": "镜头未声明认领节拍"})
            continue
        for bid in _expand_claim(m.group(1)):
            if bid not in known:
                issues.append({"code": "CL-002", "level": "blocker", "ref": shot_id,
                               "message": f"认领了不存在的节拍 {bid}"})
            claimed_by.setdefault(bid, []).append(shot_id)

    # CL-003 每拍恰好一次
    for bid in all_beats:
        n = len(claimed_by.get(bid, []))
        if n == 0:
            issues.append({"code": "CL-003", "level": "blocker", "ref": bid,
                           "message": f"节拍 {bid} 没有被任何镜头认领"})
        elif n > 1:
            issues.append({"code": "CL-003", "level": "blocker", "ref": bid,
                           "message": f"节拍 {bid} 被 {n} 个镜头重复认领：" +
                                      "、".join(claimed_by[bid])})

    # CL-004 顺序：按镜头出现顺序收集认领序列，检查是否为剧本序列的子序列且递增
    order = {b: i for i, b in enumerate(all_beats)}
    seen_idx, last = [], -1
    for shot_id, body in shots:
        m = _CLAIM_RE.search(body)
        if not m:
            continue
        for bid in _expand_claim(m.group(1)):
            if bid in order:
                seen_idx.append(order[bid])
    if seen_idx != sorted(seen_idx):
        issues.append({"code": "CL-004", "level": "blocker",
                       "message": "镜头认领顺序与剧本节拍顺序不一致（跳着认了）"})
    return issues


_CLAIM_RE = re.compile(r"^[-*+]\s*认领节拍\s*[：:]\s*([A-Z0-9\-–—,\s]+)$", re.MULTILINE)


def _expand_claim(raw: str) -> list[str]:
    """`B01-B03` → ['B01','B02','B03']；`B01、B03` → ['B01','B03']。"""
    out: list[str] = []
    for part in re.split(r"[,，、]", raw):
        part = part.strip()
        m = re.fullmatch(r"(B\d{2})\s*[-–—]\s*(B\d{2})", part)
        if m:
            a, b = int(m.group(1)[1:]), int(m.group(2)[1:])
            out.extend(f"B{n:02d}" for n in range(min(a, b), max(a, b) + 1))
        elif part:
            out.append(part)
    return out


def _split_shots(md: str) -> list[tuple[str, str]]:
    """按 `## SHOT-...` 切分镜稿，返回 [(镜头号, 正文)]。

    去 BOM：Windows 编辑器（含 PowerShell 的 `Set-Content -Encoding UTF8`）常在
    文件头写 `\ufeff`，会让第一行的 `startswith("## ")` 判空——**整份稿只认出
    后面的镜头，第一个被静默漏掉**。解析器那边（duration_estimate._decode_lines）
    早就有这层容错，这里不能没有。
    """
    out: list[tuple[str, str]] = []
    cur_id, buf = None, []
    for line in (md or "").lstrip("\ufeff").splitlines():
        if line.startswith("## "):
            if cur_id:
                out.append((cur_id, "\n".join(buf)))
            m = re.match(r"^##\s+(SHOT-[A-Za-z0-9-]+)", line)
            cur_id, buf = (m.group(1) if m else None), [line]
        else:
            buf.append(line)
    if cur_id:
        out.append((cur_id, "\n".join(buf)))
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Markdown 剧本 → 节拍.json")
    ap.add_argument("--script", required=True, help="剧本.md 路径")
    ap.add_argument("--episode", default="", help="集号，缺省从文件名推断")
    ap.add_argument("--out", default="", help="输出路径，缺省写到剧本同目录的 节拍.json")
    ap.add_argument("--check", action="store_true", help="只校验，不落盘")
    ap.add_argument("--claims", default="",
                    help="对账模式：给定分镜稿，核对「认领节拍」与节拍.json 是否一致")
    args = ap.parse_args(argv)

    path = Path(args.script)
    try:
        raw = path.read_bytes()
    except OSError as exc:
        print(f"读不到剧本：{exc}", file=sys.stderr)
        return 2

    episode = args.episode or path.parent.name

    # 对账模式：节拍以磁盘上的 节拍.json 为准（那是分镜实际认领的依据），
    # 不重新切——剧本改了但没重跑 beat_split 时，对账必须暴露这个不一致。
    if args.claims:
        beats_path = Path(args.out) if args.out else path.parent / "节拍.json"
        if not beats_path.is_file():
            print(f"找不到 {beats_path}，先跑一次不带 --claims 的 beat_split", file=sys.stderr)
            return 2
        beats_doc = json.loads(beats_path.read_text(encoding="utf-8"))
        try:
            shots_md = Path(args.claims).read_text(encoding="utf-8")
        except OSError as exc:
            print(f"读不到分镜稿：{exc}", file=sys.stderr)
            return 2
        issues = check_claims(beats_doc, shots_md)
        for issue in issues:
            print(f"  ✗ [{issue['code']}] {issue.get('ref','')} {issue['message']}",
                  file=sys.stderr)
        blockers = [i for i in issues if i["level"] == "blocker"]
        print(f"对账：{len(shots_md) and len(_split_shots(shots_md))} 个镜头 · "
              f"节拍 {beats_doc.get('totals',{}).get('beats','?')} 个 · "
              f"阻断 {len(blockers)}")
        return 1 if blockers else 0

    result = build_beats(raw, episode)

    for issue in result["issues"]:
        mark = "✗" if issue["level"] == "blocker" else "·"
        print(f"  {mark} [{issue['code']}] {issue.get('scene_id','')} {issue['message']}", file=sys.stderr)

    if args.check:
        return 1 if not result["ok"] else 0

    out = Path(args.out) if args.out else path.parent / "节拍.json"
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{out}  场次 {result['totals']['scenes']} · 节拍 {result['totals']['beats']} · "
          f"阻断 {result['totals']['blockers']} · 警告 {result['totals']['warnings']}")
    return 1 if not result["ok"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
