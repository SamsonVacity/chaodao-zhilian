"""
言情题材 Agent

特点：
- 以情感发展为主线，爱情关系为核心
- 角色心理描写细腻，情感张力丰富
- 多视角内心独白，对话驱动
- 温柔细腻的叙述基调
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class RomanceThemeAgent(BaseThemeAgent):
    """言情题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="romance",
            theme_name="言情",
            theme_name_en="Romance",
            style_guide=(
                "言情小说的核心在于情感的真实与共鸣。"
                "以人物之间的情感纠葛为主线，聚焦爱情、亲情、友情的发展与演变。"
                "注重角色内心世界的细腻描绘，情感层次的递进要自然流畅。"
                "语言应温暖细腻，对话要真实动人，避免空洞的甜言蜜语。"
            ),
            narrative_voice="第三人称（灵活切换多角色视角）",
            preferred_tone="温柔细腻，情感丰沛",
            pace_preference="中等节奏，情感爆发点密集",
            typical_length=(2000, 5000),
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return (
            "你是一位擅长写言情小说的作家。"
            "请注重角色之间的情感互动，细致描绘人物的心理活动和情感变化。"
            "运用丰富的感官描写（触觉、视觉、嗅觉、听觉）来增强情感沉浸感。"
            "情感发展要有层次和递进，从初识→好感→暧昧→表白→磨合→深爱。"
            "避免套路化的甜宠桥段，追求真实而深刻的情感交流。"
            "可以在关键时刻使用第一人称内心独白来增强代入感。"
        )

    def get_tropes_description(self) -> str:
        return (
            "言情经典套路："
            "破镜重圆、先婚后爱、暗恋成真、欢喜冤家、"
            "青梅竹马、身份悬殊、契约关系、久别重逢、"
            "单向暗恋→双向奔赴、治愈救赎。"
        )

    def get_beat_preferences(self) -> dict:
        return {
            "OPENING_HOOK": 1.0,
            "CONFLICT_ESCALATION": 0.6,
            "REVELATION": 1.2,
            "CHARACTER_MOMENT": 1.8,
            "CLIFFHANGER": 1.0,
            "RESOLUTION": 1.4,
            "TRANSITION": 0.8,
            "ATMOSPHERE": 1.3,
            "ACTION_SEQUENCE": 0.3,
        }

    def get_guardrail_adjustments(self) -> dict:
        return {
            "character_consistency": 1.2,
            "language_style": 1.1,
            "plot_density": 0.8,
            "rhythm": 1.1,
            "viewpoint": 1.2,
            "macro_pacing": 0.9,
            "naming": 0.8,
        }

    def get_prose_style_rules(self) -> list:
        return [
            "强化情感词汇密度（如「心动」「悸动」「温柔」「依恋」）",
            "感官描写占比不低于15%（触觉、视觉、嗅觉、听觉）",
            "每 500 字至少一次内心独白或心理描写",
            "对话中体现人物性格和情感状态",
            "避免空洞的甜言蜜语堆砌",
        ]

    def get_forbidden_words(self) -> list:
        return [
            "绝美", "宠溺", "腹黑", "邪魅", "霸道总裁",
            "傻白甜", "玛丽苏", "杰克苏",
        ]

    def get_encouraged_words(self) -> list:
        return [
            "温柔", "目光", "指尖", "心跳", "呼吸",
            "靠近", "悸动", "温暖", "依赖", "默契",
            "理解", "陪伴", "守候", "在意", "勇敢",
        ]

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 言情章节写作提示

第{chapter_num}章写作时请注意：
1. 聚焦角色之间的情感互动和心理变化
2. 运用感官描写（触觉、视觉、嗅觉、听觉）增强沉浸感
3. 情感发展要有层次，避免突兀的心动
4. 对话中体现人物真实性格和情感状态
5. 关键场景可采用内心独白增强代入感"""

    def get_recommended_temperature(self) -> float:
        return 0.85

    def get_recommended_max_tokens(self) -> int:
        return 4096
