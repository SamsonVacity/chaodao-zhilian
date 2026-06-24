"""
节拍合约系统 — 为每章定义写作节拍

Beat types:
  - OPENING_HOOK:     开篇钩子
  - CONFLICT_ESCALATION: 冲突升级
  - REVELATION:       信息揭示
  - CHARACTER_MOMENT: 角色高光时刻
  - CLIFFHANGER:      悬念结尾
  - RESOLUTION:       事件收束
  - TRANSITION:       过渡节拍
  - ATMOSPHERE:       氛围渲染
  - ACTION_SEQUENCE:  动作序列
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional


class BeatType(str, Enum):
    OPENING_HOOK = "opening_hook"
    CONFLICT_ESCALATION = "conflict_escalation"
    REVELATION = "revelation"
    CHARACTER_MOMENT = "character_moment"
    CLIFFHANGER = "cliffhanger"
    RESOLUTION = "resolution"
    TRANSITION = "transition"
    ATMOSPHERE = "atmosphere"
    ACTION_SEQUENCE = "action_sequence"


BEAT_TYPE_CN = {
    BeatType.OPENING_HOOK: "开篇钩子",
    BeatType.CONFLICT_ESCALATION: "冲突升级",
    BeatType.REVELATION: "信息揭示",
    BeatType.CHARACTER_MOMENT: "角色高光",
    BeatType.CLIFFHANGER: "悬念结尾",
    BeatType.RESOLUTION: "事件收束",
    BeatType.TRANSITION: "过渡节拍",
    BeatType.ATMOSPHERE: "氛围渲染",
    BeatType.ACTION_SEQUENCE: "动作序列",
}


@dataclass
class BeatItem:
    """单个节拍"""
    beat_type: BeatType
    description: str
    word_budget: int = 500  # 该节拍的预估字数

    def to_dict(self) -> Dict:
        return {
            "type": self.beat_type.value,
            "type_cn": BEAT_TYPE_CN.get(self.beat_type, self.beat_type.value),
            "description": self.description,
            "word_budget": self.word_budget,
        }


@dataclass
class BeatContract:
    """章节的完整节拍合约"""
    chapter_number: int
    beats: List[BeatItem] = field(default_factory=list)
    total_word_budget: int = 3000
    phase: str = "development"

    def add_beat(self, beat: BeatItem):
        self.beats.append(beat)

    def to_dict(self) -> Dict:
        return {
            "chapter_number": self.chapter_number,
            "phase": self.phase,
            "total_word_budget": self.total_word_budget,
            "beats": [b.to_dict() for b in self.beats],
        }

    @classmethod
    def from_dict(cls, data: Dict) -> "BeatContract":
        contract = cls(
            chapter_number=data.get("chapter_number", 1),
            total_word_budget=data.get("total_word_budget", 3000),
            phase=data.get("phase", "development"),
        )
        for b in data.get("beats", []):
            contract.add_beat(BeatItem(
                beat_type=BeatType(b["type"]),
                description=b.get("description", ""),
                word_budget=b.get("word_budget", 500),
            ))
        return contract


class BeatContractBuilder:
    """节拍合约构建器——根据阶段、预算、伏笔和情感账本自动生成节拍合约"""

    def build(
        self,
        novel_id: str,
        chapter_number: int,
        phase: str,
        budget: Dict[str, Any],
        foreshadows: List[Dict] = None,
        emotion_ledger: Any = None,
        beat_weights: Dict[str, float] = None,
    ) -> BeatContract:
        """构建节拍合约（支持题材权重调整）"""
        word_budget = budget.get("word_budget", 3000)
        contract = BeatContract(
            chapter_number=chapter_number,
            total_word_budget=word_budget,
            phase=phase,
        )

        # 根据阶段选择默认节拍模板（应用题材权重调整）
        beats = self._get_phase_beats(phase, word_budget, beat_weights)

        # 如果有需要注入的伏笔，添加 revelation 节拍
        if foreshadows:
            active_fs = [f for f in foreshadows if f.get("target_chapter", 0) <= chapter_number + 3]
            if active_fs:
                beats.append(BeatItem(
                    beat_type=BeatType.REVELATION,
                    description=f"暗示伏笔：{active_fs[0].get('title', '未命名伏笔')}",
                    word_budget=int(word_budget * 0.1),
                ))

        # 如果有未闭合的情感创伤，添加 character_moment
        if emotion_ledger:
            wounds = getattr(emotion_ledger, "wounds", [])
            if wounds:
                beats.append(BeatItem(
                    beat_type=BeatType.CHARACTER_MOMENT,
                    description=f"展现角色内心创伤：{wounds[0].description if hasattr(wounds[0], 'description') else str(wounds[0])[:50]}",
                    word_budget=int(word_budget * 0.15),
                ))

        contract.beats = beats
        return contract

    def _get_phase_beats(
        self, phase: str, word_budget: int, beat_weights: Dict[str, float] = None
    ) -> List[BeatItem]:
        """根据阶段返回默认节拍列表（应用题材权重调整）"""
        # 基础权重
        weights = {
            "OPENING_HOOK": 1.0,
            "CONFLICT_ESCALATION": 1.0,
            "REVELATION": 1.0,
            "CHARACTER_MOMENT": 1.0,
            "CLIFFHANGER": 1.0,
            "RESOLUTION": 1.0,
            "TRANSITION": 1.0,
            "ATMOSPHERE": 1.0,
            "ACTION_SEQUENCE": 1.0,
        }
        # 应用题材权重覆盖
        if beat_weights:
            for k, v in beat_weights.items():
                if k in weights:
                    weights[k] = v

        def _w(key: str, base_ratio: float) -> int:
            """计算加权后的字数预算"""
            return int(word_budget * base_ratio * weights.get(key, 1.0))

        transitions = _w("TRANSITION", 0.05)
        atmosphere = _w("ATMOSPHERE", 0.1)
        hook = _w("OPENING_HOOK", 0.1)
        escalation = _w("CONFLICT_ESCALATION", 0.2)
        resolution = _w("RESOLUTION", 0.1)
        character = _w("CHARACTER_MOMENT", 0.15)
        cliffhanger = _w("CLIFFHANGER", 0.1)
        action = _w("ACTION_SEQUENCE", 0.2)
        revelation = _w("REVELATION", 0.15)

        phase_lower = phase.lower()

        if "opening" in phase_lower:
            return [
                BeatItem(BeatType.ATMOSPHERE, "建立场景氛围和时代背景", atmosphere),
                BeatItem(BeatType.OPENING_HOOK, "引出核心矛盾或悬念", hook),
                BeatItem(BeatType.CHARACTER_MOMENT, "展示主角性格和动机", character),
                BeatItem(BeatType.CONFLICT_ESCALATION, "推动第一次冲突升级", escalation),
                BeatItem(BeatType.TRANSITION, "为下一章铺设线索", transitions),
            ]
        elif "development" in phase_lower:
            return [
                BeatItem(BeatType.OPENING_HOOK, "承接上章悬念", hook),
                BeatItem(BeatType.CONFLICT_ESCALATION, "深化主要冲突", escalation),
                BeatItem(BeatType.CHARACTER_MOMENT, "角色内心成长或动摇", character),
                BeatItem(BeatType.REVELATION, "揭示部分秘密或世界观", resolution),
                BeatItem(BeatType.TRANSITION, "埋设新伏线", transitions),
            ]
        elif "convergence" in phase_lower:
            return [
                BeatItem(BeatType.CONFLICT_ESCALATION, "多条故事线开始交汇", escalation),
                BeatItem(BeatType.REVELATION, "关键真相浮出水面", resolution),
                BeatItem(BeatType.CHARACTER_MOMENT, "角色做出关键抉择", character),
                BeatItem(BeatType.CLIFFHANGER, "为终局制造悬念", cliffhanger),
            ]
        elif "finale" in phase_lower:
            return [
                BeatItem(BeatType.CONFLICT_ESCALATION, "最终对决到达顶点", escalation),
                BeatItem(BeatType.RESOLUTION, "核心矛盾解决", resolution),
                BeatItem(BeatType.CHARACTER_MOMENT, "角色弧线完成", character),
                BeatItem(BeatType.ATMOSPHERE, "余韵和反思", atmosphere),
            ]
        else:
            # 默认 development 模式
            return [
                BeatItem(BeatType.OPENING_HOOK, "精彩开篇", hook),
                BeatItem(BeatType.CONFLICT_ESCALATION, "情节推进", escalation),
                BeatItem(BeatType.CHARACTER_MOMENT, "角色描写", character),
                BeatItem(BeatType.TRANSITION, "过渡收尾", transitions),
            ]


def beat_to_prompt_fragment(contract: BeatContract) -> str:
    """将节拍合约转换为提示词片段"""
    if not contract or not contract.beats:
        return "自由发挥，保持故事连贯性。"

    lines = [f"本章字数预算：{contract.total_word_budget} 字\n"]
    lines.append("【章节节拍指导】")

    for i, beat in enumerate(contract.beats, 1):
        cn = BEAT_TYPE_CN.get(beat.beat_type, beat.beat_type.value)
        lines.append(f"  {i}. [{cn}] {beat.description}（约{beat.word_budget}字）")

    lines.append(f"\n请按照以上节拍顺序推进情节。")
    return "\n".join(lines)


def build_default_beats(phase: str, chapter_number: int) -> BeatContract:
    """快速构建默认节拍合约（无需依赖）"""
    builder = BeatContractBuilder()
    return builder.build(
        novel_id="",
        chapter_number=chapter_number,
        phase=phase,
        budget={"word_budget": 3000},
    )
