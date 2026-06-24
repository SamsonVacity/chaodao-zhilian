"""
推理逻辑技能 — 跨题材推理/悬疑场景写作技能

支持的题材：悬疑、侦探、都市
"""
from typing import Any, Dict, List


class DeductionLogicSkill:
    """推理逻辑技能：为推理/揭示场景提供结构性指导"""

    CLUE_TYPES = {
        "physical": "物证 — 物品、痕迹、DNA等物理证据",
        "testimony": "证词 — 目击者或相关人员的陈述",
        "circumstantial": "环境证据 — 时间、地点、条件等间接证据",
        "behavioral": "行为证据 — 人物的行为模式和异常举动",
        "digital": "数字证据 — 通话记录、监控、网络痕迹等",
    }

    DEDUCTION_STRUCTURE = [
        "线索收集 — 发现并记录所有相关线索",
        "线索分析 — 逐一分析每条线索的含义和关联",
        "假设构建 — 基于线索提出可能的解释",
        "假设验证 — 通过新证据或推理排除不可能项",
        "真相揭示 — 唯一合理的解释浮现",
    ]

    RED_HERRING_PATTERNS = [
        "表面嫌疑 — 最有动机的人反而不是凶手",
        "时间误导 — 精心设计的时间错位",
        "证据伪造 — 故意留下的误导性证据",
        "证人谎言 — 出于各种原因做伪证",
        "双重身份 — 一个人扮演两个角色",
    ]

    def get_clue_types(self) -> Dict[str, str]:
        return self.CLUE_TYPES

    def get_deduction_structure(self) -> List[str]:
        return self.DEDUCTION_STRUCTURE

    def get_red_herring_patterns(self) -> List[str]:
        return self.RED_HERRING_PATTERNS

    def get_clue_placement_guidance(self, chapter_number: int, total_chapters: int) -> str:
        """根据章节位置生成线索铺设指导"""
        ratio = chapter_number / max(total_chapters, 1)

        if ratio < 0.3:
            phase = "铺设阶段"
            guidance = [
                "1. 每条线索都要有双重解读——表面含义和隐藏含义",
                "2. 线索密度适中，每章2-3条，不要一次给太多",
                "3. 关键线索混在普通信息中，不显山露水",
                "4. 误导线索和真线索的比例约 4:6",
            ]
        elif ratio < 0.7:
            phase = "推进阶段"
            guidance = [
                "1. 开始让线索之间产生关联",
                "2. 误导线索逐一被排除",
                "3. 真线索开始形成链条",
                "4. 每排除一个可能性，都要带来新的疑问",
            ]
        else:
            phase = "揭示阶段"
            guidance = [
                "1. 所有线索汇聚，逻辑链条完成",
                "2. 真相揭示要有冲击力",
                "3. 最后的反转要合理（回顾前文能找到伏笔）",
                "4. 收尾留一点余韵——未完全解开的谜更有回味",
            ]

        return f"## 线索铺设指导（{phase}）\n\n" + "\n".join(guidance)

    def validate_clue_chain(self, clues: List[Dict[str, Any]]) -> Dict[str, Any]:
        """验证线索链的逻辑完整性"""
        issues = []

        if len(clues) < 3:
            issues.append("线索数量不足（建议至少3条）")

        has_red_herring = any(c.get("is_red_herring", False) for c in clues)
        if not has_red_herring and len(clues) >= 3:
            issues.append("缺少误导线索（建议加入红鲱鱼）")

        has_resolution = any(c.get("leads_to_truth", False) for c in clues)
        if not has_resolution:
            issues.append("没有直接指向真相的线索")

        return {
            "valid": len(issues) == 0,
            "issues": issues,
            "clue_count": len(clues),
        }


# 全局单例
deduction_logic = DeductionLogicSkill()
