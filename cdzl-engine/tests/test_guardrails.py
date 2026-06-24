"""Phase 12.1c — Guardrails 单元测试（~30 tests）"""
import sys, os, pytest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from guardrails.base import BaseGuardrail, GuardrailResult, QualityGuardrail
from guardrails.language_style import LanguageStyleGuardrail
from guardrails.character_consistency import CharacterConsistencyGuardrail
from guardrails.plot_density import PlotDensityGuardrail
from guardrails.rhythm import RhythmGuardrail
from guardrails.viewpoint import ViewpointGuardrail
from guardrails.macro_pacing import MacroPacingGuardrail
from guardrails.naming import NamingGuardrail
from guardrails.novelist_surface_audit import NovelistSurfaceAuditGuardrail


# ─── GuardrailResult ───

class TestGuardrailResult:
    def test_default_score(self):
        r = GuardrailResult(name="test")
        assert r.score == 100.0
        assert r.passed is True

    def test_weighted_score(self):
        r = GuardrailResult(name="t", score=80, weight=0.5)
        assert r.weighted_score == 40.0

    def test_passed_threshold(self):
        r = GuardrailResult(name="t", score=59)
        assert r.passed is False
        r2 = GuardrailResult(name="t2", score=60)
        assert r2.passed is True

    def test_to_dict(self):
        r = GuardrailResult(name="style", score=85, issues=["句子过长"])
        d = r.to_dict()
        assert d["name"] == "style"
        assert d["score"] == 85
        assert len(d["issues"]) == 1

    def test_issues_tracking(self):
        r = GuardrailResult(name="t", issues=["问题1", "问题2"])
        assert len(r.issues) == 2

    def test_suggestions(self):
        r = GuardrailResult(name="t", suggestions=["建议1"])
        assert len(r.suggestions) == 1


# ─── LanguageStyleGuardrail ───

class TestLanguageStyleGuardrail:
    def test_instance(self):
        g = LanguageStyleGuardrail()
        assert isinstance(g, BaseGuardrail)
        assert g.weight == 0.23

    def test_check_good_text(self):
        g = LanguageStyleGuardrail()
        text = "这" * 500  # 足够长度，无问题
        result = g.check(text)
        assert result.score > 70  # Should be high for clean text

    def test_check_with_repetition(self):
        g = LanguageStyleGuardrail()
        text = "他说" * 300  # High repetition of a phrase
        result = g.check(text)
        assert result.score < 100  # Should detect issues


# ─── CharacterConsistencyGuardrail ───

class TestCharacterConsistencyGuardrail:
    def test_instance(self):
        g = CharacterConsistencyGuardrail()
        assert g.weight == 0.23

    def test_check_empty(self):
        g = CharacterConsistencyGuardrail()
        result = g.check("")
        assert result.score <= 100


# ─── PlotDensityGuardrail ───

class TestPlotDensityGuardrail:
    def test_instance(self):
        g = PlotDensityGuardrail()
        assert g.weight == 0.18


# ─── RhythmGuardrail ───

class TestRhythmGuardrail:
    def test_instance(self):
        g = RhythmGuardrail()
        assert g.weight == 0.13


# ─── ViewpointGuardrail ───

class TestViewpointGuardrail:
    def test_instance(self):
        g = ViewpointGuardrail()
        assert g.weight == 0.10


# ─── MacroPacingGuardrail ───

class TestMacroPacingGuardrail:
    def test_instance(self):
        g = MacroPacingGuardrail()
        assert g.weight == 0.08


# ─── NamingGuardrail ───

class TestNamingGuardrail:
    def test_instance(self):
        g = NamingGuardrail()
        assert g.weight == 0.05


# ─── NovelistSurfaceAuditGuardrail ───

class TestNovelistSurfaceAudit:
    def test_instance(self):
        g = NovelistSurfaceAuditGuardrail()
        assert g.weight == 0.10

    def test_check_short_text_skips(self):
        g = NovelistSurfaceAuditGuardrail()
        result = g.check("短文本")  # < 100 chars
        assert result.score == 100  # Skips, no issues

    def test_check_normal_text(self):
        g = NovelistSurfaceAuditGuardrail()
        text = (
            "明月高悬，清风徐来。张三步入大厅，环顾四周。"
            "他轻声道："今日之事，诸位如何看待？"众人面面相觑，无人作答。"
        ) * 10  # ~300 chars
        result = g.check(text)
        assert 0 <= result.score <= 100


# ─── QualityGuardrail (Orchestrator) ───

class TestQualityGuardrail:
    def test_create(self):
        qg = QualityGuardrail()
        guradrails = qg.get_guardrails()
        assert len(guradrails) >= 7  # At least 7 guardrails registered

    def test_evaluate(self):
        qg = QualityGuardrail()
        text = (
            "夕阳西下，残阳如血。李四站在城墙之上，"
            "望着远处连绵的山脉，心中百感交集。"
            "他想起了十年前的那个黄昏，那场改变一切的大火。"
            "他握紧了拳头，指甲深深陷入掌心。"
        ) * 50  # ~1400 chars
        result = qg.evaluate(text)
        assert 0 <= result["composite_score"] <= 100
        assert "results" in result
        assert "timestamp" in result

    def test_evaluate_empty(self):
        qg = QualityGuardrail()
        result = qg.evaluate("")
        assert result["composite_score"] <= 100
