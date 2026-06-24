"""
都市题材 Agent

特点：
- 现代都市生活场景
- 职场、情感、社会议题
- 快节奏叙事、对话驱动
- 现实主义基调
"""

from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class UrbanThemeAgent(BaseThemeAgent):
    """都市题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="urban",
            theme_name="都市",
            theme_name_en="Urban",
            style_guide=(
                "都市小说的核心在于真实感和共鸣。"
                "故事发生在读者熟悉的现代城市环境中，"
                "聚焦于职场、情感、家庭、社会等现实议题。"
                "语言应简洁有力，对话要真实自然。"
            ),
            narrative_voice="第三人称（可穿插第一人称内心独白）",
            preferred_tone="现实主义，略带冷峻",
            pace_preference="快节奏",

            # 节拍权重：对话和人物驱动为主
            beat_weights={
                "OPENING_HOOK": 1.5,
                "CONFLICT_ESCALATION": 1.3,
                "REVELATION": 1.0,
                "CHARACTER_MOMENT": 1.8,
                "CLIFFHANGER": 1.2,
                "RESOLUTION": 0.8,
                "TRANSITION": 1.0,
                "ATMOSPHERE": 0.7,
                "ACTION_SEQUENCE": 0.5,
            },

            # 护栏调整
            guardrail_adjustments={
                "CharacterConsistencyGuardrail": 0.05,
                "ViewpointGuardrail": 0.03,
            },

            # 词汇约束
            forbidden_words=[
                "内力", "真气", "魔法", "仙术", "妖力",
                "斗气", "灵力", "神识", "丹田", "元婴",
            ],
            encouraged_words=[
                "写字楼", "地铁", "咖啡", "会议", "方案",
                "朋友圈", "加班", "房租", "跳槽", "相亲",
            ],

            # 经典元素
            tropes=[
                "职场晋升与办公室政治",
                "都市情感纠葛（恋爱/婚姻/背叛）",
                "小人物的逆袭之路",
                "阶层跨越与身份焦虑",
                "都市孤独感与社交网络",
                "理想与现实的冲突",
            ],
            must_have_elements=[
                "真实的现代都市场景描写",
                "有深度的社会议题探讨",
                "人物关系要复杂且真实",
            ],

            recommended_temperature=0.75,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 都市写作风格指南

你正在创作一部都市小说。请遵循以下风格要求：

### 语言风格
1. 使用现代、简洁、有质感的语言
2. 对话要真实自然，符合人物的年龄、职业、性格
3. 避免过度华丽的修辞，注重精准和克制
4. 适当使用行业术语增强真实感

### 场景构建
1. 城市要有"温度"——地铁的拥挤、写字楼的冰冷、夜市的烟火气
2. 每个场景都服务于人物状态或情节推进
3. 利用现代科技元素（手机、社交网络）增强代入感

### 人物塑造
1. 人物要有现实感——优点和缺点并存
2. 职业背景深刻影响人物的思维方式和行为习惯
3. 情感线要细腻，不浮夸"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 都市章节写作提示

第{chapter_num}章写作时请注意：
1. 场景要有现代都市的质感（具体的地点、时间、氛围）
2. 对话要推动情节或揭示人物关系
3. 适当加入社会观察和人性洞察
4. 节奏明快，避免冗长的内心独白"""
