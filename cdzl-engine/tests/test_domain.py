"""Phase 12.1a — Domain 值对象单元测试（~40 tests）"""
import sys, os, pytest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from domain.value_objects import (
    NovelId, ChapterId, CharacterId,
    PlotStatus, ChapterStatus, DaemonStatus, AutopilotStage,
    CheckpointType, StepStatus, BeatType, ForeshadowSeverity,
    ChangeType, StoryPhase,
    WordCount, TensionScore, QualityScore, ProgressValue, TokenBudget,
    CharacterContext, NovelContext, Memory, RelationshipContext,
    CharacterStateChange, RelationshipChange,
    PipelineStepResult, PipelineContext, PipelineResult,
    AutopilotConfig, AutopilotState,
    Checkpoint, CheckpointHead, RetentionPolicy,
    GovernanceRule, RuleCheckResult, ContractResult,
)


# ─── 基础标识值对象 ───

class TestNovelId:
    def test_create(self): assert NovelId("nv_001").value == "nv_001"
    def test_str(self): assert str(NovelId("xyz")) == "xyz"
    def test_empty_raises(self):
        with pytest.raises(ValueError): NovelId("")
        with pytest.raises(ValueError): NovelId("   ")

class TestChapterId:
    def test_create(self): assert ChapterId("ch_042").value == "ch_042"
    def test_empty_raises(self):
        with pytest.raises(ValueError): ChapterId("")

class TestCharacterId:
    def test_create(self): assert CharacterId("char_7").value == "char_7"


# ─── 状态枚举 ───

class TestEnums:
    def test_plot_status_values(self):
        assert PlotStatus.DRAFT == "draft"
        assert PlotStatus.COMPLETED == "completed"

    def test_chapter_status_values(self):
        assert ChapterStatus.REVIEW == "review"

    def test_daemon_status(self):
        assert isinstance(DaemonStatus.IDLE, str)
        assert DaemonStatus.ERROR == "error"

    def test_autopilot_stage_count(self):
        stages = list(AutopilotStage)
        assert len(stages) >= 9

    def test_checkpoint_types(self):
        assert CheckpointType.CHAPTER == "CHAPTER"
        assert CheckpointType.MANUAL == "MANUAL"

    def test_step_status(self):
        assert StepStatus.SKIPPED == "skipped"
        assert StepStatus.RECOVERED == "recovered"

    def test_beat_types(self):
        assert BeatType.CLIFFHANGER == "cliffhanger"

    def test_change_types(self):
        assert ChangeType.GROWTH == "growth"
        assert ChangeType.NONE == "none"

    def test_story_phases(self):
        assert StoryPhase.OPENING == "opening"
        assert StoryPhase.FINALE == "finale"


# ─── WordCount ───

class TestWordCount:
    def test_create(self): assert WordCount(2500).value == 2500
    def test_negative_raises(self):
        with pytest.raises(ValueError): WordCount(-1)
    def test_from_text_chinese(self):
        assert WordCount.from_text("你好世界").value == 4
    def test_is_too_short(self):
        assert WordCount(500).is_too_short(1000)
    def test_is_too_long(self):
        assert WordCount(20000).is_too_long(15000)


# ─── TensionScore ───

class TestTensionScore:
    def test_create(self): assert TensionScore(75.0).value == 75.0
    def test_negative_raises(self):
        with pytest.raises(ValueError): TensionScore(-1)
    def test_exceed_raises(self):
        with pytest.raises(ValueError): TensionScore(101)
    def test_boundaries(self):
        assert TensionScore(0).value == 0
        assert TensionScore(100).value == 100


# ─── QualityScore ───

class TestQualityScore:
    def test_create(self): assert QualityScore(85.0).value == 85.0
    def test_passed(self): assert QualityScore(59).passed is False
    def test_is_critical(self): assert QualityScore(30).is_critical is True


# ─── ProgressValue ───

class TestProgressValue:
    def test_create(self): assert ProgressValue(0.5).value == 0.5
    def test_percent(self): assert ProgressValue(0.75).percent == 75


# ─── TokenBudget ───

class TestTokenBudget:
    def test_create(self):
        b = TokenBudget(total=3000, used=1000)
        assert b.remaining == 2000
    def test_is_exhausted(self):
        assert TokenBudget(total=100, used=100).is_exhausted
    def test_usage_rate(self):
        assert TokenBudget(total=100, used=50).usage_rate == 0.5


# ─── NovelContext ───

class TestNovelContext:
    def test_create(self):
        nc = NovelContext(genre="武侠", style_guide="古典", current_chapter=1, plot_summary="测试")
        assert nc.genre == "武侠"
        assert nc.current_chapter == 1

    def test_default_lists(self):
        nc = NovelContext(genre="g", style_guide="s", current_chapter=0, plot_summary="p")
        assert nc.active_foreshadows == []
        assert nc.characters == []


# ─── CharacterContext ───

class TestCharacterContext:
    def test_create(self):
        cc = CharacterContext(character_id="c1", name="张三", personality="勇敢")
        assert cc.name == "张三"
        assert cc.personality == "勇敢"
        assert cc.current_state == "active"


# ─── CharacterStateChange ───

class TestCharacterStateChange:
    def test_create(self):
        cs = CharacterStateChange(
            character_id="c1", character_name="张三",
            before_state="弱", after_state="强", change_type=ChangeType.GROWTH,
        )
        assert cs.change_type == ChangeType.GROWTH


# ─── RelationshipChange ───

class TestRelationshipChange:
    def test_create(self):
        rc = RelationshipChange(
            character_id="a", target_character_id="b",
            before_relation="陌生", after_relation="朋友", change_description="相识",
        )
        assert rc.after_relation == "朋友"


# ─── PipelineContext ───

class TestPipelineContext:
    def test_create(self):
        pc = PipelineContext(novel_id="n1", chapter_number=5)
        assert pc.novel_id == "n1"
        assert pc.chapter_number == 5
        assert pc.phase == "development"

    def test_to_dict(self):
        pc = PipelineContext(novel_id="n1", chapter_number=1)
        d = pc.to_dict()
        assert "novel_id" in d


# ─── PipelineStepResult ───

class TestPipelineStepResult:
    def test_success(self):
        r = PipelineStepResult(step_name="test", status=StepStatus.SUCCESS)
        assert r.status == StepStatus.SUCCESS


# ─── PipelineResult ───

class TestPipelineResult:
    def test_create(self):
        pr = PipelineResult(novel_id="n1", chapter_number=1)
        assert pr.passed is False
        assert pr.steps == []
