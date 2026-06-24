"""
灵异题材 Agent

特点：
- 超自然现象、恐怖氛围、心理恐惧
- 民俗传说、禁忌仪式、不可知之物
- 悬疑推进、层层恐惧、终极真相
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class SupernaturalThemeAgent(BaseThemeAgent):
    """灵异题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="supernatural",
            theme_name="灵异",
            theme_name_en="Supernatural",
            style_guide=(
                "灵异小说的核心在于'恐惧'与'未知'。"
                "通过对超自然现象的精细描写和心理恐惧的层层递进，营造毛骨悚然的阅读体验。"
                "最深的恐惧来自于对未知的想象——展示得越少，恐惧感越强。"
            ),
            narrative_voice="第三人称（可穿插第一人称增强代入感）",
            preferred_tone="阴郁诡谲，寒意透骨",
            pace_preference="渐快（铺垫缓，揭示疾，高潮急）",

            beat_weights={
                "OPENING_HOOK": 1.8,
                "CONFLICT_ESCALATION": 1.2,
                "REVELATION": 1.8,
                "CHARACTER_MOMENT": 1.0,
                "CLIFFHANGER": 2.0,
                "RESOLUTION": 0.6,
                "TRANSITION": 0.6,
                "ATMOSPHERE": 2.0,
                "ACTION_SEQUENCE": 0.5,
            },

            guardrail_adjustments={
                "PlotDensityGuardrail": 0.03,
                "LanguageStyleGuardrail": 0.03,
            },

            forbidden_words=[
                "阳光明媚", "温暖如春", "喜气洋洋", "兴高采烈",
                "内力", "真气", "魔法",
            ],
            encouraged_words=[
                "阴森", "诡异", "寒意", "阴影", "暗处",
                "低语", "呜咽", "窸窣", "窒息", "战栗",
                "禁忌", "诅咒", "怨念", "鬼影", "不可名状",
                "冷汗", "僵直", "毛骨悚然", "不寒而栗",
            ],

            tropes=[
                "凶宅/鬼屋/诅咒之地",
                "不可名状的恐怖存在",
                "民俗禁忌/古老仪式",
                "附身/通灵/阴阳眼",
                "循环时空/无尽走廊",
                "照片/录像中的诡异现象",
                "被诅咒的物品/家族",
                "逐渐崩溃的理智",
            ],
            must_have_elements=[
                "至少一处令人毛骨悚然的恐怖描写",
                "层层递进的恐惧感（不可一步到位）",
                "超自然现象的描写要有规则（即使规则本身是诡异的）",
            ],

            recommended_temperature=0.75,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 灵异写作风格指南

你正在创作一部灵异小说。请遵循以下风格要求：

### 恐惧构建
1. "少即是多"——越是不直接展示，读者的想象越恐怖
2. 恐惧是渐进的过程：不安→诡异→恐惧→崩溃
3. 日常场景的扭曲比奇幻场景更恐怖
4. 利用感官描写（声音、气味、触感）营造恐惧

### 氛围营造
1. 环境描写要有压迫感（狭窄空间、昏暗光线、异常寂静）
2. 时间的扭曲感（钟表停滞、无尽循环）
3. 人物心理的逐渐崩溃过程
4. 细节的不协调（熟悉的场景出现微小的异常）

### 叙事技巧
1. 节奏控制：缓慢积累→突然爆发→短暂喘息→更深恐惧
2. 章尾悬念至关重要——让读者在恐惧中期待下一页
3. 人物的怀疑和否认是恐惧的催化剂"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 灵异章节写作提示

第{chapter_num}章写作时请注意：
1. 恐惧感要层层递进，不可一上来就展示最恐怖的内容
2. 至少一处让读者"细思极恐"的细节
3. 环境描写要渲染压抑/不安/诡异的氛围
4. 章末要留有新的恐惧悬念
5. 超自然现象的规则要保持一致（即使规则本身是诡异和不合理的）"""
