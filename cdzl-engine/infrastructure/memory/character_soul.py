"""CharacterSoul — 角色深层灵魂结构（荣格原型/阴影/阿尼玛）"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import List


class Archetype(str, Enum):
    HERO = "hero"
    MENTOR = "mentor"
    THRESHOLD_GUARDIAN = "threshold_guardian"
    HERALD = "herald"
    SHAPESHIFTER = "shapeshifter"
    SHADOW = "shadow"
    TRICKSTER = "trickster"
    EVERYMAN = "everyman"
    LOVER = "lover"
    CAREGIVER = "caregiver"
    EXPLORER = "explorer"
    REBEL = "rebel"
    CREATOR = "creator"
    RULER = "ruler"
    SAGE = "sage"
    INNOCENT = "innocent"
    MAGICIAN = "magician"


@dataclass
class ShadowSelf:
    """阴影自我——角色压抑的负面特质"""
    hidden_desires: List[str] = field(default_factory=list)
    repressed_traits: List[str] = field(default_factory=list)
    darkest_fear: str = ""
    expression_trigger: str = ""


@dataclass
class CharacterSoul:
    """角色深层灵魂结构"""
    character_id: str
    archetype: Archetype = Archetype.HERO
    shadow_self: ShadowSelf = field(default_factory=ShadowSelf)
    anima_animus: str = ""  # 阿尼玛/阿尼姆斯特质
    life_theme: str = ""     # 人生主题（如"救赎"、"成长"等）
    core_wound: str = ""     # 核心创伤

    def conflicts_with(self, other: "CharacterSoul") -> bool:
        """检查两个角色的灵魂是否天然冲突"""
        if self.archetype == Archetype.HERO and other.archetype == Archetype.SHADOW:
            return True
        if self.archetype == Archetype.REBEL and other.archetype == Archetype.RULER:
            return True
        return False

    def shadow_influence(self) -> str:
        """阴影对角色行为的影响描述"""
        if self.shadow_self.darkest_fear and self.shadow_self.expression_trigger:
            return f"当 {self.shadow_self.expression_trigger} 时，角色被 {self.shadow_self.darkest_fear} 驱动"
        return "阴影自我尚未觉醒"
