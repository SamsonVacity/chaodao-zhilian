"""结构化问题单 + sidecar 自有规则。

为什么需要这个模块
------------------
官方 ``creator_markdown_check.py``（2767 行）管的是跨文档契约：场景↔镜头↔视频条目
↔连戏锁↔角色音色↔台词对账。它的价值有一半在那几十条确定性规则里，但有两处用不上：

1. **不带 ``--partial`` 时它会短路。** 官方 ``validate_documents`` 第一件事就是
   ``if missing and not partial: return ["缺少创作文档: ..."]`` —— 缺任何一份文档，
   后面所有规则一条都不跑。而短剧是逐阶段推进的，前八个阶段里五份文档几乎都不全，
   于是绝大多数时候它只回一句「缺少创作文档」。实测（只写剧本+视觉设定）：
       不带 --partial → 1 条「缺少创作文档」，剧本里写错的场景标题没被抓出来
       带   --partial → 2 条真实错误（场景标题格式、没有可解析的场景标题）
2. **两份文档它根本不认识。** ``REQUIRED_DOCUMENTS`` 只有剧本 / 视觉设定 / 图片提示词
   / 分镜 / 视频提示词；``导演定调.md`` 与 ``审查报告.md`` 完全在覆盖范围外。

所以这里做两件事，都不重写官方规则：

* 把官方报错解析成带**定位**（条目 ID）和**稳定编号**的问题单。官方输出是
  ``ERROR: <文档名或条目ID>: <自然语言>``，没有规则号、没有级别分层；同一个问题
  每次跑都长一个样，前端没法聚合，用户反馈时也没法指代。
* 给官方不覆盖的两个阶段补**最小格式契约**。只查确定性查得了的（该有的节、枚举值、
  编号唯一），不碰内容质量 —— 门禁宁松不严，误拦一次正常产出比漏拦一次更伤。

编号约定
--------
``OFF-<6位哈希>``  官方规则。哈希取自归一化后的消息（抹掉具体 ID 与摘录），
                    所以同一类问题跨文档、跨集数、跨次数都是同一个编号。
``DR-<3位序号>``   导演定调（director）自有规则。
``RV-<3位序号>``   成片审查（review）自有规则。
``DU-<3位序号>``   时长规则（storyboard / video-prompts 共用，档位、单集合计、段上限）。
``BT-<3位序号>``   节拍规则（由 beat_split.py 校验，脚本侧报告，不进本模块）。
``SC-<3位序号>``   分镜认领节拍（storyboard）。
``GN-<3位序号>``   通用（占位内容等）。
"""

import hashlib
import os
import re
from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional

# 条目 ID：官方消息前缀或正文里出现的可定位编号。
REF_RE = re.compile(
    r"\b((?:SHOT|MOTION|GROUP|IMG|LOCK|REV)-[A-Z0-9-]+|EP\d+-SC\d+)\b"
)
# 官方输出的行格式：ERROR: <文档名|条目ID>: <消息>
ERROR_LINE = re.compile(
    r"^(ERROR|WARNING)\s*[:：]\s*(?:([^\s:：]+?\.md|[A-Z][A-Z0-9]+-[A-Z0-9-]+)\s*[:：]\s*)?(.*)$"
)
# 归一化用：把消息里的具体编号、路径、摘录抹掉，只留问题骨架。
_VOLATILE = [
    (re.compile(r"\b(?:SHOT|MOTION|GROUP|IMG|LOCK|REV)-[A-Z0-9-]+\b"), "<ID>"),
    (re.compile(r"\bEP\d+-SC\d+\b"), "<SCENE>"),
    (re.compile(r"\bEP\d+\b"), "<EP>"),
    (re.compile(r"[\"“”「『][^\"“”」』]{0,80}[\"“”」』]"), "<Q>"),
    (re.compile(r"[^\s:：,，。；、]+?\.md\b"), "<DOC>"),
    (re.compile(r"\d+"), "<N>"),
]
PLACEHOLDER = re.compile(
    r"(?:TODO|FIXME|TBD|待补充|待填写|待补全|待定|占位符|占位内容|占位文本|占位标记|[（(\[【]占位[）)\]】])"
)

