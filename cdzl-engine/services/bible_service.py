"""
Bible Service — 写作圣经/设定集管理

对标 PlotPilot BibleModule：
- Character / CharacterRelation / WorldSetting / Location / Timeline CRUD
- 写作圣经是小说设定集的中央管理模块
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Dict, List, Optional
from uuid import uuid4

logger = logging.getLogger(__name__)


# ============================================================================
# 数据记录
# ============================================================================

@dataclass
class CharacterRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    role: str = "supporting"  # protagonist / antagonist / supporting / minor
    age: Optional[int] = None
    gender: str = ""
    appearance: str = ""
    personality: str = ""
    background: str = ""
    motivation: str = ""
    arc_summary: str = ""
    notes: str = ""
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class CharacterRelationRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    user_id: str = ""
    novel_id: str = ""
    character_a_id: str = ""
    character_b_id: str = ""
    relation_type: str = "neutral"  # ally / enemy / family / romantic / neutral / mentor / rival
    description: str = ""
    intensity: int = 5  # 1-10
    history: str = ""
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class WorldSettingRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    category: str = "general"  # geography / history / culture / magic / technology / politics / economy / religion / general
    key: str = ""
    value: str = ""
    description: str = ""
    sort_order: int = 0
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class LocationRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    type: str = "general"  # city / building / room / natural / realm / general
    description: str = ""
    significance: str = ""
    parent_location_id: Optional[str] = None
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class TimelineRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    title: str = ""
    description: str = ""
    event_date: str = ""  # in-story date
    sort_order: int = 0
    significance: str = "minor"  # minor / major / critical
    related_character_ids: str = ""  # comma-separated
    related_location_ids: str = ""
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


# ============================================================================
# Bible Service
# ============================================================================

class BibleService:
    """写作圣经/设定集管理服务"""

    def __init__(self):
        self._characters: Dict[str, CharacterRecord] = {}
        self._relations: Dict[str, CharacterRelationRecord] = {}
        self._world_settings: Dict[str, WorldSettingRecord] = {}
        self._locations: Dict[str, LocationRecord] = {}
        self._timelines: Dict[str, TimelineRecord] = {}

    # ========================================================================
    # Characters CRUD
    # ========================================================================
    def list_characters(self, novel_id: str, user_id: str) -> List[CharacterRecord]:
        return sorted(
            [c for c in self._characters.values() if c.novel_id == novel_id and c.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_character(self, cid: str, user_id: str) -> CharacterRecord:
        c = self._characters.get(cid)
        if not c or c.user_id != user_id:
            raise ValueError("Character not found")
        return c

    def create_character(self, user_id: str, novel_id: str, name: str, **kwargs) -> CharacterRecord:
        record = CharacterRecord(novel_id=novel_id, user_id=user_id, name=name, **kwargs)
        self._characters[record.id] = record
        logger.info(f"Character created: {name} ({record.id})")
        return record

    def update_character(self, cid: str, user_id: str, **kwargs) -> CharacterRecord:
        c = self.get_character(cid, user_id)
        for k, v in kwargs.items():
            if hasattr(c, k):
                setattr(c, k, v)
        c.updated_at = datetime.utcnow().isoformat()
        return c

    def delete_character(self, cid: str, user_id: str) -> bool:
        c = self.get_character(cid, user_id)
        del self._characters[cid]
        return True

    # ========================================================================
    # Character Relations CRUD
    # ========================================================================
    def list_relations(self, novel_id: str, user_id: str) -> List[CharacterRelationRecord]:
        return sorted(
            [r for r in self._relations.values() if r.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_relation(self, rid: str, user_id: str) -> CharacterRelationRecord:
        r = self._relations.get(rid)
        if not r or r.user_id != user_id:
            raise ValueError("CharacterRelation not found")
        return r

    def create_relation(self, user_id: str, **kwargs) -> CharacterRelationRecord:
        record = CharacterRelationRecord(user_id=user_id, **kwargs)
        self._relations[record.id] = record
        return record

    def update_relation(self, rid: str, user_id: str, **kwargs) -> CharacterRelationRecord:
        r = self.get_relation(rid, user_id)
        for k, v in kwargs.items():
            if hasattr(r, k):
                setattr(r, k, v)
        r.updated_at = datetime.utcnow().isoformat()
        return r

    def delete_relation(self, rid: str, user_id: str) -> bool:
        r = self.get_relation(rid, user_id)
        del self._relations[rid]
        return True

    # ========================================================================
    # World Settings CRUD
    # ========================================================================
    def list_world_settings(self, novel_id: str, user_id: str) -> List[WorldSettingRecord]:
        return sorted(
            [w for w in self._world_settings.values() if w.novel_id == novel_id and w.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_world_setting(self, wid: str, user_id: str) -> WorldSettingRecord:
        w = self._world_settings.get(wid)
        if not w or w.user_id != user_id:
            raise ValueError("WorldSetting not found")
        return w

    def create_world_setting(self, user_id: str, novel_id: str, category: str, key: str, value: str, **kwargs) -> WorldSettingRecord:
        record = WorldSettingRecord(novel_id=novel_id, user_id=user_id, category=category, key=key, value=value, **kwargs)
        self._world_settings[record.id] = record
        return record

    def update_world_setting(self, wid: str, user_id: str, **kwargs) -> WorldSettingRecord:
        w = self.get_world_setting(wid, user_id)
        for k, v in kwargs.items():
            if hasattr(w, k):
                setattr(w, k, v)
        w.updated_at = datetime.utcnow().isoformat()
        return w

    def delete_world_setting(self, wid: str, user_id: str) -> bool:
        w = self.get_world_setting(wid, user_id)
        del self._world_settings[wid]
        return True

    # ========================================================================
    # Locations CRUD
    # ========================================================================
    def list_locations(self, novel_id: str, user_id: str) -> List[LocationRecord]:
        return sorted(
            [l for l in self._locations.values() if l.novel_id == novel_id and l.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_location(self, lid: str, user_id: str) -> LocationRecord:
        l = self._locations.get(lid)
        if not l or l.user_id != user_id:
            raise ValueError("Location not found")
        return l

    def create_location(self, user_id: str, novel_id: str, name: str, **kwargs) -> LocationRecord:
        record = LocationRecord(novel_id=novel_id, user_id=user_id, name=name, **kwargs)
        self._locations[record.id] = record
        return record

    def update_location(self, lid: str, user_id: str, **kwargs) -> LocationRecord:
        l = self.get_location(lid, user_id)
        for k, v in kwargs.items():
            if hasattr(l, k):
                setattr(l, k, v)
        l.updated_at = datetime.utcnow().isoformat()
        return l

    def delete_location(self, lid: str, user_id: str) -> bool:
        l = self.get_location(lid, user_id)
        del self._locations[lid]
        return True

    # ========================================================================
    # Timelines CRUD
    # ========================================================================
    def list_timelines(self, novel_id: str, user_id: str) -> List[TimelineRecord]:
        return sorted(
            [t for t in self._timelines.values() if t.novel_id == novel_id and t.user_id == user_id],
            key=lambda x: x.sort_order,
        )

    def get_timeline(self, tid: str, user_id: str) -> TimelineRecord:
        t = self._timelines.get(tid)
        if not t or t.user_id != user_id:
            raise ValueError("Timeline not found")
        return t

    def create_timeline(self, user_id: str, novel_id: str, title: str, **kwargs) -> TimelineRecord:
        record = TimelineRecord(novel_id=novel_id, user_id=user_id, title=title, **kwargs)
        self._timelines[record.id] = record
        return record

    def update_timeline(self, tid: str, user_id: str, **kwargs) -> TimelineRecord:
        t = self.get_timeline(tid, user_id)
        for k, v in kwargs.items():
            if hasattr(t, k):
                setattr(t, k, v)
        t.updated_at = datetime.utcnow().isoformat()
        return t

    def delete_timeline(self, tid: str, user_id: str) -> bool:
        t = self.get_timeline(tid, user_id)
        del self._timelines[tid]
        return True

    # ========================================================================
    # 聚合查询
    # ========================================================================

    def get_bible_snapshot(self, novel_id: str, user_id: str) -> Dict:
        """获取小说的完整设定集快照"""
        return {
            "novelId": novel_id,
            "characters": [self._record_to_dict(c) for c in self.list_characters(novel_id, user_id)],
            "relations": [self._record_to_dict(r) for r in self.list_relations(novel_id, user_id)],
            "worldSettings": [self._record_to_dict(w) for w in self.list_world_settings(novel_id, user_id)],
            "locations": [self._record_to_dict(l) for l in self.list_locations(novel_id, user_id)],
            "timelines": [self._record_to_dict(t) for t in self.list_timelines(novel_id, user_id)],
        }

    @staticmethod
    def _record_to_dict(obj) -> Dict:
        """Convert dataclass to dict, excluding internal attrs"""
        result = {}
        for key, value in obj.__dict__.items():
            if not key.startswith("_"):
                result[key] = value
        return result
