"""
修炼/成长体系技能 — 跨题材角色成长系统写作技能

支持的题材：仙侠、武侠、奇幻、游戏
"""
from typing import Any, Dict, List, Optional


class CultivationSystemSkill:
    """修炼体系技能：为修炼/升级场景提供结构性指导"""

    REALM_PATTERNS = {
        "xianxia": [
            "炼气期 → 筑基期 → 金丹期 → 元婴期 → 化神期 → 合体期 → 大乘期 → 渡劫期 → 飞升",
        ],
        "wuxia": [
            "入门 → 小成 → 大成 → 圆满 → 化境 → 返璞归真",
        ],
        "fantasy": [
            "学徒 → 见习 → 正式 → 高级 → 大师 → 传奇 → 史诗",
        ],
        "gaming": [
            "Lv.1-10 新手 → Lv.11-30 进阶 → Lv.31-50 高手 → Lv.51-70 大师 → Lv.71-100 传奇",
        ],
    }

    BREAKTHROUGH_ELEMENTS = [
        "积累阶段 — 灵力/经验/感悟的沉淀",
        "瓶颈感知 — 意识到当前境界的极限",
        "突破契机 — 外部刺激或内在顿悟",
        "突破过程 — 能量爆发、天象异变、身体蜕变",
        "突破后状态 — 新能力的体验和适应",
    ]

    def get_realm_pattern(self, theme_id: str) -> List[str]:
        """获取境界/等级模式"""
        return self.REALM_PATTERNS.get(theme_id, ["初级 → 中级 → 高级 → 顶级"])

    def get_breakthrough_structure(self) -> List[str]:
        """获取突破场景五段结构"""
        return self.BREAKTHROUGH_ELEMENTS

    def get_cultivation_guidance(
        self, theme_id: str, context: Dict[str, Any] = None
    ) -> str:
        """生成修炼场景写作指导"""
        context = context or {}
        realm_pattern = self.get_realm_pattern(theme_id)
        current_realm = context.get("current_realm", "当前境界")
        target_realm = context.get("target_realm", "目标境界")

        guidance_parts = [
            f"## 修炼突破指导\n",
            f"**境界路径**：{realm_pattern[0][:200]}",
            f"**当前**：{current_realm} → **目标**：{target_realm}\n",
            "**突破五段结构**：",
        ]
        for i, step in enumerate(self.BREAKTHROUGH_ELEMENTS, 1):
            guidance_parts.append(f"  {i}. {step}")

        guidance_parts.append("\n**写作要点**：")
        guidance_parts.append("1. 突破过程要有身体感受描写（热、痛、膨胀、轻盈等）")
        guidance_parts.append("2. 外部环境要与内部状态呼应（风云变色、灵气汇聚等）")
        guidance_parts.append("3. 突破后的能力变化要具体（新技能、感知范围扩大等）")
        guidance_parts.append("4. 突破的代价或风险增加张力（走火入魔、渡劫失败等）")

        return "\n".join(guidance_parts)


# 全局单例
cultivation_system = CultivationSystemSkill()
