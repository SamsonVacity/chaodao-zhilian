#!/usr/bin/env python3
"""
Tests for ManuscriptService — 手稿实体提取和索引

主要测试：
- 正则提取角色/地点/道具/组织
- 实体去重
- 索引构建/搜索
- LLM 降级路径
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.manuscript_service import ManuscriptService


class TestManuscriptRegexExtraction:
    """正则实体提取测试（纯算法，无需 LLM）"""

    def setup_method(self):
        self.service = ManuscriptService()

    def test_extract_character_names(self):
        """角色名需后接标点才能被正则捕获（lookahead 设计）"""
        text = "李逍遥，手持长剑。目光扫过赵云天，转头对王小姐，说道：『师父已经在等我们了。』"
        result = self.service._regex_extract_entities(text)

        chars = [e for e in result if e["entity_type"] == "character"]
        names = {e["entity_name"] for e in chars}
        # 检查每个名字是否出现在捕获结果中（正则可能带前缀上下文）
        assert any("李逍遥" in n for n in names), f"missing 李逍遥 in {names}"
        assert any("赵云天" in n for n in names), f"missing 赵云天 in {names}"
        assert any("王小姐" in n for n in names), f"missing 王小姐 in {names}"

    def test_extract_locations(self):
        """地点正则匹配前缀+后缀，如「落日森林」「青云城」"""
        text = "落日森林，广袤无边。他最终抵达了青云城。"
        result = self.service._regex_extract_entities(text)

        locs = [e for e in result if e["entity_type"] == "location"]
        names = {e["entity_name"] for e in locs}
        assert len(locs) >= 1
        assert any("落日森林" in n for n in names) or any("青云城" in n for n in names)

    def test_extract_props(self):
        """道具匹配：前缀(1-4字)+后缀(剑/刀/符/鼎等)，结果包含道具名"""
        text = "轩辕剑，出鞘。青龙鼎，祭出。玉符，捏碎。"
        result = self.service._regex_extract_entities(text)

        props = [e for e in result if e["entity_type"] == "prop"]
        names = {e["entity_name"] for e in props}
        assert len(props) >= 2
        assert any("轩辕剑" in n for n in names)
        assert any("青龙鼎" in n for n in names)

    def test_extract_organizations(self):
        text = "蜀山派、昆仑宗、天机阁三大势力齐聚，魔教则暗中窥伺。"
        result = self.service._regex_extract_entities(text)

        orgs = [e for e in result if e["entity_type"] == "organization"]
        names = {e["entity_name"] for e in orgs}
        assert "蜀山派" in names
        assert "昆仑宗" in names
        assert "天机阁" in names

    def test_deduplication(self):
        text = "李逍遥对李逍遥说：李逍遥，你果然是李逍遥！"
        result = self.service._regex_extract_entities(text)

        chars = [e for e in result if e["entity_type"] == "character"]
        names = [c["entity_name"] for c in chars]
        # Should be deduplicated
        assert names.count("李逍遥") == 1

    def test_min_name_length_filter(self):
        text = "张 三 李"
        result = self.service._regex_extract_entities(text)
        # "张" alone (< 2 chars) should be filtered
        for e in result:
            assert len(e["entity_name"]) >= 2

    def test_context_snippet(self):
        text = "在那遥远的青云山中，林动缓缓睁开了双眼。"
        result = self.service._regex_extract_entities(text)

        for e in result:
            assert "context_snippet" in e
            assert len(e["context_snippet"]) > 0

    def test_position_fields(self):
        text = "楚云飞站在天都城城墙上眺望远方。"
        result = self.service._regex_extract_entities(text)

        for e in result:
            assert "position_start" in e
            assert "position_end" in e
            assert e["position_start"] >= 0
            assert e["position_end"] > e["position_start"]

    def test_empty_text(self):
        result = self.service._regex_extract_entities("")
        assert result == []

    def test_very_short_text_no_matches(self):
        result = self.service._regex_extract_entities("嗯。")
        assert len(result) == 0  # no valid 2+ char entities

    async def test_extract_entities_regex_only(self):
        text = "叶辰踏入太虚殿，手握星辰剑，眼神扫过天音阁众人。"
        result = await self.service.extract_entities(text, use_llm=False)

        assert result["method"] == "regex"
        assert result["total_count"] > 0
        assert "by_type" in result
        assert isinstance(result["by_type"], dict)

    async def test_extract_entities_short_text_no_llm(self):
        """Short text (< 100 chars) should skip LLM automatically"""
        text = "苏铭看了一眼镜子。"
        result = await self.service.extract_entities(text, use_llm=True)
        assert result["method"] == "regex"


class TestGroupByType:
    """实体分类测试"""

    def setup_method(self):
        self.service = ManuscriptService()

    def test_groups_entities_correctly(self):
        entities = [
            {"entity_type": "character", "entity_name": "张三"},
            {"entity_type": "character", "entity_name": "李四"},
            {"entity_type": "location", "entity_name": "北京"},
            {"entity_type": "prop", "entity_name": "如意"},
        ]
        grouped = self.service._group_by_type(entities)
        assert grouped["character"] == 2
        assert grouped["location"] == 1
        assert grouped["prop"] == 1


class TestIndexBuildAndSearch:
    """索引构建和搜索测试"""

    def setup_method(self):
        self.service = ManuscriptService()

    async def test_build_index_returns_structure(self):
        entities = [
            {
                "entity_type": "character",
                "entity_name": "楚枫",
                "position_start": 0,
                "position_end": 2,
                "context_snippet": "楚枫望着远方",
            },
            {
                "entity_type": "character",
                "entity_name": "楚枫",
                "position_start": 50,
                "position_end": 52,
                "context_snippet": "楚枫转身离去",
            },
            {
                "entity_type": "location",
                "entity_name": "凌霄峰",
                "position_start": 25,
                "position_end": 28,
                "context_snippet": "站在凌霄峰顶",
            },
        ]

        result = await self.service.build_index(entities, "test text", "test_index")

        assert result["index_name"] == "test_index"
        assert result["total_entries"] >= 1
        assert "index" in result
        # 楚枫 should have 2 occurrences
        chufeng = result["index"].get("楚枫")
        assert chufeng is not None
        assert chufeng["total_occurrences"] == 2

    async def test_search_index_exact_match(self):
        entities = [
            {"entity_type": "character", "entity_name": "云澈", "position_start": 0, "position_end": 2, "context_snippet": "云澈醒来"},
            {"entity_type": "character", "entity_name": "夏倾月", "position_start": 30, "position_end": 33, "context_snippet": "夏倾月看着"},
        ]
        index_result = await self.service.build_index(entities, "", "s_idx")
        search_result = await self.service.search_index("云澈", index_result["index"], top_k=10)

        assert search_result["query"] == "云澈"
        assert search_result["total_results"] >= 1
        first = search_result["results"][0]
        assert first["entity_name"] == "云澈"
        assert first["score"] == 1.0

    async def test_search_index_partial_match(self):
        entities = [
            {"entity_type": "character", "entity_name": "林动", "position_start": 0, "position_end": 2, "context_snippet": "林动"},
            {"entity_type": "location", "entity_name": "青阳镇", "position_start": 10, "position_end": 13, "context_snippet": "青阳镇"},
        ]
        index_result = await self.service.build_index(entities, "", "p_idx")
        result = await self.service.search_index("林", index_result["index"], top_k=5)

        assert result["total_results"] >= 1
        # Partial match should have score 0.7
        names = [r["entity_name"] for r in result["results"]]
        assert "林动" in names

    async def test_search_index_context_match(self):
        entities = [
            {
                "entity_type": "character", "entity_name": "萧炎",
                "position_start": 0, "position_end": 2,
                "context_snippet": "萧炎手握佛怒火莲",
            },
            {
                "entity_type": "location", "entity_name": "迦南学院",
                "position_start": 40, "position_end": 44,
                "context_snippet": "回到迦南学院",
            },
        ]
        index_result = await self.service.build_index(entities, "", "ctx_idx")
        # Search for a word in context
        result = await self.service.search_index("火莲", index_result["index"], top_k=5)
        assert result["total_results"] >= 1
        assert result["results"][0]["entity_name"] == "萧炎"

    async def test_empty_entities_build(self):
        result = await self.service.build_index([], "", "empty_idx")
        assert result["total_entries"] == 0
        assert result["index"] == {}
