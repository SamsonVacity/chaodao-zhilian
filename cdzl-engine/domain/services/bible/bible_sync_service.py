"""
Bible Sync Service — 圣经同步服务

Syncs story bible data between chapters: updates character states,
location changes, new events after each chapter is written.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class BibleSyncService:
    """Synchronizes story bible after new chapters"""

    def __init__(self):
        self._bible: Dict[str, Any] = {
            "characters": {},
            "locations": {},
            "timeline": [],
            "rules": {},
            "relationships": {},
            "items": {},
        }

    def sync_character(
        self,
        character_id: str,
        updates: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Update a character's bible entry

        Args:
            character_id: Character identifier
            updates: Field updates

        Returns:
            Updated character bible entry
        """
        entry = self._bible["characters"].setdefault(character_id, {})
        entry.update(updates)
        entry.setdefault("updated_chapters", []).append(
            updates.get("_chapter_number", 0)
        )
        logger.debug(f"Bible sync: character '{character_id}' updated")
        return entry

    def sync_location(
        self,
        location_id: str,
        updates: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Update a location's bible entry"""
        entry = self._bible["locations"].setdefault(location_id, {})
        entry.update(updates)
        return entry

    def add_timeline_event(
        self,
        event: Dict[str, Any],
    ) -> None:
        """Add an event to the timeline"""
        self._bible["timeline"].append(event)
        # Keep timeline sorted by chapter
        self._bible["timeline"].sort(
            key=lambda e: e.get("chapter_number", 0)
        )

    def add_rule(self, rule_id: str, rule: Dict[str, Any]) -> None:
        """Add a world-building rule"""
        self._bible["rules"][rule_id] = rule

    def sync_relationship(
        self,
        character_a: str,
        character_b: str,
        updates: Dict[str, Any],
    ) -> None:
        """Update relationship between two characters"""
        key = f"{min(character_a, character_b)}_{max(character_a, character_b)}"
        entry = self._bible["relationships"].setdefault(key, {})
        entry["character_a"] = character_a
        entry["character_b"] = character_b
        entry.update(updates)

    def get_bible(self) -> Dict[str, Any]:
        """Get the full bible dictionary"""
        return self._bible

    def get_characters(self) -> Dict[str, Any]:
        """Get characters bible"""
        return self._bible["characters"]

    def get_locations(self) -> Dict[str, Any]:
        """Get locations bible"""
        return self._bible["locations"]

    def get_timeline(self) -> List[Dict[str, Any]]:
        """Get timeline events"""
        return self._bible["timeline"]

    def get_character(self, character_id: str) -> Optional[Dict[str, Any]]:
        """Get a single character's bible entry"""
        return self._bible["characters"].get(character_id)

    def get_location(self, location_id: str) -> Optional[Dict[str, Any]]:
        """Get a single location's bible entry"""
        return self._bible["locations"].get(location_id)

    def reset(self) -> None:
        """Clear all bible data"""
        self._bible = {
            "characters": {},
            "locations": {},
            "timeline": [],
            "rules": {},
            "relationships": {},
            "items": {},
        }
