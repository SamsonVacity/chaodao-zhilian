"""
军事题材 Agent

特点：
- 战争描写、战术战略、军事体系
- 铁血军魂、兄弟情义、家国情怀
- 专业军事术语、真实战场氛围
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class MilitaryThemeAgent(BaseThemeAgent):
    """军事题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="military",
            theme_name="军事",
            theme_name_en="Military",
            style_guide=(
                "军事小说的核心在于'战争'与'人性'。"
                "通过真实的军事描写和战场还原，展现战争中的勇气、牺牲与抉择。"
                "优秀的军事作品既有专业的军事知识，又有深刻的人性探讨。"
            ),
            narrative_voice="第三人称",
            preferred_tone="硬朗冷峻，铁血铮铮",
            pace_preference="快节奏（战场疾，谋略稳，过渡紧）",

            beat_weights={
                "OPENING_HOOK": 1.5,
                "CONFLICT_ESCALATION": 1.8,
                "REVELATION": 1.0,
                "CHARACTER_MOMENT": 1.3,
                "CLIFFHANGER": 1.5,
                "RESOLUTION": 0.7,
                "TRANSITION": 0.6,
                "ATMOSPHERE": 0.8,
                "ACTION_SEQUENCE": 2.0,
            },

            guardrail_adjustments={
                "PlotDensityGuardrail": 0.03,
                "LanguageStyleGuardrail": 0.03,
            },

            forbidden_words=[
                "内力", "真气", "魔法", "灵力", "仙术",
                "柔美", "婉约", "缠绵", "风花雪月",
            ],
            encouraged_words=[
                "战术", "战略", "阵地", "突击", "狙击",
                "火力", "掩护", "侦察", "渗透", "防御",
                "兄弟", "使命", "牺牲", "荣誉", "忠诚",
                "战场", "前线", "指挥部", "弹药", "装备",
            ],

            tropes=[
                "以弱胜强的经典战役",
                "特种部队/精英小队",
                "战场兄弟情/生死之交",
                "卧底/潜伏/情报战",
                "战争中的道德困境",
                "铁血军魂/老兵传承",
                "绝地反击/背水一战",
                "现代战争中的科技较量",
            ],
            must_have_elements=[
                "专业的军事术语和战术描写",
                "至少一次紧张的战斗/行动场面",
                "军人的职业精神和纪律体现",
            ],

            recommended_temperature=0.75,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 军事写作风格指南

你正在创作一部军事小说。请遵循以下风格要求：

### 军事专业度
1. 战术描写要专业——使用正确的军事术语
2. 武器装备要写实——型号、性能、使用方式要准确
3. 指挥体系和组织结构要符合现实
4. 战斗场面要兼顾宏观（战略）和微观（单兵视角）

### 战场氛围
1. 战争不是游戏——要体现战争的残酷和代价
2. 战斗描写的节奏：紧张→爆发→喘息→再紧张
3. 战场环境的描写（硝烟、声音、气味）增强沉浸感
4. 战友情的描写要有克制——铁血中的柔情更有力量

### 叙事风格
1. 语言硬朗直接，避免过度修饰
2. 对话要有军人的简洁和力度
3. 行动描写优先于心理描写"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 军事章节写作提示

第{chapter_num}章写作时请注意：
1. 如有战斗场面，请从战术层面描写（部署→交火→转折→结果）
2. 武器装备使用要具体（型号+操作+效果）
3. 军人对话要简洁有力，体现职业特征
4. 战场上的人性抉择是最有力的情节驱动力"""
