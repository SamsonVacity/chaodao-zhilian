"""Phase 12.1d — Services 核心单元测试（~35 tests）"""
import sys, os, pytest, asyncio
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


# ─── ThemeService ───

class TestThemeService:
    def test_create_and_list_themes(self):
        from services.theme_service import ThemeService
        svc = ThemeService()
        themes = svc.list_themes()
        assert len(themes) >= 12  # 12 theme agents registered
        assert any(t["id"] == "wuxia" for t in themes)

    def test_get_theme(self):
        from services.theme_service import ThemeService
        svc = ThemeService()
        theme = svc.get_theme("wuxia")
        assert theme is not None
        assert theme["id"] == "wuxia"
        assert theme["name"] == "武侠"

    def test_get_nonexistent_theme(self):
        from services.theme_service import ThemeService
        svc = ThemeService()
        assert svc.get_theme("nonexistent") is None

    def test_get_by_alias(self):
        from services.theme_service import ThemeService
        svc = ThemeService()
        # Test Chinese alias
        wuxia = svc.get_theme("武侠")
        assert wuxia is not None
        assert wuxia["id"] == "wuxia"

    def test_theme_enhancement(self):
        from services.theme_service import ThemeService
        svc = ThemeService()
        enhancement = svc.get_system_prompt_enhancement("wuxia")
        assert isinstance(enhancement, str)
        assert len(enhancement) > 20

    def test_theme_count(self):
        from services.theme_service import ThemeService
        svc = ThemeService()
        assert svc.theme_count >= 12


# ─── PropsService ───

class TestPropsService:
    @pytest.mark.asyncio
    async def test_create_and_list(self):
        from services.props_service import PropsService
        svc = PropsService()
        prop = await svc.create("user_x", {
            "novel_id": "nv_1", "name": "神剑·霜月",
            "prop_type": "weapon", "rarity": "legendary",
        })
        assert prop["name"] == "神剑·霜月"
        assert prop["prop_type"] == "weapon"

        props = await svc.list_all("nv_1", "user_x")
        assert len(props) == 1

    @pytest.mark.asyncio
    async def test_get_one(self):
        from services.props_service import PropsService
        svc = PropsService()
        prop = await svc.create("ux", {"novel_id": "n2", "name": "灵丹", "prop_type": "consumable"})
        fetched = await svc.get_one(prop["id"], "ux")
        assert fetched["name"] == "灵丹"

    @pytest.mark.asyncio
    async def test_update(self):
        from services.props_service import PropsService
        svc = PropsService()
        prop = await svc.create("ux", {"novel_id": "n3", "name": "旧剑", "prop_type": "weapon"})
        updated = await svc.update("ux", prop["id"], {"name": "新剑"})
        assert updated["name"] == "新剑"

    @pytest.mark.asyncio
    async def test_delete(self):
        from services.props_service import PropsService
        svc = PropsService()
        prop = await svc.create("ux", {"novel_id": "n4", "name": "待删", "prop_type": "misc"})
        await svc.delete("ux", prop["id"])
        assert await svc.get_one(prop["id"], "ux") is None

    @pytest.mark.asyncio
    async def test_filter_by_novel(self):
        from services.props_service import PropsService
        svc = PropsService()
        await svc.create("ux", {"novel_id": "na", "name": "A", "prop_type": "weapon"})
        await svc.create("ux", {"novel_id": "nb", "name": "B", "prop_type": "armor"})
        props_a = await svc.list_all("na", "ux")
        assert len(props_a) == 1
        assert props_a[0]["name"] == "A"


# ─── PropEventService ───

class TestPropEventService:
    @pytest.mark.asyncio
    async def test_record_and_timeline(self):
        from services.prop_event_service import PropEventService
        svc = PropEventService()
        evt = await svc.record_event({
            "prop_id": "p1", "novel_id": "n1",
            "chapter_number": 1, "event_type": "acquired",
            "description": "主角获得神剑",
        })
        assert evt is not None
        assert evt.event_type == "acquired"

        timeline = await svc.get_timeline("n1")
        assert len(timeline) == 1

    @pytest.mark.asyncio
    async def test_filter_by_type(self):
        from services.prop_event_service import PropEventService
        svc = PropEventService()
        await svc.record_event({
            "prop_id": "p2", "novel_id": "n2", "chapter_number": 1,
            "event_type": "acquired", "description": "获得",
        })
        await svc.record_event({
            "prop_id": "p3", "novel_id": "n2", "chapter_number": 2,
            "event_type": "lost", "description": "遗失",
        })
        acquired = await svc.get_events_by_type("n2", "acquired")
        assert len(acquired) == 1
        lost = await svc.get_events_by_type("n2", "lost")
        assert len(lost) == 1


# ─── PropPortService ───

class TestPropPortService:
    def test_list_templates(self):
        from services.prop_port_service import PropPortService
        svc = PropPortService()
        templates = svc.list_templates()
        assert len(templates) >= 5

    def test_get_template(self):
        from services.prop_port_service import PropPortService
        svc = PropPortService()
        tpl = svc.get_template("magic_weapon")
        assert tpl is not None
        assert tpl.category == "weapon"

    def test_template_categories(self):
        from services.prop_port_service import PropPortService
        svc = PropPortService()
        templates = svc.list_templates()
        categories = {t.category for t in templates}
        assert "weapon" in categories

    @pytest.mark.asyncio
    async def test_import_from_template(self):
        from services.prop_port_service import PropPortService
        svc = PropPortService()
        result = await svc.import_from_template("n1", "magic_weapon")
        assert result.success is True
        assert result.prop_data is not None


# ─── ConsistencyChecker ───

class TestConsistencyChecker:
    def test_create(self):
        from domain.services.consistency_checker import ConsistencyChecker
        checker = ConsistencyChecker()
        assert checker is not None

    def test_report_create(self):
        from domain.services.consistency_checker import ConsistencyReport
        report = ConsistencyReport(novel_id="n1")
        assert report.novel_id == "n1"
        assert report.passed is True  # Default 100.0
        assert len(report.issues) == 0

    def test_report_with_issues(self):
        from domain.services.consistency_checker import (
            ConsistencyReport, ConsistencyIssue, Severity,
        )
        report = ConsistencyReport(novel_id="n1")
        report.issues.append(ConsistencyIssue(
            severity=Severity.CRITICAL,
            category="character",
            description="角色矛盾",
            chapter_source=5,
        ))
        report.score = 50.0
        assert report.passed is False
        assert report.critical_count == 1

    def test_severity_enum(self):
        from domain.services.consistency_checker import Severity
        assert Severity.CRITICAL == "critical"
        assert Severity.MAJOR == "major"
        assert Severity.MINOR == "minor"
        assert Severity.INFO == "info"
