"""
情感节奏技能 — 跨题材情感/节奏控制写作技能

支持的题材：全题材通用
"""
from typing import Any, Dict, List


class EmotionRhythmSkill:
    """情感节奏技能：控制章节内和章节间的情感起伏"""

    EMOTION_SPECTRUM = [
        "平静 — 中性状态，日常描写",
        "期待 — 目标出现，希望燃起",
        "紧张 — 冲突逼近，不安感",
        "愤怒 — 冲突爆发，情绪宣泄",
        "悲伤 — 失去/挫折，情感低谷",
        "温暖 — 人际连接，情感支撑",
        "兴奋 — 突破/成功，情绪高涨",
        "恐惧 — 危险/未知，战栗感",
        "释然 — 问题解决，情绪回归",
    ]

    CHAPTER_RHYTHM_PATTERNS = {
        "action": {
            "name": "动作节奏",
            "pattern": ["紧张", "愤怒", "紧张", "兴奋", "释然"],
            "description": "适合战斗/冲突密集章节",
            "themes": ["wuxia", "military", "gaming", "xianxia"],
        },
        "revelation": {
            "name": "揭示节奏",
            "pattern": ["平静", "期待", "紧张", "兴奋", "紧张"],
            "description": "适合悬疑揭示/真相浮现章节",
            "themes": ["suspense", "supernatural", "scifi"],
        },
        "character": {
            "name": "角色节奏",
            "pattern": ["平静", "悲伤", "温暖", "期待", "平静"],
            "description": "适合角色内心成长章节",
            "themes": ["urban", "historical", "lightnovel"],
        },
        "epic": {
            "name": "史诗节奏",
            "pattern": ["平静", "期待", "紧张", "愤怒", "兴奋", "悲伤", "释然"],
            "description": "适合宏大场面/关键转折章节",
            "themes": ["fantasy", "xianxia", "scifi"],
        },
    }

    TENSION_CURVE_PRESETS = {
        "rising": "持续上升 — 紧张感从头到尾递增",
        "peak_valley": "峰谷交替 — 紧张→放松→更紧张→放松",
        "slow_burn": "缓慢燃烧 — 长铺垫后集中爆发",
        "roller_coaster": "过山车 — 多次大幅起伏",
    }

    def get_emotion_spectrum(self) -> List[str]:
        return [e.split("—")[0].strip() for e in self.EMOTION_SPECTRUM]

    def get_chapter_rhythm(self, pattern_type: str = "action") -> Dict[str, Any]:
        """获取章节情感节奏模式"""
        return self.CHAPTER_RHYTHM_PATTERNS.get(
            pattern_type, self.CHAPTER_RHYTHM_PATTERNS["action"]
        )

    def get_tension_preset(self, preset_name: str = "rising") -> str:
        return self.TENSION_CURVE_PRESETS.get(
            preset_name, list(self.TENSION_CURVE_PRESETS.values())[0]
        )

    def recommend_pattern_for_theme(self, theme_id: str) -> str:
        """根据题材推荐节奏模式"""
        for pattern_type, pattern in self.CHAPTER_RHYTHM_PATTERNS.items():
            if theme_id in pattern["themes"]:
                return pattern_type
        return "character"  # 默认

    def get_emotion_guidance(
        self, theme_id: str, chapter_context: Dict[str, Any] = None
    ) -> str:
        """生成情感节奏写作指导"""
        context = chapter_context or {}
        pattern_type = self.recommend_pattern_for_theme(theme_id)
        pattern = self.get_chapter_rhythm(pattern_type)

        guidance_parts = [
            f"## 情感节奏指导（{pattern['name']}）\n",
            f"**推荐节奏模式**：{pattern['description']}",
            f"**情感序列**：{' → '.join(pattern['pattern'])}\n",
            "**写作要点**：",
            "1. 情感转换要有过渡，不可突兀跳变",
            "2. 高强度情感后需要喘息空间（即使是短暂的）",
            "3. 环境描写是情感的镜子——用场景烘托情绪",
            "4. 每个情感节拍要有对应的情节支撑",
        ]

        return "\n".join(guidance_parts)


# 全局单例
emotion_rhythm = EmotionRhythmSkill()
