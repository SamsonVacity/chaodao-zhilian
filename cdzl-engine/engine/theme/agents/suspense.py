"""
悬疑题材 Agent

特点：
- 谜题设置、线索铺设、推理逻辑
- 紧张氛围、反转设计、心理描写
- 多线叙事、信息控制、误导与揭示
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class SuspenseThemeAgent(BaseThemeAgent):
    """悬疑题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="suspense",
            theme_name="悬疑",
            theme_name_en="Suspense",
            style_guide=(
                "悬疑小说的核心在于'谜题'与'揭示'。"
                "通过精心的信息控制和节奏把控，引导读者步步深入谜团。"
                "优秀的悬疑作品既有严密的逻辑推理，又有出人意料的反转。"
            ),
            narrative_voice="第三人称（可穿插第一人称视角）",
            preferred_tone="冷峻克制，暗藏张力",
            pace_preference="前慢后快（铺设慢，揭示快，高潮急）",

            beat_weights={
                "OPENING_HOOK": 1.8,
                "CONFLICT_ESCALATION": 1.2,
                "REVELATION": 2.0,
                "CHARACTER_MOMENT": 1.0,
                "CLIFFHANGER": 1.8,
                "RESOLUTION": 0.8,
                "TRANSITION": 0.6,
                "ATMOSPHERE": 1.5,
                "ACTION_SEQUENCE": 0.8,
            },

            guardrail_adjustments={
                "PlotDensityGuardrail": 0.05,
                "ViewpointGuardrail": 0.03,
                "CharacterConsistencyGuardrail": 0.03,
            },

            forbidden_words=[
                "内力", "真气", "魔法", "灵力", "仙术",
                "显而易见", "很明显", "不用想都知道",
            ],
            encouraged_words=[
                "疑点", "线索", "证据", "推理", "不在场证明",
                "目击", "证词", "矛盾", "破绽", "反转",
                "暗处", "阴影", "冷汗", "警觉", "追踪",
                "隐瞒", "谎言", "真相", "动机", "嫌疑人",
            ],

            tropes=[
                "密室/孤岛/封闭空间",
                "不在场证明诡计",
                "叙述性诡计/不可靠叙事者",
                "红鲱鱼/误导线索",
                "多重反转/连环套",
                "双胞胎/替身/身份错位",
                "完美犯罪/高智商犯罪",
                "侦探与罪犯的智力对决",
            ],
            must_have_elements=[
                "至少一个核心谜题或悬念",
                "合理的线索铺设（不可过于明显）",
                "至少一次出人意料的揭示或反转",
            ],

            recommended_temperature=0.7,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 悬疑写作风格指南

你正在创作一部悬疑小说。请遵循以下风格要求：

### 叙事技巧
1. 信息控制是关键——不要一次性给出所有信息
2. 善用"冰山原则"——只展示一角，大部分藏在表面之下
3. 每条线索都应该有双重解读的可能
4. 人物对话中隐藏信息比直接陈述更有力

### 节奏把控
1. 铺设阶段：缓慢积累紧张感，逐条给出线索
2. 推进阶段：加快节奏，线索开始交织
3. 揭示阶段：爆发式揭示，但保留最后的反转
4. 每章结尾制造悬念——让读者必须翻到下一页

### 氛围营造
1. 环境描写要暗藏玄机（天气、光影、声音）
2. 人物心理要体现猜疑和不确定性
3. 细节描写要精确——细微的不协调可能是关键线索"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 悬疑章节写作提示

第{chapter_num}章写作时请注意：
1. 本章至少埋设1条可追溯的线索（对话、细节、环境均可）
2. 保持至少1个未解之谜的悬念感
3. 人物的言行中暗藏动机，不要过于直白
4. 如有揭示场景，确保与前文线索逻辑自洽
5. 章末制造新的疑问或悬念"""
