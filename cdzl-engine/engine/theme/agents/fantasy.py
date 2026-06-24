"""
奇幻题材 Agent

特点：
- 架空世界构建
- 魔法体系/种族设定
- 史诗级冒险旅程
- 英雄成长叙事
"""

from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class FantasyThemeAgent(BaseThemeAgent):
    """奇幻题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="fantasy",
            theme_name="奇幻",
            theme_name_en="Fantasy",
            style_guide=(
                "奇幻小说的核心在于'世界构建'和'惊奇感'。"
                "一个自洽的魔法体系、丰富的种族设定、史诗级的冒险旅程，"
                "是奇幻小说的三大支柱。语言应富有想象力和画面感。"
            ),
            narrative_voice="第三人称（史诗视角）",
            preferred_tone="恢弘壮阔，充满惊奇感",
            pace_preference="中速（铺垫细，高潮猛）",

            # 节拍权重：世界观揭示和冒险为重
            beat_weights={
                "OPENING_HOOK": 1.3,
                "CONFLICT_ESCALATION": 1.2,
                "REVELATION": 1.8,
                "CHARACTER_MOMENT": 1.0,
                "CLIFFHANGER": 1.2,
                "RESOLUTION": 0.8,
                "TRANSITION": 0.8,
                "ATMOSPHERE": 1.5,
                "ACTION_SEQUENCE": 1.3,
            },

            # 护栏调整
            guardrail_adjustments={
                "PlotDensityGuardrail": 0.05,
                "LanguageStyleGuardrail": 0.03,
            },

            # 词汇约束
            forbidden_words=[
                "手机", "电脑", "汽车", "飞机", "网络",
                "公司", "上班", "工资", "房贷", "保险",
            ],
            encouraged_words=[
                "魔法", "咒语", "龙", "精灵", "矮人",
                "王国", "预言", "神器", "传送门", "元素",
                "冒险", "遗迹", "公会", "骑士", "法师",
            ],

            # 经典元素
            tropes=[
                "天选之人的命运之旅",
                "古老预言的逐步应验",
                "魔法学院的修炼成长",
                "种族间的冲突与联盟",
                "失落文明的秘密",
                "神器/圣物的寻找之旅",
                "黑暗势力的崛起与对抗",
            ],
            must_have_elements=[
                "详细的魔法体系或超自然规则说明",
                "至少一个令人惊叹的世界景观描写",
                "英雄旅程的关键节点推进",
            ],

            recommended_temperature=0.8,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 奇幻写作风格指南

你正在创作一部奇幻小说。请遵循以下风格要求：

### 世界观构建
1. 魔法/超自然体系要内部逻辑自洽
2. 世界设定通过故事自然展现，避免"信息倾倒"
3. 种族/文化设定要有深度，不只是表面标签

### 语言风格
1. 描写要有画面感和史诗感
2. 魔法/战斗场景注重视觉冲击力和想象力
3. 对话可以略带古风，但不宜过于晦涩

### 叙事节奏
1. 冒险旅程遵循"英雄之旅"经典结构
2. 在行动中揭示世界观，而非静态讲解
3. 每个场景都为更大的史诗服务"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 奇幻章节写作提示

第{chapter_num}章写作时请注意：
1. 如有魔法/超自然元素，请详细且合理地描写
2. 世界观的揭示要自然融入叙事
3. 场景要有奇幻世界的质感（奇异的景观、神秘的氛围）
4. 保持史诗感，即使是日常场景也要有"更大的事情在发生"的暗示"""
