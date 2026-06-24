"""
Wuxia Pipeline — 武侠专用管线

针对武侠题材的专用生成管线，在通用题材管线基础上增加：
- 战斗编排技能的自动注入
- 武功招式描写的特殊处理
- 武侠特有的世界观一致性检查
- 节奏控制（打斗场面与日常场景的切换）
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from .themed_pipeline import ThemedPipeline, ThemedPipelineConfig


class WuxiaPipeline(ThemedPipeline):
    """武侠专用管线"""

    # 武侠特有的额外节拍权重
    _WUXIA_EXTRA_WEIGHTS: Dict[str, float] = {
        "ACTION_SEQUENCE": 2.0,
        "CONFLICT_ESCALATION": 1.5,
        "ATMOSPHERE": 1.3,
        "CHARACTER_MOMENT": 1.2,
    }

    # 武侠节奏模板：action↔rest 的切换模式
    _RHYTHM_PATTERNS = {
        "opening": ["atmosphere", "hook", "action"],
        "development": ["action", "character", "revelation", "action", "transition"],
        "climax": ["action", "revelation", "action", "resolution"],
        "resolution": ["character", "atmosphere", "cliffhanger"],
    }

    def __init__(self):
        config = ThemedPipelineConfig(
            theme_id="wuxia",
            enable_skills=True,
            enable_tropes=True,
            enable_style_rules=True,
            skill_names=["combat_choreography"],
        )
        super().__init__(config)

    def initialize(self) -> Dict[str, Any]:
        """初始化武侠管线，覆盖题材权重"""
        context = super().initialize()

        # 覆盖节拍权重（武侠强化打斗）
        if "beat_weights" in context:
            context["beat_weights"].update(self._WUXIA_EXTRA_WEIGHTS)

        # 注入武侠专用叙事模板
        context["_wuxia_rhythm_patterns"] = self._RHYTHM_PATTERNS

        return context

    def get_wuxia_rhythm(self, phase: str) -> List[str]:
        """
        获取武侠节奏序列

        Args:
            phase: 章节阶段
        Returns:
            该阶段的节拍节奏序列
        """
        return self._RHYTHM_PATTERNS.get(phase, ["action", "character", "transition"])

    def build_action_sequence_prompt(self, num_combatants: int = 2,
                                     battle_type: str = "duel") -> str:
        """
        构建武侠打斗场景的专用 Prompt

        Args:
            num_combatants: 参战人数
            battle_type: 战斗类型 (duel/group/brawl/siege)
        Returns:
            打斗场景 User Prompt
        """
        battle_templates = {
            "duel": "一对一单挑，强调个人招式、内功、身法的对决",
            "group": "多对多群战，强调配合、阵型、混战的现场感",
            "brawl": "混乱斗殴，强调快节奏、出乎意料的转折",
            "siege": "围攻守城，强调战术、规模感和防守策略",
        }

        desc = battle_templates.get(battle_type, battle_templates["duel"])

        return (
            f"请撰写一段武侠打斗场景（{desc}），参战人数{num_combatants}人。\n\n"
            "要求：\n"
            "1. 招式要有具体名称和动作描述（不可只说「施展绝招」）\n"
            "2. 战斗中体现人物性格和武功特点\n"
            "3. 每 3-5 个回合切换视角/描述层面（动作→心理→环境→结果）\n"
            "4. 打斗结果要有意义（受伤/成长/揭示信息/推动情节）\n"
            "5. 避免一招制敌，战斗要有起伏和节奏\n"
        )

    def check_worldview_consistency(self, text: str,
                                    setting_rules: Dict[str, Any]) -> List[str]:
        """
        武侠世界观一致性检查

        Args:
            text: 待检查文本
            setting_rules: 世界观设定（内功体系、门派关系等）
        Returns:
            不一致问题列表
        """
        issues: List[str] = []

        # 检查内力等级术语
        realm_terms = setting_rules.get("realm_terms", [])
        if realm_terms:
            for term in realm_terms:
                # 简单检测：如果使用了不在此世界观的境界术语
                known_realms = setting_rules.get("known_realms", [])
                if term not in known_realms:
                    issues.append(f"使用了未知境界术语：{term}")

        # 检查门派名称
        sect_names = setting_rules.get("sect_names", [])
        mentioned_sects = set()
        for sect in sect_names:
            if sect in text:
                mentioned_sects.add(sect)
        # 不强制检查，仅报告使用了哪些门派

        return issues

    def post_process_combat_scene(self, text: str) -> str:
        """
        后处理打斗场景——增强武侠感

        对已生成的文本进行武侠化润色：
        - 检测并补全招式描述
        - 确保内力/真气的流动描写
        - 添加武侠特有的环境氛围
        """
        # 通过 combat_choreography 技能做后处理
        skills = self._genre_context.get("_active_skills", {})
        if "combat_choreography" in skills:
            skill = skills["combat_choreography"]
            if hasattr(skill, "post_process"):
                return skill.post_process(text)

        return text
