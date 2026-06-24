"""
World Service — 世界观构建与知识图谱服务

从 world_router 提取的独立服务层，支持：
- LLM 生成世界观设定（多类别）
- 知识图谱关系提取
- 编年史事件提取
- 设定一致性检查（规则降级）
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional

from services.llm_service import llm_service

logger = logging.getLogger(__name__)


# ============================================================================
# 数据类
# ============================================================================

class SettingCategory(str, Enum):
    GEOGRAPHY = "GEOGRAPHY"
    HISTORY = "HISTORY"
    CULTURE = "CULTURE"
    MAGIC = "MAGIC"
    TECHNOLOGY = "TECHNOLOGY"
    POLITICS = "POLITICS"
    ECONOMY = "ECONOMY"
    RELIGION = "RELIGION"
    BIOLOGY = "BIOLOGY"


CATEGORY_CN = {
    SettingCategory.GEOGRAPHY: "地理",
    SettingCategory.HISTORY: "历史",
    SettingCategory.CULTURE: "文化",
    SettingCategory.MAGIC: "魔法/超自然",
    SettingCategory.TECHNOLOGY: "科技",
    SettingCategory.POLITICS: "政治",
    SettingCategory.ECONOMY: "经济",
    SettingCategory.RELIGION: "宗教",
    SettingCategory.BIOLOGY: "生物/种族",
}


@dataclass
class WorldSetting:
    """世界观设定条目"""
    name: str
    category: str
    description: str = ""
    details: Dict[str, str] = field(default_factory=dict)

    def to_dict(self) -> Dict:
        return {
            "name": self.name,
            "category": self.category,
            "description": self.description,
            "details": self.details,
        }


@dataclass
class KnowledgeRelation:
    """知识图谱关系"""
    source: str
    source_type: str  # CHARACTER / LOCATION / ITEM / ORGANIZATION / EVENT
    target: str
    target_type: str
    relation: str
    relation_type: str = ""

    def to_dict(self) -> Dict:
        return {
            "source": self.source,
            "source_type": self.source_type,
            "target": self.target,
            "target_type": self.target_type,
            "relation": self.relation,
            "relation_type": self.relation_type,
        }


@dataclass
class ChronicleEvent:
    """编年史事件"""
    event_name: str
    chapter: int
    description: str = ""
    participants: List[str] = field(default_factory=list)
    significance: str = ""

    def to_dict(self) -> Dict:
        return {
            "event_name": self.event_name,
            "chapter": self.chapter,
            "description": self.description,
            "participants": self.participants,
            "significance": self.significance,
        }


@dataclass
class ConsistencyReport:
    """设定一致性检查报告"""
    overall_score: float = 100.0
    contradictions: List[Dict] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict:
        return {
            "overall_score": self.overall_score,
            "contradictions": self.contradictions,
            "warnings": self.warnings,
        }


# ============================================================================
# WorldService
# ============================================================================

class WorldService:
    """世界观构建服务"""

    # ── 类别专属 prompt 模板 ──
    CATEGORY_PROMPTS = {
        SettingCategory.GEOGRAPHY: """请为小说生成地理类世界观设定。
关注：地形地貌、气候环境、重要地点、交通路线、资源分布。
请包含：该地理环境对剧情和角色的影响。""",

        SettingCategory.HISTORY: """请为小说生成历史类世界观设定。
关注：重大历史事件、朝代/纪元划分、历史人物、文明兴衰。
请包含：历史遗留问题对当前剧情的影响。""",

        SettingCategory.CULTURE: """请为小说生成文化类世界观设定。
关注：风俗习惯、节日庆典、艺术形式、语言特点、饮食服饰。
请包含：文化冲突或文化认同相关的剧情潜力。""",

        SettingCategory.MAGIC: """请为小说生成魔法/超自然类世界观设定。
关注：力量体系规则、魔法分类、修炼等级、超自然存在、限制与代价。
请包含：力量体系与角色成长的关系。""",

        SettingCategory.TECHNOLOGY: """请为小说生成科技类世界观设定。
关注：科技水平、关键技术、科技与社会的关系、未来展望。
请包含：科技发展带来的伦理困境或社会变革。""",

        SettingCategory.POLITICS: """请为小说生成政治类世界观设定。