REVIEW_VERDICTS = ("APPROVE", "APPROVE_WITH_NOTES", "PROVISIONAL", "REVISE")
REVIEW_LEVELS = ("Blocker", "Major", "Minor", "Note")
# 审查问题单该有的五个字段（ID_RULES 里写明的契约）
REVIEW_FIELDS = ("位置", "证据", "影响", "修改要求", "规则")
REVIEW_HEAD = re.compile(
    r"^##\s+(Blocker|Major|Minor|Note)\s*·\s*(REV-[A-Z0-9-]+)\s*·\s*(.+?)\s*$",
    re.MULTILINE,
)
# lint() 没拿到文档名时的兜底（调用方一般会传 stage.doc）
_DEFAULT_DOC = {
    "director": "导演定调.md",
    "review": "审查报告.md",
    "storyboard": "分镜.md",
    "video-prompts": "视频提示词.md",
}

# ---------------------------------------------------------------------------
# 时长规则（DU-）
# ---------------------------------------------------------------------------
# 档位默认 5/8/10/15/20/30。与渲染侧 approved_graph 不一致时设
# DRAMA_DURATION_TIERS=5,10,15 即可，不必改代码。
# 各视频模型的原生区间另有一套（minimax-h3 4–15、kling-4.0 3–30、wan-3.0 2–30…，
# 见 model-and-delivery-profiles.md），超出目标模型区间的由 stage-contract 的
# VID-01 单独管；这里只管「是不是写在允许的档位上」。
# 上限 30：仓库内各模型卡里单次生成的最大值就是 30（kling-4.0 / seedance-2.5 /
# magi-2 / wan-3.0），更早曾放进 60，但没有任何模型能单次出 60 秒——除非渲染侧
# 做多段拼接。要恢复更长档位，改这里并同步两份技能文档（契约测试会卡住不一致）。
_DURATION_TIERS_DEFAULT = (5, 8, 10, 15, 20, 30)


def duration_tiers() -> tuple:
    raw = os.getenv("DRAMA_DURATION_TIERS", "").strip()
    if not raw:
        return _DURATION_TIERS_DEFAULT
    try:
        tiers = tuple(sorted({int(p.strip()) for p in raw.split(",") if p.strip()}))
    except ValueError:
        return _DURATION_TIERS_DEFAULT
    return tiers or _DURATION_TIERS_DEFAULT


# `| 时长 | 3s |`、`- 时长：8s`、`- 时长（秒）：30`
_DURATION_FIELD = re.compile(
    r"时长(?:（[^）]*）|\([^)]*\))?\s*[：|]\s*(\d+(?:\.\d+)?)\s*(?:s|秒)?"
)
_ENTRY_HEAD = re.compile(r"^##\s+((?:SHOT|MOTION|GROUP)-[A-Za-z0-9-]+)")
# 90 秒竖屏 SOP 的段落占比：开门 / 三连钩 / 升级 / 峰值 / 切断
_SEGMENTS = ((0.0, 0.033), (0.033, 0.133), (0.133, 0.5), (0.5, 0.833), (0.833, 1.0))


def _split_entries(text: str) -> List[tuple]:
    """按 `## SHOT-...` / `## MOTION-...` 切条目，返回 [(条目 ID, 正文)]。"""
    entries: List[tuple] = []
    current_id, buf = None, []
    for line in (text or "").splitlines():
        if line.startswith("## "):
            if current_id:
                entries.append((current_id, "\n".join(buf)))
            m = _ENTRY_HEAD.match(line)
            current_id, buf = (m.group(1) if m else None), [line]
        else:
            buf.append(line)
    if current_id:
        entries.append((current_id, "\n".join(buf)))
    return entries


def _entry_seconds(body: str) -> Optional[float]:
    m = _DURATION_FIELD.search(body)
    return float(m.group(1)) if m else None


