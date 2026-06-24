"""
Bible Extract Service — 圣经提取服务

Extracts story bible data from chapter content using LLM analysis.
Parses chapter text for character changes, new locations, events, etc.
"""
from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class BibleExtractService:
    """Extracts bible data from chapter content"""

    def __init__(self):
        self._character_pattern = re.compile(
            r"([\u4e00-\u9fff]{2,4})[（(].*?[)）]"
        )
        self._location_patterns = [
            re.compile(r"(?:来到|抵达|到达|前往|进入)([\u4e00-\u9fff]{2,10})"),
            re.compile(r"在([\u4e00-\u9fff]{2,10})(?:内|里|中|外)"),
        ]
        self._event_triggers = [
            "开始", "结束", "完成", "击败", "发现",
            "得到", "失去", "突破", "领悟", "死亡",
        ]

    def extract_from_chapter(
        self,
        chapter_content: str,
        chapter_number: int,
        existing_bible: Dict[str, Any] = None,
    ) -> Dict[str, Any]:
        """
        Extract bible updates from a chapter

        Args:
            chapter_content: Chapter text
            chapter_number: Chapter number
            existing_bible: Current bible for comparison

        Returns:
            Dictionary of extracted updates
        """
        existing_bible = existing_bible or {}
        updates: Dict[str, Any] = {
            "new_characters": [],
            "character_changes": [],
            "new_locations": [],
            "location_changes": [],
            "new_events": [],
            "new_items": [],
            "new_rules": [],
            "_chapter_number": chapter_number,
        }

        # Extract characters mentioned
        mentioned = self._extract_characters(chapter_content)
        existing_chars = existing_bible.get("characters", {}).keys()
        for char_name in mentioned:
            if char_name not in existing_chars:
                updates["new_characters"].append({
                    "name": char_name,
                    "first_seen_chapter": chapter_number,
                })

        # Extract locations
        locations = self._extract_locations(chapter_content)
        existing_locs = existing_bible.get("locations", {}).keys()
        for loc in locations:
            if loc not in existing_locs:
                updates["new_locations"].append({
                    "name": loc,
                    "first_seen_chapter": chapter_number,
                })

        # Extract events
        events = self._extract_events(chapter_content, chapter_number)
        updates["new_events"].extend(events)

        return updates

    def _extract_characters(self, text: str) -> List[str]:
        """Extract character names from text"""
        names = set()
        # Find 2-4 character Chinese names that are not common words
        for match in re.finditer(r"([\u4e00-\u9fff]{2,4})", text):
            name = match.group(1)
            # Skip common words
            if name in _COMMON_WORDS:
                continue
            names.add(name)
        return list(names)

    def _extract_locations(self, text: str) -> List[str]:
        """Extract location names from text"""
        locations = set()
        for pattern in self._location_patterns:
            for match in pattern.finditer(text):
                locations.add(match.group(1))
        return list(locations)

    def _extract_events(
        self, text: str, chapter_number: int
    ) -> List[Dict[str, Any]]:
        """Extract events from text"""
        events = []
        for trigger in self._event_triggers:
            idx = 0
            while True:
                idx = text.find(trigger, idx)
                if idx == -1:
                    break
                # Get surrounding context
                start = max(0, idx - 20)
                end = min(len(text), idx + 30)
                context = text[start:end]
                events.append({
                    "chapter_number": chapter_number,
                    "trigger": trigger,
                    "context": context.strip(),
                    "position": idx,
                })
                idx += len(trigger)
        return events


# Common Chinese words to exclude from character name detection
_COMMON_WORDS = {
    "我们", "他们", "你们", "她们", "这个", "那个", "可以", "没有",
    "什么", "怎么", "知道", "因为", "所以", "但是", "如果", "虽然",
    "已经", "开始", "还是", "只是", "不要", "一下", "一个", "起来",
    "不过", "然后", "时候", "看到", "过来", "这些", "那些", "自己",
}