关注：政体形式、权力结构、派系斗争、法律制度。
请包含：政治格局对角色命运的影响。""",

        SettingCategory.ECONOMY: """请为小说生成经济类世界观设定。
关注：经济体系、货币制度、贸易网络、阶级分化、资源垄断。
请包含：经济因素驱动的剧情冲突。""",

        SettingCategory.RELIGION: """请为小说生成宗教类世界观设定。
关注：信仰体系、神祇设定、教派分歧、宗教仪式、宗教与世俗的关系。
请包含：信仰冲突带来的戏剧张力。""",

        SettingCategory.BIOLOGY: """请为小说生成生物/种族类世界观设定。
关注：智慧种族、生物特性、种族关系、生态位、进化历史。
请包含：种族差异带来的社会矛盾和角色互动。""",
    }

    async def generate_setting(
        self,
        novel_id: str,
        category: str = "GEOGRAPHY",
        name: str = "",
        existing_settings: Optional[List[Dict]] = None,
    ) -> WorldSetting:
        """LLM 生成世界观设定"""
        try:
            cat = SettingCategory(category)
        except ValueError:
            cat = SettingCategory.GEOGRAPHY

        cat_cn = CATEGORY_CN.get(cat, category)
        category_guidance = self.CATEGORY_PROMPTS.get(cat, "")

        existing_text = ""
        if existing_settings:
            existing_text = "\n".join(
                f"- {s.get('name', '')}: {s.get('description', '')[:200]}"
                for s in existing_settings
            )

        prompt = f"""你是一位专业的小说世界观架构师。

【类别】{cat_cn}
【设定名称】{name or '自动生成'}
【指导】
{category_guidance}

【已有设定】
{existing_text or '暂无'}

请生成详细的世界观设定，以 JSON 格式返回：
{{
  "name": "设定名称",
  "category": "{category}",
  "description": "详细描述（200-500字）",
  "details": {{
    "核心特征": "...",
    "历史渊源": "...",
    "社会影响": "...",
    "剧情潜力": "..."
  }}
}}

要求：
1. 设定之间保持逻辑自洽
2. 避免与已有设定冲突
3. 提供具体的剧情应用建议"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            return WorldSetting(
                name=result.get("name", name or "未命名"),
                category=category,
                description=result.get("description", ""),
                details=result.get("details", {}),
            )
        except Exception as e:
            logger.warning(f"LLM generate_setting failed: {e}, using fallback")
            return WorldSetting(
                name=name or f"{cat_cn}设定",
                category=category,
                description=f"{cat_cn}类世界观设定（生成失败，使用占位内容）",
                details={"提示": f"LLM 调用失败: {str(e)[:100]}"},
            )

    async def extract_relations(
        self,
        novel_id: str,
        chapter_number: int,
        chapter_content: str,
    ) -> List[KnowledgeRelation]:
        """从章节中提取知识图谱关系"""
        if not chapter_content.strip():
            return []

        prompt = f"""你是一位小说文本分析专家。请从以下章节中提取实体间的关系，构建知识图谱。

【章节内容】
{chapter_content[:4000]}

请识别以下类型的关系：
- 角色关系（亲情/友情/爱情/仇恨/师徒/竞争）
- 所属关系（角色属于某组织/地点）
- 因果事件链
- 物品归属/传递

以 JSON 格式返回：
{{
  "relations": [
    {{
      "source": "实体A名称",
      "source_type": "CHARACTER/LOCATION/ITEM/ORGANIZATION",
      "target": "实体B名称",
      "target_type": "CHARACTER/LOCATION/ITEM/ORGANIZATION",
      "relation": "关系描述",
      "relation_type": "关系种类（如：师徒/敌对/所属/因果）"
    }}
  ]
}}"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            relations_data = result.get("relations", [])
            return [
                KnowledgeRelation(
                    source=r.get("source", ""),
                    source_type=r.get("source_type", "CHARACTER"),
                    target=r.get("target", ""),
                    target_type=r.get("target_type", "CHARACTER"),
                    relation=r.get("relation", ""),
                    relation_type=r.get("relation_type", ""),
                )
                for r in relations_data
            ]
        except Exception as e:
            logger.warning(f"LLM extract_relations failed: {e}")
            # 规则降级：简单正则匹配
            return self._extract_relations_rule(chapter_content)

    def _extract_relations_rule(self, content: str) -> List[KnowledgeRelation]:
        """规则降级：用正则提取简单关系"""
        import re
        relations = []
        # 匹配 "A是B的C" 模式
        pattern = r'([^\s，。,\.]{2,6})(?:是|为)([^\s，。,\.]{2,6})(?:的)([^\s，。,\.]{1,4})'
        matches = re.findall(pattern, content[:2000])
        for a, b, c in matches:
            relations.append(KnowledgeRelation(
                source=a.strip(),
                source_type="CHARACTER",
                target=b.strip(),
                target_type="CHARACTER",
                relation=f"是{c.strip()}",
                relation_type="关系",
            ))
        return relations

    async def suggest_chronicle(
        self,
        novel_id: str,
        chapter_number: int,
        chapter_content: str,
        existing_chronicles: Optional[List[Dict]] = None,
    ) -> List[ChronicleEvent]:
        """从章节中提取编年史事件"""
        if not chapter_content.strip():
            return []

        existing_text = ""
        if existing_chronicles:
            existing_text = "\n".join(
                f"- 第{e.get('chapter', '?')}章: {e.get('event_name', '')}"
                for e in existing_chronicles[-5:]
            )

        prompt = f"""你是一位小说时间线分析师。请从以下第{chapter_number}章中提取重要事件，编入小说时间线。

