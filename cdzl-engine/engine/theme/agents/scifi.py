"""
科幻题材 Agent

特点：
- 科技设定、未来世界、科学逻辑
- 人类命运、AI伦理、宇宙探索
- 硬科幻的严谨性与软科幻的人文关怀
"""
from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class SciFiThemeAgent(BaseThemeAgent):
    """科幻题材 Agent"""

    def __init__(self):
        config = ThemeConfig(
            theme_id="scifi",
            theme_name="科幻",
            theme_name_en="Sci-Fi",
            style_guide=(
                "科幻小说的核心在于'设定'与'思辨'。"
                "通过科学合理的世界观构建，探讨技术发展对人类社会的深远影响。"
                "优秀的科幻作品既有扎实的科学逻辑，又有深刻的人文关怀。"
            ),
            narrative_voice="第三人称",
            preferred_tone="理性克制，暗含惊奇",
            pace_preference="中速（设定铺陈慢，科技展示快）",

            beat_weights={
                "OPENING_HOOK": 1.5,
                "CONFLICT_ESCALATION": 1.2,
                "REVELATION": 1.8,
                "CHARACTER_MOMENT": 1.0,
                "CLIFFHANGER": 1.3,
                "RESOLUTION": 0.8,
                "TRANSITION": 0.8,
                "ATMOSPHERE": 1.3,
                "ACTION_SEQUENCE": 1.0,
            },

            guardrail_adjustments={
                "WorldConsistencyGuardrail": 0.05,
                "PlotDensityGuardrail": 0.03,
                "LanguageStyleGuardrail": 0.03,
            },

            forbidden_words=[
                "内力", "真气", "魔法", "灵力", "仙术",
                "江湖", "武林", "心法", "秘籍",
            ],
            encouraged_words=[
                "量子", "纳米", "人工智能", "神经网络", "基因编辑",
                "星际", "殖民地", "虫洞", "曲速", "暗物质",
                "意识上传", "虚拟现实", "赛博格", "奇点", "文明",
                "实验室", "数据", "算法", "协议", "能源",
            ],

            tropes=[
                "AI觉醒/机器获得意识",
                "外星文明/第一次接触",
                "时间旅行/平行宇宙",
                "赛博朋克/高科技低生活",
                "太空歌剧/星际战争",
                "基因改造/超人类主义",
                "反乌托邦/技术控制社会",
                "末世废土/文明重建",
            ],
            must_have_elements=[
                "至少一项核心科技设定的展示",
                "科技对人类/社会影响的体现",
                "设定内部逻辑自洽（不可前后矛盾）",
            ],

            recommended_temperature=0.75,
            recommended_max_tokens=4096,
        )
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return """## 科幻写作风格指南

你正在创作一部科幻小说。请遵循以下风格要求：

### 科技设定
1. 科技设定要有科学逻辑基础——即使虚构，也要有内在一致性
2. 不要大段"说明文"式解释科技，通过人物使用和对话自然展示
3. 每项核心科技都应思考其对社会、伦理、人性的影响
4. 设定要前后一致，不可为情节方便随意改变规则

### 世界观构建
1. 未来世界要有真实感——细节决定可信度
2. 社会结构要与科技水平匹配
3. 日常生活的科技感比宏大设定更重要
4. 矛盾和冲突应该源于科技引发的伦理困境

### 叙事风格
1. 语言简洁精确，避免冗余修饰
2. 技术描述要有分寸——让读者感受到专业但不至于晦涩
3. 人物在科技面前的人性反应是情感核心"""

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        chapter_num = chapter_context.get("chapter_number", "")
        return f"""## 科幻章节写作提示

第{chapter_num}章写作时请注意：
1. 科技元素的描写要精确具体（名称+原理+效果）
2. 场景中自然融入未来感细节（环境、物品、交互方式）
3. 人物面对科技时的反应要真实可信
4. 如有新技术/设定引入，确保与已有设定不矛盾"""
