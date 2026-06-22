"""
ContextBuilder — four-layer context assembly for LLM prompt construction.

Layers (from most critical to most expendable):
  T0 (强制层) — governance budget, foreshadow injections, character t0 locks
                 CANNOT be compressed or dropped.
  T1 (可压缩层) — recent chapter summaries, active storylines
                  Can be truncated under token pressure.
  T2 (动态层) — character projections, knowledge triples
                Loaded on demand; can be compressed.
  T3 (可牺牲层) — vector search results, similar passages
                  Can be dropped entirely under pressure.

The builder applies a squeezing strategy: T3 drops first, then T2 compresses,
then T1 truncates. T0 is sacred.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from .character import Character
from .character_mask import CharacterMask
from .emotion_ledger import EmotionLedger
from .story_phase import StoryPhase, phase_budget, phase_description


# ---------------------------------------------------------------------------
# Data containers for each layer
# ---------------------------------------------------------------------------

@dataclass
class T0Layer:
    """Mandatory layer — never compressed or dropped."""

    governance_budget: Dict[str, int] = field(default_factory=dict)
    foreshadow_injections: List[str] = field(default_factory=list)
    character_t0_locks: List[str] = field(default_factory=list)
    phase_constraint: str = ""

    def to_text(self) -> str:
        parts = []
        if self.phase_constraint:
            parts.append(f"【阶段约束】\n{self.phase_constraint}")
        if self.governance_budget:
            budget_str = ", ".join(f"{k}: {v}" for k, v in self.governance_budget.items())
            parts.append(f"【治理预算】{budget_str}")
        if self.foreshadow_injections:
            parts.append(f"【强制伏笔注入】\n" + "\n".join(f"  - {f}" for f in self.foreshadow_injections))
        if self.character_t0_locks:
            parts.append(f"【角色强制锁】\n" + "\n\n".join(self.character_t0_locks))
        return "\n".join(parts)

    def estimated_tokens(self) -> int:
        return len(self.to_text()) // 2  # rough: 2 chars ≈ 1 token for Chinese


@dataclass
class T1Layer:
    """Compressible layer — recent summaries and active storylines."""

    recent_summaries: List[str] = field(default_factory=list)  # last N chapter summaries
    active_storylines: List[Dict[str, Any]] = field(default_factory=list)
    pending_revelations: List[str] = field(default_factory=list)

    def to_text(self) -> str:
        parts = []
        if self.active_storylines:
            parts.append(f"【活跃故事线】({len(self.active_storylines)}条)")
            for sl in self.active_storylines:
                name = sl.get("name", "未命名")
                status = sl.get("status", "进行中")
                parts.append(f"  - [{status}] {name}")
        if self.recent_summaries:
            parts.append(f"【近期章节摘要】")
            for s in self.recent_summaries[-5:]:  # last 5 max
                parts.append(f"  - {s[:200]}")
        if self.pending_revelations:
            parts.append(f"【待揭示】")
            for r in self.pending_revelations:
                parts.append(f"  - {r}")
        return "\n".join(parts)

    def estimated_tokens(self) -> int:
        return len(self.to_text()) // 2

    def truncate(self, max_items: int) -> "T1Layer":
        """Return a truncated copy keeping at most max_items of each list."""
        return T1Layer(
            recent_summaries=self.recent_summaries[-max_items:],
            active_storylines=self.active_storylines[:max_items],
            pending_revelations=self.pending_revelations[:max_items],
        )


@dataclass
class T2Layer:
    """Dynamic layer — loaded on demand, compressible."""

    character_projections: List[str] = field(default_factory=list)  # projected arcs
    knowledge_triples: List[Tuple[str, str, str]] = field(default_factory=list)  # (subject, predicate, object)
    relationship_map: Dict[str, List[str]] = field(default_factory=dict)

    def to_text(self) -> str:
        parts = []
        if self.knowledge_triples:
            parts.append(f"【知识三元组】({len(self.knowledge_triples)}条)")
            for s, p, o in self.knowledge_triples[-20:]:
                parts.append(f"  - {s} {p} {o}")
        if self.character_projections:
            parts.append(f"【角色投影】")
            for proj in self.character_projections[-5:]:
                parts.append(f"  - {proj[:200]}")
        if self.relationship_map:
            parts.append(f"【关系图】")
            for char, relations in list(self.relationship_map.items())[:10]:
                parts.append(f"  - {char}: {', '.join(relations)}")
        return "\n".join(parts)

    def estimated_tokens(self) -> int:
        return len(self.to_text()) // 2

    def compress(self, max_triples: int = 10) -> "T2Layer":
        """Return a compressed copy."""
        return T2Layer(
            character_projections=self.character_projections[-3:],
            knowledge_triples=self.knowledge_triples[-max_triples:],
            relationship_map=dict(list(self.relationship_map.items())[:10]),
        )


@dataclass
class T3Layer:
    """Expendable layer — can be dropped entirely."""

    vector_search_results: List[Dict[str, Any]] = field(default_factory=list)
    similar_passages: List[str] = field(default_factory=list)

    def to_text(self) -> str:
        parts = []
        if self.vector_search_results:
            parts.append(f"【相似段落检索】({len(self.vector_search_results)}条)")
            for r in self.vector_search_results[:5]:
                content = r.get("content", "")[:150]
                score = r.get("score", 0)
                parts.append(f"  - (相似度{score:.2f}) {content}")
        if self.similar_passages:
            parts.append(f"【相似段落】")
            for p in self.similar_passages[:3]:
                parts.append(f"  - {p[:200]}")
        return "\n".join(parts)

    def estimated_tokens(self) -> int:
        return len(self.to_text()) // 2


# ---------------------------------------------------------------------------
# Context Assembly Result
# ---------------------------------------------------------------------------

@dataclass
class AssembledContext:
    """Result of context assembly."""

    t0_text: str = ""
    t1_text: str = ""
    t2_text: str = ""
    t3_text: str = ""
    full_context: str = ""
    total_estimated_tokens: int = 0
    budget_used: int = 0
    budget_total: int = 0
    compression_applied: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "t0_text": self.t0_text,
            "t1_text": self.t1_text,
            "t2_text": self.t2_text,
            "t3_text": self.t3_text,
            "full_context": self.full_context,
            "total_estimated_tokens": self.total_estimated_tokens,
            "budget_used": self.budget_used,
            "budget_total": self.budget_total,
            "compression_applied": self.compression_applied,
        }


# ---------------------------------------------------------------------------
# ContextBuilder
# ---------------------------------------------------------------------------

@dataclass
class ContextBuilder:
    """Assembles four-layer context for LLM prompts with budget pressure."""

    t0: T0Layer = field(default_factory=T0Layer)
    t1: T1Layer = field(default_factory=T1Layer)
    t2: T2Layer = field(default_factory=T2Layer)
    t3: T3Layer = field(default_factory=T3Layer)

    def assemble_context(
        self,
        novel_id: str,
        chapter_number: int,
        token_budget: int = 6000,
        phase: Optional[StoryPhase] = None,
        characters: Optional[List[Character]] = None,
        ledger: Optional[EmotionLedger] = None,
    ) -> AssembledContext:
        """Assemble four-layer context under a token budget.

        Squeezing strategy:
          1. Full context
          2. If over budget → drop T3
          3. If still over → compress T2
          4. If still over → truncate T1
          5. T0 is NEVER touched.
        """
        compression_log: List[str] = []

        # Build T0 (sacred)
        if phase:
            self.t0.phase_constraint = phase_description(phase)
            self.t0.governance_budget = phase_budget(phase)

        if characters:
            self.t0.character_t0_locks = [
                c.to_t0_fact_lock() for c in characters
            ]

        if ledger:
            # Add ledger summary to T1
            if ledger.open_loop_count > 0:
                self.t1.pending_revelations.append(
                    f"当前有 {ledger.open_loop_count} 个未闭合循环待解决"
                )

        t0_text = self.t0.to_text()
        t1_text = self.t1.to_text()
        t2_text = self.t2.to_text()
        t3_text = self.t3.to_text()

        # Assemble full context
        full_parts = []
        if t0_text:
            full_parts.append(f"===== T0 强制层 =====\n{t0_text}")
        if t1_text:
            full_parts.append(f"===== T1 可压缩层 =====\n{t1_text}")
        if t2_text:
            full_parts.append(f"===== T2 动态层 =====\n{t2_text}")
        if t3_text:
            full_parts.append(f"===== T3 可牺牲层 =====\n{t3_text}")

        full_context = "\n\n".join(full_parts)
        total_tokens = len(full_context) // 2

        # Apply budget pressure
        result_t0, result_t1, result_t2, result_t3 = t0_text, t1_text, t2_text, t3_text

        if total_tokens > token_budget:
            # Step 1: Drop T3
            compression_log.append(f"超预算({total_tokens}/{token_budget}令牌), 丢弃T3层")
            result_t3 = "[T3层已丢弃以节省令牌]"
            total_tokens = (len(result_t0) + len(result_t1) + len(result_t2) + len(result_t3)) // 2

        if total_tokens > token_budget:
            # Step 2: Compress T2
            compression_log.append(f"仍超预算({total_tokens}/{token_budget}令牌), 压缩T2层")
            compressed_t2 = self.t2.compress(max_triples=5)
            result_t2 = compressed_t2.to_text()
            total_tokens = (len(result_t0) + len(result_t1) + len(result_t2) + len(result_t3)) // 2

        if total_tokens > token_budget:
            # Step 3: Truncate T1
            compression_log.append(f"仍超预算({total_tokens}/{token_budget}令牌), 截断T1层")
            truncated_t1 = self.t1.truncate(max_items=3)
            result_t1 = truncated_t1.to_text()
            total_tokens = (len(result_t0) + len(result_t1) + len(result_t2) + len(result_t3)) // 2

        # Rebuild final context
        final_parts = []
        if result_t0:
            final_parts.append(f"===== T0 强制层 =====\n{result_t0}")
        if result_t1:
            final_parts.append(f"===== T1 可压缩层 =====\n{result_t1}")
        if result_t2:
            final_parts.append(f"===== T2 动态层 =====\n{result_t2}")
        if result_t3:
            final_parts.append(f"===== T3 可牺牲层 =====\n{result_t3}")

        final_full = "\n\n".join(final_parts)

        return AssembledContext(
            t0_text=result_t0,
            t1_text=result_t1,
            t2_text=result_t2,
            t3_text=result_t3,
            full_context=final_full,
            total_estimated_tokens=len(final_full) // 2,
            budget_used=len(final_full) // 2,
            budget_total=token_budget,
            compression_applied=compression_log,
        )

    @staticmethod
    def _apply_budget_pressure(
        t0: str, t1: str, t2: str, t3: str, budget: int
    ) -> Tuple[str, str, str, str, List[str]]:
        """Standalone budget pressure function (used internally)."""
        log: List[str] = []
        total = (len(t0) + len(t1) + len(t2) + len(t3)) // 2

        if total > budget:
            log.append(f"超预算({total}/{budget}), 丢弃T3")
            t3 = "[T3已丢弃]"
            total = (len(t0) + len(t1) + len(t2) + len(t3)) // 2

        if total > budget:
            log.append(f"超预算({total}/{budget}), 压缩T2")
            # Truncate T2 to first 500 chars
            t2 = t2[:500] + "\n[T2已压缩]"
            total = (len(t0) + len(t1) + len(t2) + len(t3)) // 2

        if total > budget:
            log.append(f"超预算({total}/{budget}), 截断T1")
            t1 = t1[:800] + "\n[T1已截断]"
            total = (len(t0) + len(t1) + len(t2) + len(t3)) // 2

        return t0, t1, t2, t3, log
