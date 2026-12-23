"""技能装载器：从磁盘读 SKILL.md，不复制、不改写。

技能随仓库入库（``cdzl-drama/skills/``），含两部分：
  1. 上游 drama-skills 的 12 个 ``short-drama*`` 技能（MIT / CC-BY-4.0，保留署名）；
  2. 本项目自建与增强：``short-drama-director`` 整个技能，以及各技能
     ``references/`` 下的结构模型、对白去 AI 味、断章公式、综合审查清单、
     分镜字段/词库等。来源与许可见各技能内的 ``EXTERNAL-SOURCES.md``。

为什么改回入库（原设计是「不 vendor，只依赖路径」）：
  1. 原默认路径 ``~/.claude/skills`` 在部署机上并不存在，实际内容散落在临时
     解压目录里，随时可能被清理——流水线会直接 ``FileNotFoundError``；
  2. 技能已经是本项目的交付物：规则同源、时长档位、漫剧专用规则都要改它，
     与消费它的代码同历史才能回溯「这版规则是谁、什么时候改的」；
  3. 上游仍是独立项目，按目录比对即可看到我们改了什么，出处不丢。

要覆盖到别的位置，设 ``DRAMA_SKILLS_HOME`` 即可（本模块不关心内容来自哪）。
"""

import hashlib
import pathlib
import re
from typing import List, Optional, Sequence, Tuple

from .config import config

FRONTMATTER = re.compile(r"^---\s*\n.*?\n---\s*\n", re.S)


class Skill:
    def __init__(self, name: str, path: pathlib.Path) -> None:
        self.name = name
        self.path = path

    @property
    def skill_md(self) -> pathlib.Path:
        return self.path / "SKILL.md"

    def body(self) -> str:
        """SKILL.md 正文（去掉 YAML frontmatter，frontmatter 是给 Agent 做发现的）。"""
        if not self.skill_md.exists():
            raise FileNotFoundError(
                f"找不到 {self.skill_md}，请检查 DRAMA_SKILLS_HOME 或先安装 drama-skills"
            )
        text = self.skill_md.read_text(encoding="utf-8", errors="replace")
        return FRONTMATTER.sub("", text).strip()

    def references(self) -> List[pathlib.Path]:
        """参考资料：`references/` 目录 + 平级的 `reference.md`。

        摸底 screenwriting-skills 时发现它把参考资料放在**平级 `reference.md`**（单文件），
        而不是 `references/` 目录——按旧实现这类文件会被静默丢掉，正是
        `pick_references_with_report` 要暴露的那类「悄悄少了份资料」问题。
        两种布局都认：吸收谁家的技能都不必先改它的目录结构。
        """
        found: List[pathlib.Path] = []
        refs = self.path / "references"
        if refs.is_dir():
            found.extend(p for p in sorted(refs.rglob("*.md")) if p.is_file())
        sibling = self.path / "reference.md"
        if sibling.is_file():
            found.append(sibling)
        return found

    def digest(self) -> str:
        """SKILL.md 的指纹（sha1 前 12 位）。

        流水线每一步都会把它带进事件里：前端据此能证明「这一步确实装了技能」，
        而不是模型裸跑；技能被改过时指纹会变，也方便事后追「同一段文字是谁写的」。
        """
        if not self.skill_md.is_file():
            return ""
        try:
            return hashlib.sha1(self.skill_md.read_bytes()).hexdigest()[:12]
        except OSError:
            return ""

    def pick_references(
        self, budget: int = 12000, prefer: Optional[Sequence[str]] = None
    ) -> List[Tuple[str, str]]:
        picked, _dropped = self.pick_references_with_report(budget, prefer)
        return picked

    def pick_references_with_report(
        self, budget: int = 12000, prefer: Optional[Sequence[str]] = None
    ) -> Tuple[List[Tuple[str, str]], List[str]]:
        """按需附带参考文件：阶段指定的优先，其次小文件优先，控制总预算。

        `prefer` 是阶段显式点名的文件名（如 merged-review-checklist.md），
        保证加强版规则一定进上下文；其余按体量从小到大补位。

        同时返回**被预算挤掉的文件名**。原来只 `continue` 掉，模型和用户都不知道
        少了哪份资料——事后排查「为什么这次没按规则写」时完全无从下手，
        而 `build_prompt` 的统计里明明写着要报「有没有被预算截断」。
        """
        refs = self.references()
        if not refs:
            return [], []
        pref = [str(x) for x in (prefer or [])]
        pref_rank = {name: i for i, name in enumerate(pref)}

        def sort_key(p: pathlib.Path):
            return (0 if p.name in pref_rank else 1, pref_rank.get(p.name, 0), p.stat().st_size)

        picked: List[Tuple[str, str]] = []
        dropped: List[str] = []
        used = 0
        for p in sorted(refs, key=sort_key):
            try:
                text = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            if used + len(text) > budget:
                dropped.append(p.name)
                continue
            picked.append((p.name, text))
            used += len(text)
        return picked, dropped


def skills_root() -> pathlib.Path:
    home = config.skills_home
    nested = home / "skills"
    return nested if nested.is_dir() else home


def load(name: str) -> Optional[Skill]:
    root = skills_root()
    candidate = root / name
    if (candidate / "SKILL.md").is_file():
        return Skill(name, candidate)
    return None


def available() -> dict:
    """列出本机可用的技能，供前端显示「环境就绪度」。"""
    root = skills_root()
    found = {}
    if root.is_dir():
        for child in sorted(root.iterdir()):
            if (child / "SKILL.md").is_file():
                found[child.name] = True
    return {"root": str(root), "skills": found}
