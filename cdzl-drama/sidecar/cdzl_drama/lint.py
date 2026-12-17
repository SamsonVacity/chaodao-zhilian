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
``GN-<3位序号>``   通用（占位内容等）。
"""

import hashlib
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
PLACEHOLDER = re.compile(r"(TODO|待补充|待定|占位|待填|待补全)")

REVIEW_VERDICTS = ("APPROVE", "APPROVE_WITH_NOTES", "PROVISIONAL", "REVISE")
REVIEW_LEVELS = ("Blocker", "Major", "Minor", "Note")
# 审查问题单该有的五个字段（ID_RULES 里写明的契约）
REVIEW_FIELDS = ("位置", "证据", "影响", "修改要求", "规则")
REVIEW_HEAD = re.compile(
    r"^##\s+(Blocker|Major|Minor|Note)\s*·\s*(REV-[A-Z0-9-]+)\s*·\s*(.+?)\s*$",
    re.MULTILINE,
)
# lint() 没拿到文档名时的兜底（调用方一般会传 stage.doc）
_DEFAULT_DOC = {"director": "导演定调.md", "review": "审查报告.md"}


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
            stage=stage_of(doc) or "",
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
            message=f"仍有未完成的占位内容（{m.group(1)}）",
            fix="把占位词换成实际内容；确实要留的，先跑通再回来补",
        ))


def lint(stage_id: str, text: str, doc: str = "") -> LintResult:
    """按阶段跑自有规则。

    官方覆盖得到的阶段只跑通用的占位检查 —— 不重复官方已有的规则。
    ``doc`` 是文档名，缺省时按阶段取默认名。
    """
    res = LintResult()
    if not (text or "").strip():
        return res
    if stage_id == "director":
        res = lint_director(text)
    elif stage_id == "review":
        res = lint_review(text)
    doc = doc or _DEFAULT_DOC.get(stage_id, "")
    _lint_placeholder(res, text, doc, stage_id)
    return res
