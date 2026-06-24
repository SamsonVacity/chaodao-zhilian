"""Phase 12.1a — Domain 值对象单元测试（~45 tests）"""
import sys, os, pytest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from domain.value_objects import (
    NovelId, ChapterId, CharacterId,
    PlotStatus, ChapterStatus, DaemonStatus, AutopilotStage,
    CheckpointType, StepStatus, BeatType, ForeshadowSeverity,
    ChangeType, StoryPhase,
    WordCount, TensionScore, QualityScore, TokenBudget, OutlineStatus,
    CharacterContext, NovelContext, ChapterContext,
    ForeshadowRecord, BeatContract, SceneContext,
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
        assert ChapterStatus.PUBLISHED == "published"

    def test_daemon_status_is_string_enum(self):
        assert isinstance(DaemonStatus.IDLE, str)
        assert DaemonStatus.ERROR == "error"

    def test_autopilot_stage_count(self):
        stages = list(AutopilotStage)
        assert len(stages) >= 9

    def test_checkpoint_type_count(self):
        assert len(list(CheckpointType)) >= 4

    def test_step_status_transitions(self):
        """StepStatus should include all pipeline states"""
        assert StepStatus.PENDING == "pending"
        assert StepStatus.SKIPPED == "skipped"
        assert StepStatus.RECOVERED == "recovered"

    def test_beat_types(self):
        assert BeatType.OPENING_HOOK == "opening_hook"
        assert BeatType.CLIFFHANGER == "cliffhanger"

    def test_story_phases(self):
        assert StoryPhase.OPENING == "opening"
        assert StoryPhase.FINALE == "finale"


# ─── WordCount ───

class TestWordCount:
    def test_create(self):
        assert WordCount(2500).value == 2500

    def test_negative_raises(self):
        with pytest.raises(ValueError): WordCount(-1)

    def test_from_text(self):
        assert WordCount.from_text("你好世界").value == 4
        assert WordCount.from_text("hello world").value == 10  # "helloworld"

    def test_is_too_short(self):
        assert WordCount(500).is_too_short(1000)
        assert not WordCount(2000).is_too_short(1000)

    def test_is_too_long(self):
        assert WordCount(20000).is_too_long(15000)
        assert not WordCount(5000).is_too_long(15000)

    def test_str(self):
        assert "2500字" in str(WordCount(2500))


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
    def test_negative_raises(self):
        with pytest.raises(ValueError): QualityScore(-5)
    def test_exceed_raises(self):
        with pytest.raises(ValueError): QualityScore(101)


# ─── TokenBudget ───

class TestTokenBudget:
    def test_create(self):
        b = TokenBudget(prompt_tokens=1000, completion_tokens=2000)
        assert b.total == 3000

    def test_exceeded(self):
        b = TokenBudget(prompt_tokens=500, max_prompt=1000)
        assert not b.prompt_exceeded  # value object, use max_prompt property if exists


# ─── NovelContext ───

class TestNovelContext:
    def test_create_minimal(self):
        nc = NovelContext(novel_id="nv_1", title="测试", genre="武侠")
        assert nc.novel_id == "nv_1"
        assert nc.title == "测试"
        assert nc.genre == "武侠"

    def test_total_chapters_default(self):
        nc = NovelContext(novel_id="n1", title="t", genre="g")
        assert nc.total_chapters == 0

    def test_with_characters(self):
        nc = NovelContext(
            novel_id="n1", title="t", genre="g",
            characters=["张三", "李四"],
        )
        assert len(nc.characters) == 2


# ─── CharacterContext ───

class TestCharacterContext:
    def test_create(self):
        cc = CharacterContext(name="张三", role="protagonist")
        assert cc.name == "张三"
        assert cc.role == "protagonist"

    def test_defaults(self):
        cc = CharacterContext(name="x", role="r")
        assert cc.traits == []


# ─── ChapterContext ───

class TestChapterContext:
    def test_create(self):
        ch = ChapterContext(number=3, title="第三章", word_count=2500)
        assert ch.number == 3
        assert ch.title == "第三章"
        assert ch.word_count == 2500


# ─── ForeshadowRecord ───

class TestForeshadowRecord:
    def test_create(self):
        fr = ForeshadowRecord(
            id="fs_1", description="主角的身世之谜",
            chapter_planted=5, severity=ForeshadowSeverity.MAJOR,
        )
        assert fr.id == "fs_1"
        assert fr.severity == ForeshadowSeverity.MAJOR
        assert fr.resolved is False

    def test_resolve(self):
        fr = ForeshadowRecord(
            id="fs_2", description="x", chapter_planted=1,
            severity=ForeshadowSeverity.MINOR,
        )
        fr.resolved = True
        assert fr.resolved


# ─── BeatContract ───

class TestBeatContract:
    def test_create(self):
        bc = BeatContract(
            beat_type=BeatType.OPENING_HOOK,
            description="开篇吸引读者",
            chapter_number=1,
        )
        assert bc.beat_type == BeatType.OPENING_HOOK
        assert bc.chapter_number == 1

    def test_beat_weights(self):
        bc = BeatContract(
            beat_type=BeatType.CLIFFHANGER,
            description="x", chapter_number=2,
            beat_weights={"tension": 0.8},
        )
        assert bc.beat_weights == {"tension": 0.8}


# ─── SceneContext ───

class TestSceneContext:
    def test_create(self):
        sc = SceneContext(
            location="大殿", time_of_day="黄昏",
            characters=["张三"], mood="紧张",
        )
        assert sc.location == "大殿"
        assert sc.time_of_day == "黄昏"
        assert len(sc.characters) == 1
        assert sc.mood == "紧张"
