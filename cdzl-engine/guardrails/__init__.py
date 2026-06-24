"""
PlotPilot Quality Guardrails — 质量护栏系统

Each guardrail checks a specific dimension of writing quality.
Results are aggregated by QualityGuardrail into a weighted composite score.

Guardrails and weights:
  LanguageStyle         — 23%
  CharacterConsistency  — 23%
  PlotDensity           — 18%
  Rhythm                — 13%
  Viewpoint             — 10%
  MacroPacing           —  8%
  Naming                —  5%
  NovelistSurfaceAudit  — 10% (standalone surface check)
"""
from .base import BaseGuardrail, GuardrailResult, QualityGuardrail
from .language_style import LanguageStyleGuardrail
from .character_consistency import CharacterConsistencyGuardrail
from .plot_density import PlotDensityGuardrail
from .rhythm import RhythmGuardrail
from .viewpoint import ViewpointGuardrail
from .macro_pacing import MacroPacingGuardrail
from .naming import NamingGuardrail
from .novelist_surface_audit import NovelistSurfaceAuditGuardrail

__all__ = [
    "BaseGuardrail",
    "GuardrailResult",
    "QualityGuardrail",
    "LanguageStyleGuardrail",
    "CharacterConsistencyGuardrail",
    "PlotDensityGuardrail",
    "RhythmGuardrail",
    "ViewpointGuardrail",
    "MacroPacingGuardrail",
    "NamingGuardrail",
    "NovelistSurfaceAuditGuardrail",
]
