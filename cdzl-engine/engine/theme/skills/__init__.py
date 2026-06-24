"""跨题材写作技能模块

提供与具体题材无关、但可被任意题材调用的写作技能：
- CombatChoreographySkill  — 战斗编排
- CultivationSystemSkill    — 修炼体系
- DeductionLogicSkill       — 推理逻辑
- EmotionRhythmSkill        — 情感节奏
- CustomThemeWrapper        — 自定义包装器
"""

from .combat_choreography import CombatChoreographySkill, combat_choreography
from .cultivation_system import CultivationSystemSkill, cultivation_system
from .deduction_logic import DeductionLogicSkill, deduction_logic
from .emotion_rhythm import EmotionRhythmSkill, emotion_rhythm
from .custom_wrapper import CustomThemeWrapper, custom_wrapper

__all__ = [
    "CombatChoreographySkill",
    "combat_choreography",
    "CultivationSystemSkill",
    "cultivation_system",
    "DeductionLogicSkill",
    "deduction_logic",
    "EmotionRhythmSkill",
    "emotion_rhythm",
    "CustomThemeWrapper",
    "custom_wrapper",
]
