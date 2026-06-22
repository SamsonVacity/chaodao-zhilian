"""CharacterPsyche — 角色心理模型"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import List


class DefenseMechanism(str, Enum):
    DENIAL = "denial"
    PROJECTION = "projection"
    RATIONALIZATION = "rationalization"
    REPRESSION = "repression"
    DISPLACEMENT = "displacement"
    SUBLIMATION = "sublimation"


class CognitiveBias(str, Enum):
    CONFIRMATION = "confirmation"
    OVERCONFIDENCE = "overconfidence"
    NEGATIVITY = "negativity"
    FUNDAMENTAL_ATTRIBUTION = "fundamental_attribution"
    SUNK_COST = "sunk_cost"


@dataclass
class CharacterPsyche:
    """角色心理结构"""
    character_id: str
    belief_system: List[str] = field(default_factory=list)
    defense_mechanisms: List[DefenseMechanism] = field(default_factory=list)
    cognitive_biases: List[CognitiveBias] = field(default_factory=list)
    emotional_triggers: List[str] = field(default_factory=list)

    def check_violation(self, behavior: str) -> bool:
        """检查行为是否违反信念系统"""
        for belief in self.belief_system:
            if belief.lower() in behavior.lower():
                return False
        return True

    def get_defense_response(self, threat: str) -> str:
        """根据防御机制生成角色可能的行为反应"""
        if self.defense_mechanisms:
            mechanism = self.defense_mechanisms[0]
            responses = {
                DefenseMechanism.DENIAL: "否认现实，回避问题",
                DefenseMechanism.PROJECTION: "将自己的问题归咎于他人",
                DefenseMechanism.RATIONALIZATION: "寻找合理化解释来安慰自己",
                DefenseMechanism.REPRESSION: "压抑情绪，表面保持平静",
                DefenseMechanism.DISPLACEMENT: "将情绪转移到其他对象",
                DefenseMechanism.SUBLIMATION: "将负面情绪转化为积极行动",
            }
            return responses.get(mechanism, "本能反应")
        return "不确定的反应"
