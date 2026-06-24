"""
Knowledge Service — 知识库管理

对标 PlotPilot KnowledgeModule：
- Triple（三元组）CRUD：subject-predicate-object 知识表示
- ChapterSummary CRUD：章节摘要
- KnowledgeNote CRUD：知识笔记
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
class TripleRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    subject: str = ""
    predicate: str = ""
    object: str = ""
    confidence: float = 1.0
    source_chapter_id: Optional[str] = None
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class ChapterSummaryRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    chapter_number: int = 0
    chapter_id: Optional[str] = None
    summary: str = ""
    key_events: str = ""  # JSON array string
    characters_appeared: str = ""  # JSON array string
    word_count: int = 0
    tension_score: int = 0
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class KnowledgeNoteRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    title: str = ""
    content: str = ""
    tags: str = ""  # JSON array string
    category: str = "general"  # general / character / plot / world / style
    pinned: bool = False
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


# ============================================================================
# Knowledge Service
# ============================================================================

class KnowledgeService:
    """知识库管理服务"""

    def __init__(self):
        self._triples: Dict[str, TripleRecord] = {}
        self._chapter_summaries: Dict[str, ChapterSummaryRecord] = {}
        self._notes: Dict[str, KnowledgeNoteRecord] = {}

    # ========================================================================
    # Triples CRUD
    # ========================================================================
    def list_triples(self, novel_id: str, user_id: str) -> List[TripleRecord]:
        return sorted(
            [t for t in self._triples.values() if t.novel_id == novel_id and t.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_triple(self, tid: str, user_id: str) -> TripleRecord:
        t = self._triples.get(tid)
        if not t or t.user_id != user_id:
            raise ValueError("Triple not found")
        return t

    def create_triple(self, user_id: str, novel_id: str, subject: str, predicate: str, object: str, **kwargs) -> TripleRecord:
        record = TripleRecord(novel_id=novel_id, user_id=user_id, subject=subject, predicate=predicate, object=object, **kwargs)
        self._triples[record.id] = record
        return record

    def update_triple(self, tid: str, user_id: str, **kwargs) -> TripleRecord:
        t = self.get_triple(tid, user_id)
        for k, v in kwargs.items():
            if hasattr(t, k):
                setattr(t, k, v)
        t.updated_at = datetime.utcnow().isoformat()
        return t

    def delete_triple(self, tid: str, user_id: str) -> bool:
        t = self.get_triple(tid, user_id)
        del self._triples[tid]
        return True

    # ========================================================================
    # Chapter Summaries CRUD
    # ========================================================================
    def list_chapter_summaries(self, novel_id: str) -> List[ChapterSummaryRecord]:
        return sorted(
            [s for s in self._chapter_summaries.values() if s.novel_id == novel_id],
            key=lambda x: x.chapter_number,
        )

    def get_chapter_summary(self, sid: str) -> ChapterSummaryRecord:
        s = self._chapter_summaries.get(sid)
        if not s:
            raise ValueError("ChapterSummary not found")
        return s

    def create_chapter_summary(self, novel_id: str, chapter_number: int, summary: str, **kwargs) -> ChapterSummaryRecord:
        record = ChapterSummaryRecord(novel_id=novel_id, chapter_number=chapter_number, summary=summary, **kwargs)
        self._chapter_summaries[record.id] = record
        return record

    def update_chapter_summary(self, sid: str, **kwargs) -> ChapterSummaryRecord:
        s = self.get_chapter_summary(sid)
        for k, v in kwargs.items():
            if hasattr(s, k):
                setattr(s, k, v)
        s.updated_at = datetime.utcnow().isoformat()
        return s

    def delete_chapter_summary(self, sid: str) -> bool:
        s = self.get_chapter_summary(sid)
        del self._chapter_summaries[sid]
        return True

    # ========================================================================
    # Knowledge Notes CRUD
    # ========================================================================
    def list_notes(self, novel_id: str, user_id: str) -> List[KnowledgeNoteRecord]:
        return sorted(
            [n for n in self._notes.values() if n.novel_id == novel_id and n.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_note(self, nid: str, user_id: str) -> KnowledgeNoteRecord:
        n = self._notes.get(nid)
        if not n or n.user_id != user_id:
            raise ValueError("KnowledgeNote not found")
        return n

    def create_note(self, user_id: str, novel_id: str, title: str, content: str = "", **kwargs) -> KnowledgeNoteRecord:
        record = KnowledgeNoteRecord(novel_id=novel_id, user_id=user_id, title=title, content=content, **kwargs)
        self._notes[record.id] = record
        return record

    def update_note(self, nid: str, user_id: str, **kwargs) -> KnowledgeNoteRecord:
        n = self.get_note(nid, user_id)
        for k, v in kwargs.items():
            if hasattr(n, k):
                setattr(n, k, v)
        n.updated_at = datetime.utcnow().isoformat()
        return n

    def delete_note(self, nid: str, user_id: str) -> bool:
        n = self.get_note(nid, user_id)
        del self._notes[nid]
        return True

    # ========================================================================
    # 查询工具
    # ========================================================================

    def search_knowledge(self, novel_id: str, query: str) -> Dict[str, List]:
        """在知识库中搜索相关内容"""
        query_lower = query.lower()
        matching_triples = [
            self._triple_to_dict(t) for t in self._triples.values()
            if t.novel_id == novel_id and (
                query_lower in t.subject.lower()
                or query_lower in t.predicate.lower()
                or query_lower in t.object.lower()
            )
        ]
        matching_summaries = [
            self._summary_to_dict(s) for s in self._chapter_summaries.values()
            if s.novel_id == novel_id and query_lower in s.summary.lower()
        ]
        matching_notes = [
            self._note_to_dict(n) for n in self._notes.values()
            if n.novel_id == novel_id and (
                query_lower in n.title.lower() or query_lower in n.content.lower()
            )
        ]
        return {
            "triples": matching_triples,
            "summaries": matching_summaries,
            "notes": matching_notes,
        }

    @staticmethod
    def _triple_to_dict(obj) -> Dict:
        return {k: v for k, v in obj.__dict__.items() if not k.startswith("_")}

    @staticmethod
    def _summary_to_dict(obj) -> Dict:
        return {k: v for k, v in obj.__dict__.items() if not k.startswith("_")}

    @staticmethod
    def _note_to_dict(obj) -> Dict:
        return {k: v for k, v in obj.__dict__.items() if not k.startswith("_")}
