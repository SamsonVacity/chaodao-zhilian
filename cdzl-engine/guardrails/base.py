"""
Base guardrail classes and the QualityGuardrail orchestrator.

Each guardrail returns a GuardrailResult with:
- score: 0–100
- issues: list of problem descriptions
- suggestions: list of fix suggestions

QualityGuardrail runs all guardrails and computes a weighted composite score.
"""

from __future__ import annotations

import abc
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Type


# ---------------------------------------------------------------------------
# GuardrailResult
# ---------------------------------------------------------------------------

@dataclass
class GuardrailResult:
    """Result from a single guardrail check."""

    name: str = ""
    score: float = 100.0  # 0-100
    issues: List[str] = field(default_factory=list)
    suggestions: List[str] = field(default_factory=list)
    weight: float = 0.0  # weight in composite scoring
    details: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "score": self.score,
            "issues": self.issues,
            "suggestions": self.suggestions,
            "weight": self.weight,
            "weighted_score": self.weighted_score,
            "details": self.details,
        }

    @property
    def weighted_score(self) -> float:
        return self.score * self.weight

    @property
    def passed(self) -> bool:
        return self.score >= 70.0


# ---------------------------------------------------------------------------
# BaseGuardrail — abstract
# ---------------------------------------------------------------------------

class BaseGuardrail(abc.ABC):
    """Abstract base for all quality guardrails."""

    name: str = "base"
    weight: float = 0.0

    @abc.abstractmethod
    async def check(
        self,
        text: str,
        context: Optional[Dict[str, Any]] = None,
    ) -> GuardrailResult:
        """Run this guardrail on the given text.

        Args:
            text: Chapter content to check.
            context: Optional context (character masks, phase info, etc.)

        Returns:
            GuardrailResult with score, issues, and suggestions.
        """
        ...

    def _result(
        self,
        score: float,
        issues: Optional[List[str]] = None,
        suggestions: Optional[List[str]] = None,
        details: Optional[Dict[str, Any]] = None,
    ) -> GuardrailResult:
        return GuardrailResult(
            name=self.name,
            score=max(0.0, min(100.0, score)),
            issues=issues or [],
            suggestions=suggestions or [],
            weight=self.weight,
            details=details or {},
        )


# ---------------------------------------------------------------------------
# QualityGuardrail — orchestrator
# ---------------------------------------------------------------------------

@dataclass
class QualityReport:
    """Aggregated quality report from all guardrails."""

    overall_score: float = 0.0
    grade: str = "N/A"
    results: List[GuardrailResult] = field(default_factory=list)
    total_issues: int = 0
    total_suggestions: int = 0
    passed: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return {
            "overall_score": round(self.overall_score, 2),
            "grade": self.grade,
            "passed": self.passed,
            "total_issues": self.total_issues,
            "total_suggestions": self.total_suggestions,
            "results": [r.to_dict() for r in self.results],
        }


class QualityGuardrail:
    """Orchestrator that runs all guardrails with weighted scoring.

    Weights:
      LanguageStyle         — 23%
      CharacterConsistency  — 23%
      PlotDensity           — 18%
      Rhythm                — 13%
      Viewpoint             — 10%
      MacroPacing           —  8%
      Naming                —  5%
    """

    def __init__(self):
        self._guardrails: List[BaseGuardrail] = []
        self._registry: Dict[str, BaseGuardrail] = {}

    def register(self, guardrail: BaseGuardrail) -> None:
        """Register a guardrail instance."""
        self._guardrails.append(guardrail)
        self._registry[guardrail.name] = guardrail

    def get(self, name: str) -> Optional[BaseGuardrail]:
        """Get a guardrail by name."""
        return self._registry.get(name)

    @property
    def names(self) -> List[str]:
        return list(self._registry.keys())

    async def run_all(
        self,
        text: str,
        context: Optional[Dict[str, Any]] = None,
    ) -> QualityReport:
        """Run all registered guardrails and return an aggregated report."""
        results: List[GuardrailResult] = []

        for guardrail in self._guardrails:
            try:
                result = await guardrail.check(text, context)
                results.append(result)
            except Exception as e:
                results.append(
                    GuardrailResult(
                        name=guardrail.name,
                        score=0.0,
                        issues=[f"护栏执行错误: {str(e)}"],
                        weight=guardrail.weight,
                    )
                )

        return self._build_report(results)

    async def run_single(
        self,
        name: str,
        text: str,
        context: Optional[Dict[str, Any]] = None,
    ) -> Optional[GuardrailResult]:
        """Run a single guardrail by name."""
        guardrail = self._registry.get(name)
        if guardrail is None:
            return None
        return await guardrail.check(text, context)

    def _build_report(self, results: List[GuardrailResult]) -> QualityReport:
        """Build an aggregated quality report."""
        total_weight = sum(r.weight for r in results)
        if total_weight > 0:
            overall = sum(r.weighted_score for r in results) / total_weight
        else:
            overall = 0.0

        total_issues = sum(len(r.issues) for r in results)
        total_suggestions = sum(len(r.suggestions) for r in results)

        grade = self._score_to_grade(overall)
        passed = overall >= 70.0

        return QualityReport(
            overall_score=round(overall, 2),
            grade=grade,
            results=results,
            total_issues=total_issues,
            total_suggestions=total_suggestions,
            passed=passed,
        )

    @staticmethod
    def _score_to_grade(score: float) -> str:
        if score >= 90:
            return "A"
        elif score >= 80:
            return "B"
        elif score >= 70:
            return "C"
        elif score >= 60:
            return "D"
        else:
            return "F"


# ---------------------------------------------------------------------------
# Factory
# ---------------------------------------------------------------------------

def create_default_quality_guardrail() -> QualityGuardrail:
    """Factory that creates a QualityGuardrail with all built-in guardrails registered."""
    from .language_style import LanguageStyleGuardrail
    from .character_consistency import CharacterConsistencyGuardrail
    from .plot_density import PlotDensityGuardrail
    from .rhythm import RhythmGuardrail
    from .viewpoint import ViewpointGuardrail
    from .macro_pacing import MacroPacingGuardrail
    from .naming import NamingGuardrail

    qg = QualityGuardrail()
    qg.register(LanguageStyleGuardrail())
    qg.register(CharacterConsistencyGuardrail())
    qg.register(PlotDensityGuardrail())
    qg.register(RhythmGuardrail())
    qg.register(ViewpointGuardrail())
    qg.register(MacroPacingGuardrail())
    qg.register(NamingGuardrail())
    return qg