【已有时间线】
{existing_text or '暂无'}

【章节内容】
{chapter_content[:4000]}

请提取：
1. 对主线剧情有推动作用的事件
2. 角色成长的关键转折点
3. 世界观揭示的重要节点
4. 伏笔埋设或回收的时刻

以 JSON 格式返回：
{{
  "events": [
    {{
      "event_name": "事件名称（简明扼要）",
      "chapter": {chapter_number},
      "description": "事件详细描述",
      "participants": ["参与角色列表"],
      "significance": "重要性评估（关键/重要/一般）"
    }}
  ]
}}"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            events_data = result.get("events", [])
            return [
                ChronicleEvent(
                    event_name=e.get("event_name", "未命名事件"),
                    chapter=e.get("chapter", chapter_number),
                    description=e.get("description", ""),
                    participants=e.get("participants", []),
                    significance=e.get("significance", "一般"),
                )
                for e in events_data
            ]
        except Exception as e:
            logger.warning(f"LLM suggest_chronicle failed: {e}")
            return []

    async def check_consistency(
        self,
        novel_id: str,
        settings: List[Dict],
        chapter_content: str = "",
    ) -> ConsistencyReport:
        """检查设定一致性（LLM + 规则降级）"""
        report = ConsistencyReport()

        # 规则检查：简单重复检测
        seen_names = set()
        for s in settings:
            name = s.get("name", "")
            if name in seen_names:
                report.warnings.append(f"重复设定名称: {name}")
                report.overall_score -= 5
            seen_names.add(name)

        # LLM 深度检查（如果有章节内容）
        if chapter_content and len(settings) > 1:
            settings_text = "\n".join(
                f"- {s.get('name', '')} [{s.get('category', '')}]: {s.get('description', '')[:150]}"
                for s in settings
            )

            prompt = f"""请检查以下世界观设定之间是否存在逻辑矛盾。

【设定列表】
{settings_text}

请以 JSON 格式返回：
{{
  "contradictions": [
    {{"setting_a": "设定A", "setting_b": "设定B", "issue": "矛盾描述", "suggestion": "修改建议"}}
  ]
}}"""

            try:
                result = await llm_service.structured_json_generate(prompt)
                contradictions = result.get("contradictions", [])
                report.contradictions = contradictions
                report.overall_score = max(0, report.overall_score - len(contradictions) * 15)
            except Exception as e:
                logger.warning(f"LLM consistency check failed: {e}")

        report.overall_score = max(0, min(100, report.overall_score))
        return report

    async def generate_batch(
        self,
        novel_id: str,
        categories: List[str],
        existing_settings: Optional[List[Dict]] = None,
    ) -> List[WorldSetting]:
        """批量生成多个类别的世界观设定"""
        results = []
        for cat in categories:
            try:
                setting = await self.generate_setting(
                    novel_id=novel_id,
                    category=cat,
                    existing_settings=existing_settings,
                )
                results.append(setting)
            except Exception as e:
                logger.error(f"Batch generate failed for category {cat}: {e}")
        return results


# 单例
world_service = WorldService()
