"""
武侠题材 Agent

特点：
- 武功体系、内功心法、招式描写
- 江湖恩怨、门派斗争
- 侠义精神、快意恩仇
- 古风语言、半文半白
"""

from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class WuxiaThemeAgent(BaseThemeAgent):
    """武侠题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="wuxia",
            theme_name="武侠",
            theme_name_en="Wuxia",
            style_guide=(
                "武侠小说的核心在于'武'与'侠'的结合。"
                "'武'是外在的功夫技艺，'侠'是内在的精神追求。"
                "优秀的武侠作品既有精彩的打斗场面，又有深刻的人性探讨。"
            ),
            narrative_voice="第三人称",
            preferred_tone="古朴苍劲",
            pace_preference="张弛有度（打斗快，文戏慢）",

            # 节拍权重：动作和冲突是武侠的核心
            beat_weights={
                "OPENING_HOOK": 1.2,
                "CONFLICT_ESCALATION": 1.5,
                "REVELATION": 1.2,
                "CHARACTER_MOMENT": 1.0,
                "CLIFFHANGER": 1.3,
                "RESOLUTION": 0.8,
                "TRANSITION": 0.7,
                "ATMOSPHERE": 1.0,
                "ACTION_SEQUENCE": 1.8,
            },

            # 护栏调整：语言风格更重要
            guardrail_adjustments={
                "LanguageStyleGuardrail": 0.05,
                "CharacterConsistencyGuardrail": 0.0,
            },

            # 词汇约束
            forbidden_words=[
                "手机", "电脑", "汽车", "飞机", "现代化",
                "科学", "基因", "数据", "系统", "网络",
            ],
            encouraged_words=[
                "内力", "真气", "剑法", "拳法", "轻功",
                "江湖", "武林", "门派", "秘籍", "心法",
                "侠义", "恩怨", "师门", "前辈", "后生",
            ],

            # 经典元素
            tropes=[
                "绝世武功秘籍的争夺",
                "正邪两派的较量",
                "隐世高人的指点",
                "身世之谜的揭开",
                "兄弟反目/红颜知己",
                "武林大会/比武招亲",
                "以弱胜强的逆袭",
            ],
            must_have_elements=[
                "至少一场精彩的打斗描写",
                "武功或内功的体系说明",
                "江湖规矩或门派传统的体现",
            ],

            recommended_temperature=0.8,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 武侠写作风格指南

你正在创作一部武侠小说。请遵循以下风格要求：

### 语言风格
1. 使用古朴典雅的中文，适当融入半文半白的表达
2. 对话中可以使用"江湖切口"（如"阁下""兄台""前辈"）
3. 描写武功时注重动作的韵律感和画面感
4. 环境描写要有古风意境（竹林、山巅、客栈、古刹）

### 武功体系
1. 武功描写要具体但不啰嗦——招式名 + 效果 + 意境
2. 内功心法要有层次感（入门→小成→大成→圆满）
3. 打斗节奏：快慢交替，关键招式特写

### 江湖氛围
1. 体现江湖的规矩与道义
2. 正邪不是绝对的，灰色地带更有深度
3. 人情冷暖、恩怨情仇是推动情节的重要动力"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 武侠章节写作提示

第{chapter_num}章写作时请注意：
1. 如有打斗场面，请详细描写至少3个关键招式
2. 人物对话中适当体现江湖地位和辈分
3. 场景描写要有武侠世界的质感（风、沙、剑气、杀气等）
4. 本章应推进至少一条江湖恩怨线"""
