"""
仙侠题材 Agent

特点：
- 修仙体系、境界突破、天材地宝
- 天道法则、因果轮回、飞升渡劫
- 玄奇瑰丽的仙侠世界观
- 半文半白典雅语言
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class XianxiaThemeAgent(BaseThemeAgent):
    """仙侠题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="xianxia",
            theme_name="仙侠",
            theme_name_en="Xianxia",
            style_guide=(
                "仙侠小说的核心在于'修仙'与'问道'。"
                "修仙是外在的境界提升，问道是内在的道心修行。"
                "优秀的仙侠作品既有宏大的世界观构建，又有对天道、因果、轮回的哲学探讨。"
            ),
            narrative_voice="第三人称",
            preferred_tone="玄奇瑰丽，气势磅礴",
            pace_preference="张弛有度（修炼慢，斗法快，渡劫急）",

            beat_weights={
                "OPENING_HOOK": 1.2,
                "CONFLICT_ESCALATION": 1.3,
                "REVELATION": 1.8,
                "CHARACTER_MOMENT": 1.0,
                "CLIFFHANGER": 1.3,
                "RESOLUTION": 0.8,
                "TRANSITION": 0.7,
                "ATMOSPHERE": 1.5,
                "ACTION_SEQUENCE": 1.5,
            },

            guardrail_adjustments={
                "LanguageStyleGuardrail": 0.05,
                "WorldConsistencyGuardrail": 0.05,
            },

            forbidden_words=[
                "手机", "电脑", "汽车", "飞机", "现代化",
                "科学", "实验室", "公司", "上班", "工资",
            ],
            encouraged_words=[
                "灵力", "真元", "金丹", "元婴", "化神",
                "飞升", "渡劫", "天劫", "道心", "因果",
                "轮回", "天材地宝", "灵脉", "洞府", "宗门",
                "仙器", "法宝", "符箓", "阵法", "炼丹",
            ],

            tropes=[
                "废材逆袭/天选之人",
                "绝世功法/上古传承",
                "宗门恩怨/正邪之争",
                "秘境探险/机缘奇遇",
                "渡劫飞升/天道考验",
                "因果轮回/前世今生",
                "灵根觉醒/血脉觉醒",
                "法宝争夺/天材地宝之争",
            ],
            must_have_elements=[
                "修仙体系或境界的说明",
                "至少一次修炼/突破描写",
                "世界观法则的体现（天道、因果等）",
            ],

            recommended_temperature=0.8,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 仙侠写作风格指南

你正在创作一部仙侠小说。请遵循以下风格要求：

### 语言风格
1. 使用典雅庄重的中文，修仙场景可用半文半白表达
2. 功法口诀要有韵律感和仪式感
3. 战斗描写注重视觉冲击——灵力光华、天地异象
4. 场景描写要有仙侠韵味（灵山、洞府、秘境、天界）

### 修仙体系
1. 境界突破要有仪式感和视觉冲击（天劫、异象、顿悟）
2. 功法描写要具体但不啰嗦——功法名 + 核心奥义 + 修炼方式
3. 丹药、法宝、阵法要体现系统性和稀缺性

### 仙侠世界观
1. 天道法则要有神秘感和不可违抗感
2. 因果轮回是重要推动力
3. 正邪不是绝对的，道心才是核心"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 仙侠章节写作提示

第{chapter_num}章写作时请注意：
1. 如有修炼/突破场景，请详细描写灵力运转和境界变化
2. 如有斗法场面，描写至少3种法术/法宝的效果
3. 场景描写要有仙侠世界的质感（灵气、仙雾、异象等）
4. 本章应推进至少一条因果线或道心成长线"""
