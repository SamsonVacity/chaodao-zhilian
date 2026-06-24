"""
战斗编排技能 — 跨题材战斗/动作场景写作技能

支持的题材：武侠、仙侠、军事、奇幻、游戏
"""
from typing import Any, Dict, List


class CombatChoreographySkill:
    """战斗编排技能：为不同题材提供战斗描写的结构性指导"""

    STYLE_PROFILES = {
        "wuxia": {
            "name": "武侠打斗",
            "tempo": "快慢交替，关键招式特写",
            "focus": ["招式拆解", "内力流转", "意境渲染"],
            "scale": "个人/小团体",
            "typical_length": "500-1500字",
        },
        "xianxia": {
            "name": "仙侠斗法",
            "tempo": "华丽爆发，天地异象",
            "focus": ["法术对轰", "法宝比拼", "天地异象"],
            "scale": "个人/毁天灭地",
            "typical_length": "800-2000字",
        },
        "military": {
            "name": "军事战斗",
            "tempo": "紧凑激烈，战术驱动",
            "focus": ["战术部署", "火力交锋", "战场态势"],
            "scale": "小队/大规模",
            "typical_length": "1000-3000字",
        },
        "fantasy": {
            "name": "奇幻战斗",
            "tempo": "史诗感，多阶段",
            "focus": ["魔法交锋", "种族特性", "史诗场面"],
            "scale": "小队/军团",
            "typical_length": "800-2000字",
        },
        "gaming": {
            "name": "游戏战斗",
            "tempo": "技能连招，数值反馈",
            "focus": ["技能组合", "伤害数字", "BOSS机制"],
            "scale": "个人/团队副本",
            "typical_length": "600-1500字",
        },
    }

    UNIVERSAL_COMBAT_STRUCTURE = [
        "对峙/准备阶段 — 双方定位和状态",
        "开局交锋 — 第一次碰撞，建立实力对比",
        "中盘博弈 — 战术变化，局势起伏",
        "关键时刻 — 决定性的招式或决策",
        "结局/收尾 — 胜负分晓，余波处理",
    ]

    def get_style_profile(self, theme_id: str) -> Dict[str, Any]:
        """获取指定题材的战斗风格配置"""
        return self.STYLE_PROFILES.get(
            theme_id,
            {
                "name": "通用战斗",
                "tempo": "标准节奏",
                "focus": ["动作描写", "节奏控制", "结果呈现"],
                "scale": "个人",
                "typical_length": "500-1000字",
            },
        )

    def get_combat_structure(self) -> List[str]:
        """获取通用战斗五段结构"""
        return self.UNIVERSAL_COMBAT_STRUCTURE

    def get_combat_guidance(self, theme_id: str, context: Dict[str, Any] = None) -> str:
        """生成战斗描写指导"""
        profile = self.get_style_profile(theme_id)
        context = context or {}

        guidance_parts = [
            f"## 战斗描写指导（{profile['name']}）\n",
            f"**节奏**：{profile['tempo']}",
            f"**重点**：{' / '.join(profile['focus'])}",
            f"**规模**：{profile['scale']}",
            f"**建议篇幅**：{profile['typical_length']}\n",
            "**五段结构**：",
        ]
        for i, step in enumerate(self.UNIVERSAL_COMBAT_STRUCTURE, 1):
            guidance_parts.append(f"  {i}. {step}")

        if context.get("participants"):
            guidance_parts.append(f"\n**参战方**：{context['participants']}")
        if context.get("stakes"):
            guidance_parts.append(f"**胜负影响**：{context['stakes']}")

        return "\n".join(guidance_parts)


# 全局单例
combat_choreography = CombatChoreographySkill()
