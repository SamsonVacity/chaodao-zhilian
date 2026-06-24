"""
历史题材 Agent

特点：
- 历史考据、时代风貌、真实事件
- 权谋斗争、家国天下、人物命运
- 古典语言、时代质感
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class HistoricalThemeAgent(BaseThemeAgent):
    """历史题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="historical",
            theme_name="历史",
            theme_name_en="Historical",
            style_guide=(
                "历史小说的核心在于'真实'与'演绎'的平衡。"
                "在尊重历史框架的基础上，赋予人物血肉和情感。"
                "优秀的历史作品让读者在故事中感受时代的脉搏。"
            ),
            narrative_voice="第三人称",
            preferred_tone="厚重沉稳，典雅庄重",
            pace_preference="中慢速（格局铺陈慢，事件推进稳）",

            beat_weights={
                "OPENING_HOOK": 1.0,
                "CONFLICT_ESCALATION": 1.3,
                "REVELATION": 1.2,
                "CHARACTER_MOMENT": 1.8,
                "CLIFFHANGER": 1.0,
                "RESOLUTION": 1.0,
                "TRANSITION": 0.8,
                "ATMOSPHERE": 1.5,
                "ACTION_SEQUENCE": 0.8,
            },

            guardrail_adjustments={
                "CharacterConsistencyGuardrail": 0.05,
                "LanguageStyleGuardrail": 0.05,
                "WorldConsistencyGuardrail": 0.03,
            },

            forbidden_words=[
                "手机", "电脑", "互联网", "微信", "微博",
                "现代化", "高科技", "飞机", "火车", "汽车",
                "OK", "cool", "nice", "科学实验",
            ],
            encouraged_words=[
                "陛下", "殿下", "大人", "臣", "微臣",
                "奏折", "圣旨", "朝堂", "边疆", "军报",
                "世家", "门阀", "科举", "商贾", "漕运",
                "宴饮", "雅集", "诗会", "琴棋书画",
            ],

            tropes=[
                "庙堂权谋/朝堂斗争",
                "乱世英雄/时势造英雄",
                "家国情怀/忠义两难",
                "世家大族的兴衰",
                "商战/漕运/盐铁之争",
                "才子佳人/红颜薄命",
                "改朝换代/宫廷政变",
                "文人风骨/士大夫精神",
            ],
            must_have_elements=[
                "符合历史时代的社会风貌描写",
                "至少一处历史细节或典故的化用",
                "人物言行符合其时代身份和阶级",
            ],

            recommended_temperature=0.7,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 历史写作风格指南

你正在创作一部历史小说。请遵循以下风格要求：

### 历史考据
1. 社会制度、官制、礼仪要符合时代设定
2. 衣食住行的细节要体现时代质感
3. 历史背景作为底色，不要过度堆砌史实
4. 如有真实历史人物出场，言行要符合其历史形象

### 语言风格
1. 叙述语言保持典雅但不过度文言
2. 对话要根据人物身份区分——帝王有帝王语，庶民有庶民言
3. 适当使用时代称谓和敬语
4. 避免现代词汇和现代思维方式

### 叙事重点
1. 人物命运与时代洪流的关系
2. 权谋斗争中的智慧与人性
3. 个人选择在历史进程中的意义"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 历史章节写作提示

第{chapter_num}章写作时请注意：
1. 场景描写要体现时代特征（建筑、服饰、器物、饮食）
2. 人物对话要符合身份和时代（官场用语、市井俚语要区分）
3. 如有政治/军事描写，确保逻辑合理
4. 时代氛围要贯穿始终——让读者感受到那个时代的呼吸"""
