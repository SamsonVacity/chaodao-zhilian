"""
道具端口服务 — 道具的输入/输出端口抽象

提供面向外部系统的道具接口：
- 道具导入（从其他系统/模板）
- 道具导出（序列化为标准格式）
- 道具模板预设
- 批量操作
"""
from __future__ import annotations

import json
import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class PropTemplate:
    """道具模板"""
    template_id: str
    name: str
    category: str
    description: str = ""
    default_properties: Dict[str, Any] = field(default_factory=dict)
    tags: List[str] = field(default_factory=list)


@dataclass
class PropImportResult:
    """导入结果"""
    success: bool
    prop_id: Optional[str] = None
    errors: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)


@dataclass
class PropExportData:
    """导出数据结构"""
    prop_id: str
    novel_id: str
    name: str
    category: str
    status: str
    description: str = ""
    properties: Dict[str, Any] = field(default_factory=dict)
    chapter_introduced: int = 0
    chapter_destroyed: Optional[int] = None
    created_at: str = ""
    updated_at: str = ""


class PropPortService:
    """道具端口：导入/导出/模板"""

    def __init__(self, props_service=None):
        self._props_service = props_service
        self._templates: Dict[str, PropTemplate] = {}
        self._register_default_templates()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────── 模板管理 ───────────

    def _register_default_templates(self) -> None:
        """注册默认道具模板"""
        defaults = {
            "magic_weapon": PropTemplate(
                template_id="magic_weapon",
                name="魔法武器",
                category="weapon",
                description="带有魔法的武器，可用于战斗和剧情推进",
                default_properties={"damage": 0, "element": "none", "enchantments": []},
                tags=["weapon", "magic", "combat"],
            ),
            "ancient_artifact": PropTemplate(
                template_id="ancient_artifact",
                name="远古神器",
                category="artifact",
                description="具有神秘力量的远古遗物",
                default_properties={"origin": "", "power_level": 1, "curse": None},
                tags=["artifact", "ancient", "mysterious"],
            ),
            "key_item": PropTemplate(
                template_id="key_item",
                name="关键物品",
                category="quest",
                description="推动剧情发展的关键道具",
                default_properties={"quest_name": "", "criticality": "high"},
                tags=["quest", "plot", "essential"],
            ),
            "personal_belonging": PropTemplate(
                template_id="personal_belonging",
                name="私人物品",
                category="personal",
                description="角色的私人物品，体现性格和背景",
                default_properties={"owner_id": "", "sentimental_value": "medium"},
                tags=["personal", "character", "backstory"],
            ),
            "document": PropTemplate(
                template_id="document",
                name="文档/信件",
                category="information",
                description="包含关键信息的文档或信件",
                default_properties={"author": "", "recipient": "", "encrypted": False},
                tags=["info", "plot", "mystery"],
            ),
        }
        self._templates.update(defaults)

    def list_templates(self) -> List[PropTemplate]:
        """列出所有模板"""
        return list(self._templates.values())

    def get_template(self, template_id: str) -> Optional[PropTemplate]:
        """获取模板"""
        return self._templates.get(template_id)

    def register_template(self, template: PropTemplate) -> None:
        """注册自定义模板"""
        self._templates[template.template_id] = template

    # ─────────── 导入 ───────────

    async def import_from_template(
        self, novel_id: str, template_id: str, overrides: Optional[Dict] = None
    ) -> PropImportResult:
        """从模板创建道具"""
        template = self._templates.get(template_id)
        if not template:
            return PropImportResult(
                success=False,
                errors=[f"模板不存在: {template_id}"],
            )

        data = {
            "novel_id": novel_id,
            "name": template.name,
            "category": template.category,
            "description": template.description,
            "properties": {**template.default_properties, **(overrides or {})},
            "tags": template.tags,
        }

        try:
            if self._props_service:
                prop = await self._props_service.create("system", data)
                return PropImportResult(success=True, prop_id=prop.get("id"))
            return PropImportResult(
                success=True,
                prop_id=self._uid(),
            )
        except Exception as e:
            return PropImportResult(
                success=False,
                errors=[str(e)],
            )

    async def import_from_json(
        self, novel_id: str, json_data: str
    ) -> PropImportResult:
        """从 JSON 批量导入道具"""
        try:
            items = json.loads(json_data)
            if not isinstance(items, list):
                items = [items]
        except json.JSONDecodeError as e:
            return PropImportResult(success=False, errors=[f"JSON 解析失败: {e}"])

        imported = []
        errors = []
        for item in items:
            item["novel_id"] = novel_id
            try:
                if self._props_service:
                    prop = await self._props_service.create("system", item)
                    imported.append(prop.get("id"))
                else:
                    imported.append(self._uid())
            except Exception as e:
                errors.append(f"{item.get('name', 'unnamed')}: {e}")

        return PropImportResult(
            success=len(errors) == 0,
            prop_id=imported[0] if imported else None,
            errors=errors,
            warnings=[] if errors else [],
        )

    # ─────────── 导出 ───────────

    async def export_prop(self, prop_id: str) -> Optional[PropExportData]:
        """导出单个道具为标准格式"""
        if not self._props_service:
            return None
        prop = await self._props_service.get_one(prop_id, "system")
        if not prop:
            return None
        return PropExportData(
            prop_id=prop.get("id", prop_id),
            novel_id=prop.get("novel_id", ""),
            name=prop.get("name", ""),
            category=prop.get("category", ""),
            status=prop.get("status", ""),
            description=prop.get("description", ""),
            properties=prop.get("properties", {}),
            chapter_introduced=prop.get("chapter_introduced", 0),
            chapter_destroyed=prop.get("chapter_destroyed"),
            created_at=prop.get("created_at", ""),
            updated_at=prop.get("updated_at", ""),
        )

    async def export_all(self, novel_id: str) -> List[PropExportData]:
        """导出小说全部道具"""
        if not self._props_service:
            return []
        props = await self._props_service.list_all(novel_id, "system")
        results = []
        for prop in props:
            data = await self.export_prop(prop.get("id"))
            if data:
                results.append(data)
        return results

    async def export_to_json(self, novel_id: str) -> str:
        """导出为 JSON 字符串"""
        items = await self.export_all(novel_id)
        return json.dumps(
            [item.__dict__ for item in items],
            ensure_ascii=False,
            indent=2,
            default=str,
        )

    # ─────────── 批量操作 ───────────

    async def batch_update_status(
        self, prop_ids: List[str], new_status: str
    ) -> Dict[str, bool]:
        """批量更新状态"""
        results = {}
        for pid in prop_ids:
            try:
                if self._props_service:
                    await self._props_service.update(
                        "system", pid, {"status": new_status}
                    )
                    results[pid] = True
                else:
                    results[pid] = True
            except Exception:
                results[pid] = False
        return results
