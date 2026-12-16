"""技能装载器：从磁盘读 drama-skills 的 SKILL.md，不复制、不改写。

为什么不在本仓库 vendor 一份：
  1. drama-skills 是 MIT 第三方项目，vendoring 会让升级变成手工合并；
  2. 它的价值在 SKILL.md + references + scripts，运行时读磁盘即可，改一行都不用；
  3. cdzl 铁律「应用不进 monorepo」，服务只依赖路径，不依赖内容。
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
        refs = self.path / "references"
        if not refs.is_dir():
            return []
        return sorted(p for p in refs.rglob("*.md") if p.is_file())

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
        """按需附带参考文件：阶段指定的优先，其次小文件优先，控制总预算。

        `prefer` 是阶段显式点名的文件名（如 merged-review-checklist.md），
        保证加强版规则一定进上下文；其余按体量从小到大补位。
        """
        refs = self.references()
        if not refs:
            return []
        pref = [str(x) for x in (prefer or [])]
        pref_rank = {name: i for i, name in enumerate(pref)}

        def sort_key(p: pathlib.Path):
            return (0 if p.name in pref_rank else 1, pref_rank.get(p.name, 0), p.stat().st_size)

        picked: List[Tuple[str, str]] = []
        used = 0
        for p in sorted(refs, key=sort_key):
            try:
                text = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            if used + len(text) > budget:
                continue
            picked.append((p.name, text))
            used += len(text)
        return picked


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