def lint_duration(res: "LintResult", text: str, doc: str, stage: str,
                  target_seconds: Optional[float] = None) -> None:
    """DU-001..004：档位合法性、单集合计、档位分布、段落配额。

    解析不到任何时长就直接返回——格式对不对由官方 checker 与 stage-contract 管，
    这里只对「写出来的数字」负责，不因为解析失败误伤正常产出。
    """
    tiers = duration_tiers()
    parsed = []
    for eid, body in _split_entries(text):
        secs = _entry_seconds(body)
        if secs is not None:
            parsed.append((eid, secs))
    if not parsed:
        return

    # DU-001 每镜必须在档位内
    for eid, secs in parsed:
        if secs not in tiers:
            res.add(Issue(
                id="DU-001", level="blocker", source="sidecar", doc=doc, ref=eid, stage=stage,
                message=f"{eid} 的时长 {secs:g}s 不在允许档位内",
                fix=f"改成最接近的一档：{'、'.join(f'{t}s' for t in tiers)}",
            ))

    total = sum(secs for _, secs in parsed)

    # DU-002 单集合计对齐目标 ±10%
    if target_seconds and target_seconds > 0:
        delta = abs(total - target_seconds) / target_seconds
        if delta > 0.10:
            res.add(Issue(
                id="DU-002", level="blocker", source="sidecar", doc=doc, stage=stage,
                message=(f"镜头时长合计 {total:g}s，与单集目标 {target_seconds:g}s "
                         f"相差 {delta * 100:.0f}%，超出 ±10%"),
                fix="调整各镜时长让合计落回目标区间；装不下就按 SOP 增删镜头",
            ))

    used = sorted({secs for _, secs in parsed})
    # DU-003 档位分布异常
    if len(used) == 1 and len(parsed) >= 4:
        res.add(Issue(
            id="DU-003", level="warning", source="sidecar", doc=doc, stage=stage,
            message=f"{len(parsed)} 个镜头全是 {used[0]:g}s，节奏会平",
            fix="按开场/推进/峰值分出长短档，别一个秒数走到底",
        ))
    if len(parsed) > 1 and max(used) >= max(tiers):
        res.add(Issue(
            id="DU-003", level="warning", source="sidecar", doc=doc, stage=stage,
            message=f"本集用到了最长档 {max(used):g}s",
            fix="长镜头留给峰值段，其余段落用中短档",
        ))

    # DU-004 段落配额（90 秒 SOP：峰值段该有一个长选择）
    if target_seconds and target_seconds >= 60 and len(parsed) >= 4:
        middle = sorted(tiers)[len(tiers) // 2]
        cursor, peak = 0.0, []
        for eid, secs in parsed:
            start, end = cursor / target_seconds, (cursor + secs) / target_seconds
            cursor += secs
            if end > _SEGMENTS[3][0] and start < _SEGMENTS[3][1]:
                peak.append((eid, secs))
        if peak and max(secs for _, secs in peak) < middle:
            res.add(Issue(
                id="DU-004", level="warning", source="sidecar", doc=doc,
                ref=peak[0][0], stage=stage,
                message=f"峰值段（50%–83%）没有 ≥{middle}s 的镜头",
                fix="SOP 要求峰值段是「被逼到边缘的长选择」，给它一档长的",
            ))

    # DU-005 段（GROUP）≤15s：一次生成的物理上限。
    # shuohao 与漫剧老李都把「段」定为单次生成单位且 ≤15s（模型卡里 minimax-h3
    # 4–15、seedance-2.0 4–15）。我们没有独立的段实体，但 `GROUP-` 就是同一件事——
    # 分组时长超过 15s 没有模型能一次出，必须拆组。
    for eid, secs in parsed:
        if eid.startswith("GROUP-") and secs > _MAX_SEGMENT_SECONDS:
            res.add(Issue(
                id="DU-005", level="blocker", source="sidecar", doc=doc, ref=eid, stage=stage,
                message=f"分组时长 {secs:g}s 超过单次生成上限 {_MAX_SEGMENT_SECONDS}s",
                fix=f"把该组拆成多个 ≤{_MAX_SEGMENT_SECONDS}s 的组，或减少成员镜头",
            ))


# 段（单次生成）的时长上限。与模型卡里 minimax-h3 / seedance-2.0 的 max 对齐。
_MAX_SEGMENT_SECONDS = 15

# `- 认领节拍：B01-B03` 或 `- 认领节拍：B02`
_SHOT_CLAIM = re.compile(
    r"^[-*+]\s*认领节拍\s*[：:]\s*B\d{2}(?:\s*[-–—]\s*B\d{2})?\s*$", re.MULTILINE)


def lint_shot_claims(res: "LintResult", text: str, doc: str, stage: str) -> None:
    """SC-001：每个 SHOT 必须声明它认领哪些节拍。

    为什么是警告不是阻断：这是**新增字段**，既有分镜稿一条都没有——一上来就
    blocker 会让所有存量产出立刻过不了门禁。先警告把格式立起来，等存量清完
    再升级（对账的严格性由 `beat_split.py --claims` 单独保证，那边是硬校验）。
    """
    shots = [(eid, body) for eid, body in _split_entries(text) if eid.startswith("SHOT-")]
    if not shots:
        return                      # 还没写分镜，不报
    missing = [eid for eid, body in shots if not _SHOT_CLAIM.search(body)]
    if not missing:
        return
    shown = "、".join(missing[:5]) + ("…" if len(missing) > 5 else "")
    res.add(Issue(
        id="SC-001", level="warning", source="sidecar", doc=doc,
        ref=missing[0], stage=stage,
        message=f"{len(missing)}/{len(shots)} 个镜头没有声明认领节拍（{shown}）",
        fix="每镜加一行 `- 认领节拍：B01-B03`（节拍编号见 节拍.json）；"
            "对账由 beat_split.py --claims 执行",
    ))


@dataclass
class Issue:
    """一条结构化问题。``level`` 只有 blocker 会拦门禁。"""

    id: str
    level: str            # blocker | warning
    source: str           # official | sidecar
    doc: str              # 文档名；整集级问题写「（整集）」
    ref: str = ""         # 条目 ID（SHOT-EP001-003 / IMG-x / EP001-SC001）
    message: str = ""
    fix: str = ""         # 怎么改。官方消息常自带「必须写成 …」，这里原样复用，不编造
    stage: str = ""       # 归属阶段 id，便于前端按阶段聚合

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class LintResult:
    issues: List[Issue] = field(default_factory=list)

    def add(self, issue: Issue) -> None:
        self.issues.append(issue)

    def blockers(self) -> List[Issue]:
        return [i for i in self.issues if i.level == "blocker"]

    def warnings(self) -> List[Issue]:
        return [i for i in self.issues if i.level != "blocker"]

    def texts(self, level: Optional[str] = None) -> List[str]:
        """拍平成旧的字符串数组格式（前端一直在用，保持向后兼容）。"""
        pool = self.issues if level is None else (
            self.blockers() if level == "blocker" else self.warnings()
        )
        return texts(pool)


def texts(issues: List[Issue]) -> List[str]:
    """问题单 → 旧的字符串数组格式（前端一直在用，向后兼容）。

    官方报错的归属前缀有两种：文档名（``分镜.md：…``）和条目 ID
    （``IMG-WANGYUE-SHEET：…``）。条目 ID 存在 ``ref`` 里，``doc`` 则是
    「（整集）」，所以拼文本时要用 ``ref`` 兜底 —— 否则条目级的报错会丢掉
    定位信息，用户只看到一句没有主语的话。
    """
    out = []
    for i in issues:
        head = i.doc if i.doc != "（整集）" else i.ref
        out.append(f"{head}：{i.message}" if head else i.message)
    return out


def stable_id(prefix: str, message: str) -> str:
    """同一类问题给同一个编号：抹掉消息里的具体 ID、路径、摘录与数字再取哈希。"""
    norm = message
    for pat, repl in _VOLATILE:
        norm = pat.sub(repl, norm)
    norm = re.sub(r"\s+", " ", norm).strip()
    return f"{prefix}-{hashlib.sha1(norm.encode('utf-8')).hexdigest()[:6]}"


def _cross_doc_stage(doc: str, msg: str, ref: str) -> str:
    """跨文档一致性问题归到下游阶段验收，不能拿下游旧稿卡上游新稿。

    流水线顺序是 分镜(storyboard) → 视频提示词(video-prompts)。分镜重跑后，
    目录里可能还留着旧《视频提示词.md》，官方 checker 会报「分镜时长与视频提示词
    不一致 / SHOT 与 MOTION 未一一对应」。这些是 video-prompts 生成时必须对齐分镜的
    契约（在 video-prompts 门禁里照样会拦），不归 storyboard。
    """
    if "视频提示词.md" in (doc or "") and "分镜.md" in (doc or ""):
        return "video-prompts"
    if "与视频提示词" in (msg or "") and ("分镜" in msg or (ref or "").startswith("SHOT-")):
        return "video-prompts"
    if (ref or "").startswith("MOTION-") and ("分镜" in (msg or "") or "SHOT" in (msg or "")) and ("不一致" in msg or "一一对应" in msg):
        return "video-prompts"
    return ""


def parse_official(out: str, stage_of) -> LintResult:
    """把官方 checker 的 stdout 解析成问题单。

    ``stage_of`` 是 ``project._stage_of``：把文档名或编号前缀归到阶段 id，
    这样同一条官方报错能落到「谁的阶段」上，而不是全堆在一起。
    """
    res = LintResult()
    for line in (out or "").splitlines():
        m = ERROR_LINE.match(line.strip())
        if not m:
            continue
        level, doc, msg = m.groups()
        doc = (doc or "").strip()
        msg = (msg or "").strip()
        if not msg:
            continue
        ref = doc if doc and not doc.endswith(".md") else ""
        if not ref:
            found = REF_RE.search(msg)
            ref = found.group(1) if found else ""
        res.add(Issue(
            id=stable_id("OFF", msg),
            level="blocker" if level == "ERROR" else "warning",
            source="official",
            doc=doc if doc.endswith(".md") else "（整集）",
            ref=ref,
            message=msg,
            # 官方消息里「必须写成 …」「要拍就写进 …」这类就是修法，原样带出来；
            # 认不出来就留空 —— 猜错的修法比没有修法更糟。
            fix=_extract_fix(msg),
            stage=_cross_doc_stage(doc, msg, ref) or stage_of(doc) or "",
        ))
    return res


def _extract_fix(msg: str) -> str:
    """官方消息里自带修法时截出来。认不出来返回空串。"""
    for marker in ("必须写成", "写成", "要拍就", "不拍就", "需要写成"):
        idx = msg.find(marker)
        if idx >= 0:
            tail = msg[idx:].strip()
            return tail[:160]
    return ""


# ---------- 自有规则 ----------

def _has_section(text: str, name: str) -> bool:
    """有没有 ``## <name>`` 这一节。

    必须按标题行匹配，不能用 ``name in text``：文档的一级标题往往就叫
    「# 导演定调」，子串匹配会把标题当成正文里的那一节，漏报缺节。
    """
    return re.search(rf"^#{{2,4}}\s*{re.escape(name)}", text or "", re.MULTILINE) is not None


def lint_director(text: str) -> LintResult:
    """导演定调.md。官方 checker 不认识这份文档，这里补最小契约。

    只把「导演定调」「节奏规划」定为 blocker —— 它们是 ``stages.py`` 里
    ``required_sections`` 已经声明过的门禁，重复一遍是为了给出编号和修法。
    「剧本微调建议」「分镜策略」在 ``ID_RULES`` 里要求写，但漏写不该拦停整条流水线，
    定为 warning。
    """
    res = LintResult()
    doc = "导演定调.md"
    for idx, (section, level) in enumerate([
        ("导演定调", "blocker"),
        ("节奏规划", "blocker"),
        ("剧本微调建议", "warning"),
        ("分镜策略", "warning"),
    ], start=1):
        if not _has_section(text, section):
            res.add(Issue(
                id=f"DR-{idx:03d}", level=level, source="sidecar", doc=doc,
                stage="director",
                message=f"缺少 `## {section}` 小节",
                fix=f"补一节 `## {section}`" + (
                    "（七项视听决策、母题意象写在这节）" if section == "导演定调"
                    else "（分场情节/情感节奏与转折写在这节）" if section == "节奏规划"
                    else ""
                ),
            ))
    return res


def lint_review(text: str) -> LintResult:
    """审查报告.md。官方 checker 不认识这份文档。

    审查报告是流水线终点，它自己写错格式比别的阶段更危险：结论枚举写错，
    下游（包括未来的剪辑交付）会当成「已通过」。
    """
    res = LintResult()
    doc = "审查报告.md"
    stage = "review"

    verdict = re.search(r"^[-*+]\s*结论\s*[：:]\s*(\S+)", text, re.MULTILINE)
    if not verdict:
        res.add(Issue(
            id="RV-001", level="blocker", source="sidecar", doc=doc, stage=stage,
            message="文首没有 `- 结论：` 行",
            fix="在文首写 `- 结论：APPROVE|APPROVE_WITH_NOTES|PROVISIONAL|REVISE`",
        ))
    elif verdict.group(1) not in REVIEW_VERDICTS:
        res.add(Issue(
            id="RV-002", level="blocker", source="sidecar", doc=doc, stage=stage,
            ref=verdict.group(1),
            message=f"结论 `{verdict.group(1)}` 不在允许的取值里",
            fix="结论只能是 " + " / ".join(REVIEW_VERDICTS),
        ))

    heads = list(REVIEW_HEAD.finditer(text))
    seen: Dict[str, int] = {}
    for m in heads:
        rev = m.group(2)
        seen[rev] = seen.get(rev, 0) + 1
        # 每条问题单的五个字段：缺了只是不好读，不拦门禁
        body = text[m.end(): m.end() + 1200]
        missing = [f for f in REVIEW_FIELDS if not re.search(rf"^[-*+]\s*{f}\s*[：:]", body, re.MULTILINE)]
        if missing:
            res.add(Issue(
                id="RV-004", level="warning", source="sidecar", doc=doc, ref=rev, stage=stage,
                message=f"问题单缺字段：{'、'.join(missing)}",
                fix="每条问题单逐行写 " + " ".join(f"`- {f}：`" for f in REVIEW_FIELDS),
            ))
    for rev, n in seen.items():
        if n > 1:
            res.add(Issue(
                id="RV-003", level="blocker", source="sidecar", doc=doc, ref=rev, stage=stage,
                message=f"问题单编号 {rev} 重复出现 {n} 次",
                fix="每条问题单用独立的 REV- 编号，重复的重新编号",
            ))

    # 标题格式写错（比如用了小写级别、或少了 · 分隔）—— 有 ## 标题却一条都没匹配上
    if not heads and re.search(r"^##\s+\S", text, re.MULTILINE):
        res.add(Issue(
            id="RV-005", level="blocker", source="sidecar", doc=doc, stage=stage,
            message="没有符合格式的问题单标题",
            fix="每条写成 `## <Blocker|Major|Minor|Note> · REV-<编号> · <标题>`",
        ))
    return res


def _lint_placeholder(res: LintResult, text: str, doc: str, stage: str) -> None:
    m = PLACEHOLDER.search(text or "")
    if m:
        res.add(Issue(
            id="GN-001", level="blocker", source="sidecar", doc=doc, stage=stage,
            message=f"仍有未完成的占位内容（{m.group(0)}）",
            fix="把占位词换成实际内容；确实要留的，先跑通再回来补",
        ))


def lint(stage_id: str, text: str, doc: str = "",
         target_seconds: Optional[float] = None) -> LintResult:
    """按阶段跑自有规则。

    官方覆盖得到的阶段只跑通用的占位检查 —— 不重复官方已有的规则。
    ``doc`` 是文档名，缺省时按阶段取默认名。
    ``target_seconds`` 是单集目标时长，只有时长规则（DU-002/004）用得到，
    由 ``project.gate()`` 从项目 brief 里取。
    """
    res = LintResult()
    if not (text or "").strip():
        return res
    if stage_id == "director":
        res = lint_director(text)
    elif stage_id == "review":
        res = lint_review(text)
    doc = doc or _DEFAULT_DOC.get(stage_id, "")
    if stage_id in ("storyboard", "video-prompts"):
        lint_duration(res, text, doc, stage_id, target_seconds)
    if stage_id == "storyboard":
        lint_shot_claims(res, text, doc, stage_id)
    _lint_placeholder(res, text, doc, stage_id)
    return res
