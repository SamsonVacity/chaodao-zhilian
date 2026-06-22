"""EchoRecall — 情感回声召回

在角色遇到类似情境时，从记忆中召回过去的类似情感时刻，
以保持角色反应的一致性。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List


@dataclass
class EmotionalEcho:
    """一次情感回声"""
    source_chapter: int
    emotion: str
    intensity: float  # 0-10
    trigger: str
    response: str
    relevance: float = 1.0  # 0-1，与当前情境的相关度


class EchoRecall:
    """情感回声召回器"""

    def __init__(self):
        self._echoes: dict = {}  # character_id → List[EmotionalEcho]

    def record(self, character_id: str, chapter: int, emotion: str,
               intensity: float, trigger: str, response: str):
        """记录一次情感时刻"""
        echo = EmotionalEcho(
            source_chapter=chapter,
            emotion=emotion,
            intensity=intensity,
            trigger=trigger,
            response=response,
        )
        self._echoes.setdefault(character_id, []).append(echo)

    def recall(self, character_id: str, current_trigger: str,
               top_k: int = 3) -> List[EmotionalEcho]:
        """召回相似的情感回声"""
        echoes = self._echoes.get(character_id, [])
        if not echoes:
            return []

        # 计算相关度（简单关键词匹配）
        trigger_words = set(current_trigger.lower().split())
        for echo in echoes:
            echo_words = set(echo.trigger.lower().split())
            overlap = len(trigger_words & echo_words)
            if trigger_words:
                echo.relevance = overlap / len(trigger_words)

        # 按相关度排序，返回 top_k
        sorted_echoes = sorted(echoes, key=lambda e: (e.relevance, e.intensity), reverse=True)
        return sorted_echoes[:top_k]

    def get_character_history(self, character_id: str) -> List[EmotionalEcho]:
        """获取角色的全部情感历史"""
        return self._echoes.get(character_id, [])
