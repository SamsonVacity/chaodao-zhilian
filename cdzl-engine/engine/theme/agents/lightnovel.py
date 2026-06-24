"""
轻小说题材 Agent

特点：
- 日式轻小说风格、青春校园、异世界
- 轻松明快的叙事节奏、动漫化表达
- 对话驱动、日常与冒险交织
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class LightNovelThemeAgent(BaseThemeAgent):
    """轻小说题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="lightnovel",
            theme_name="轻小说",
            theme_name_en="Light Novel",
            style_guide=(
                "轻小说的核心在于'轻松阅读'与'角色魅力'。"
                "通过明快的叙事节奏和充满个性的角色塑造，提供愉快的阅读体验。"
                "优秀的轻小说在轻松的表象下可以探讨深刻主题。"
            ),
            narrative_voice="第一人称或第三人称（第一人称更有代入感）",
            preferred_tone="轻松明快，青春洋溢",
            pace_preference="快节奏（对话快，事件快，转场快）",

            beat_weights={
                "OPENING_HOOK": 1.5,
                "CONFLICT_ESCALATION": 1.0,
                "REVELATION": 1.2,
                "CHARACTER_MOMENT": 2.0,
                "CLIFFHANGER": 1.3,
                "RESOLUTION": 0.8,
                "TRANSITION": 0.8,
                "ATMOSPHERE": 0.8,
                "ACTION_SEQUENCE": 1.0,
            },

            guardrail_adjustments={
                "CharacterConsistencyGuardrail": 0.03,
                "LanguageStyleGuardrail": 0.03,
            },

            forbidden_words=[
                "之乎者也", "老夫", "贫道", "本座",
            ],
            encouraged_words=[
                "吐槽", "日常", "社团", "转校生", "青梅竹马",
                "傲娇", "天然呆", "中二病", "妹控", "后宫",
                "学园祭", "修学旅行", "合宿", "打工",
                "异世界", "转生", "召唤", "冒险者公会",
            ],

            tropes=[
                "普通高中生卷入非凡事件",
                "转生/穿越到异世界",
                "校园日常与非日常的交织",
                "青梅竹马vs天降系",
                "社团活动/学园祭/合宿",
                "隐藏身份/真实身份暴露",
                "弱气主角的成长",
                "日常喜剧中的温馨时刻",
            ],
            must_have_elements=[
                "至少一位性格鲜明的核心角色",
                "对话占较大篇幅（轻小说以对话驱动为主）",
                "轻松愉快的基调（即使有严肃情节也不失温暖）",
            ],

            recommended_temperature=0.8,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 轻小说写作风格指南

你正在创作一部轻小说。请遵循以下风格要求：

### 叙事风格
1. 叙述要有"口语感"——仿佛主角在跟你聊天
2. 善用内心独白和吐槽增强趣味性
3. 对话是驱动情节的主要手段
4. 段落简短，节奏明快——避免大段冗长描写

### 角色塑造
1. 角色要有鲜明的"萌点"或"标签"（但不是刻板化）
2. 角色之间的互动和化学反应是核心看点
3. 日常对话中展现角色性格
4. 即使是配角也要有自己的高光时刻

### 场景转换
1. 章节之间可以跳跃，不必严格连续
2. 善用"日常篇"和"事件篇"交替结构
3. 轻松情节和严肃情节的比例约为 7:3"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 轻小说章节写作提示

第{chapter_num}章写作时请注意：
1. 对话比例不低于 40%（轻小说是对话驱动的）
2. 至少一处幽默/吐槽/反差萌情节
3. 角色互动要有化学反应——不只是对话，是性格碰撞
4. 叙事节奏明快，段落简短易读
5. 即使是严肃场景，也不要丢掉轻松感的底色"""
