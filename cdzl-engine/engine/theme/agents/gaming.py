"""
游戏题材 Agent

特点：
- 游戏世界设定、等级系统、职业体系
- VR/全息/异世界游戏体验
- 玩家交互、公会战争、副本攻略
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class GamingThemeAgent(BaseThemeAgent):
    """游戏题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="gaming",
            theme_name="游戏",
            theme_name_en="Gaming/LitRPG",
            style_guide=(
                "游戏题材小说的核心在于'游戏系统'与'冒险成长'。"
                "通过游戏化的世界观设定，展现主角在虚拟或游戏化世界中的成长历程。"
                "优秀的游戏题材作品既有爽快的升级体验，又有丰富的人物塑造。"
            ),
            narrative_voice="第三人称（可穿插系统提示的第一人称视角）",
            preferred_tone="明快爽利，热血沸腾",
            pace_preference="快节奏（战斗快，升级快，探索快）",

            beat_weights={
                "OPENING_HOOK": 1.3,
                "CONFLICT_ESCALATION": 1.3,
                "REVELATION": 1.5,
                "CHARACTER_MOMENT": 1.0,
                "CLIFFHANGER": 1.5,
                "RESOLUTION": 0.8,
                "TRANSITION": 0.7,
                "ATMOSPHERE": 0.8,
                "ACTION_SEQUENCE": 1.8,
            },

            guardrail_adjustments={
                "WorldConsistencyGuardrail": 0.05,
                "PlotDensityGuardrail": 0.03,
            },

            forbidden_words=[
                "内力", "真气", "仙术", "道心",
            ],
            encouraged_words=[
                "等级", "经验值", "技能", "装备", "属性",
                "副本", "BOSS", "掉落", "强化", "附魔",
                "公会", "组队", "PK", "排行榜", "成就",
                "隐藏任务", "稀有道具", "限定称号",
            ],

            tropes=[
                "穿越到游戏世界/被困在游戏中",
                "隐藏职业/唯一职业",
                "新手村逆袭/越级挑战",
                "全服公告/世界第一",
                "隐藏副本/隐藏BOSS首杀",
                "游戏与现实交错影响",
                "公会战争/国战/竞技场",
                "装备打造/强化失败/逆天运气",
            ],
            must_have_elements=[
                "清晰的游戏系统规则（等级、技能、装备等）",
                "至少一次爽快的战斗/打怪/副本描写",
                "系统规则前后一致（不可随意改规则）",
            ],

            recommended_temperature=0.8,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 游戏题材写作风格指南

你正在创作一部游戏题材小说。请遵循以下风格要求：

### 游戏系统
1. 系统规则要清晰——等级、技能、装备、货币体系要有逻辑
2. 数值要克制——不要让主角过于无敌，保持挑战感
3. 系统提示可以用特殊格式呈现，增强游戏感
4. 新能力/装备的获取要有成就感——不可随手可得

### 战斗描写
1. 战斗要有策略性——不是单纯数值碾压
2. 技能描写要具体（名称+效果+冷却/消耗）
3. BOSS战要有机制设计——不是硬打能赢的
4. 团队配合比个人英雄主义更有看头

### 成长体系
1. 升级要有仪式感和获得感
2. 能力的成长要体现在剧情中
3. 装备和技能的搭配体现策略深度"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 游戏题材章节写作提示

第{chapter_num}章写作时请注意：
1. 如有战斗/副本场景，请详细描写策略和技能使用
2. 如有升级/获得新能力，请渲染成就感和能力变化
3. 游戏系统的展示要自然融入叙事（不要纯数据面板）
4. 保持系统规则的一致性——之前设定的规则不可随意打破"""
