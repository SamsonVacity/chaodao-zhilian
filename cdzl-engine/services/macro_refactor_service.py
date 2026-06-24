"""
Macro Refactor Service — 角色一致性诊断 & 重构
Port from: cdzl-plotpilot/src/modules/macro-refactor/macro-refactor.service.ts
"""
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any, Tuple

from application.interfaces import IDatabaseClient

logger = logging.getLogger(__name__)

# ============================================================================
# 预定义人设冲突规则
# ============================================================================

TRAIT_CONFLICT_RULES: Dict[str, List[str]] = {
    "冷酷": ["动机:冲动", "情绪:愤怒", "行为:鲁莽", "情绪:激动"],
    "理性": ["动机:感性", "情绪:激动", "行为:冲动"],
    "谨慎": ["行为:鲁莽", "动机:冲动", "行为:冲动"],
    "温和": ["情绪:愤怒", "行为:暴力", "情绪:激动"],
}

DEFAULT_TRAITS = ["冷酷", "理性", "谨慎", "温和"]

MACRO_DIAGNOSIS_WORD_INTERVAL = 60_000  # 每 6 万字自动触发诊断


class MacroRefactorService:
    """宏观重构服务 — 人设断点扫描 / 重构提案 / 诊断"""

    def __init__(self, db: IDatabaseClient = None, llm_service=None):
        self.db = db
        self.llm = llm_service

    async def _check_novel(self, novel_id: str, user_id: str) -> Optional[Dict]:
        novel = await self._db_find_one("novels", {"id": novel_id, "user_id": user_id})
        if not novel:
            raise ValueError("Novel not found")
        return novel

    # ========================================================================
    # 断点扫描
    # ========================================================================

    async def scan_breakpoints(
        self, user_id: str, novel_id: str, trait: str, conflict_tags: Optional[str] = None
    ) -> List[Dict]:
        """扫描人设冲突断点"""
        await self._check_novel(novel_id, user_id)

        # 确定要检测的冲突标签
        if conflict_tags:
            target_tags = [t.strip() for t in conflict_tags.split(",")]
        else:
            target_tags = TRAIT_CONFLICT_RULES.get(trait, [])

        if not target_tags:
            raise ValueError(f"No conflict tags found for trait '{trait}'")

        # 加载该小说的所有叙事事件
        events = await self._db_find(
            "narrative_events",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="chapter_number ASC",
        )

        breakpoints = []
        for event in events:
            event_tags = self._parse_json_array(event.get("tags", "[]"))
            matched = [t for t in target_tags if t in event_tags]
            if matched:
                bp = self._classify_breakpoint(event, trait, matched)
                if bp:
                    breakpoints.append(bp)

        return breakpoints

    def _classify_breakpoint(self, event: Dict, trait: str, matched_tags: List[str]) -> Optional[Dict]:
        """分类断点类型"""
        bp_type = "OOC"
        reason = f"角色「{trait}」人设出现冲突"

        # 检查是否为伤疤触发
        for tag in matched_tags:
            if "伤疤" in tag or "创伤" in tag:
                bp_type = "SCAR_TRIGGERED"
                reason = f"角色「{trait}」创伤记忆被触发"
                break

        return {
            "event_id": event.get("id", event.get("event_id", "")),
            "chapter": event.get("chapter_number", 0),
            "reason": reason,
            "tags": matched_tags,
            "breakpoint_type": bp_type,
        }

    # ========================================================================
    # 重构提案
    # ========================================================================

    async def generate_proposal(
        self,
        user_id: str,
        novel_id: str,
        event_id: str,
        author_intent: str,
        current_event_summary: str,
        current_tags: List[str],
        user_prompt: Optional[str] = None,
    ) -> Dict:
        """生成 AI 重构提案"""
        await self._check_novel(novel_id, user_id)

        # 验证事件存在
        event = await self._db_find_one(
            "narrative_events", {"event_id": event_id, "novel_id": novel_id, "user_id": user_id}
        )
        if not event:
            # 尝试用 id 字段
            event = await self._db_find_one(
                "narrative_events", {"id": event_id, "novel_id": novel_id, "user_id": user_id}
            )
        if not event:
            raise ValueError("Event not found")

        # 启发式生成提案（LLM 未接入时的占位逻辑）
        suggested_mutations = []
        suggested_tags = list(current_tags)

        for tag in current_tags:
            if "冲动" in tag and "动机:克制" not in current_tags:
                suggested_mutations.append({"type": "add_tag", "tag": "动机:克制"})
            if ("愤怒" in tag or "激动" in tag) and "情绪:冷静" not in current_tags:
                suggested_mutations.append({"type": "add_tag", "tag": "情绪:冷静"})
            if "鲁莽" in tag and "行为:谨慎" not in current_tags:
                suggested_mutations.append({"type": "add_tag", "tag": "行为:谨慎"})

        # 如果 LLM 可用，调用 LLM 生成更好的提案
        if self.llm:
            try:
                llm_proposal = await self._llm_generate_proposal(
                    author_intent, current_event_summary, current_tags, user_prompt
                )
                if llm_proposal:
                    return llm_proposal
            except Exception as e:
                logger.warning(f"LLM proposal generation failed, using heuristic: {e}")

        return {
            "natural_language_suggestion": self._build_nl_suggestion(suggested_mutations, current_tags),
            "suggested_mutations": suggested_mutations,
            "suggested_tags": suggested_tags,
            "reasoning": "基于预定义人设冲突规则的启发式分析",
        }

    async def _llm_generate_proposal(
        self, author_intent: str, summary: str, tags: List[str], user_prompt: Optional[str]
    ) -> Optional[Dict]:
        """调用 LLM 生成重构提案"""
        prompt = f"""你是小说编辑，需要分析以下叙事事件并给出重构建议。

作者意图：{author_intent}
事件摘要：{summary}
当前标签：{', '.join(tags)}
{"用户额外说明：" + user_prompt if user_prompt else ""}

请给出：
1. 自然语言重构建议
2. 建议添加/删除的标签列表
3. 推理过程

以 JSON 格式回复：{{"suggestion": "...", "add_tags": [...], "remove_tags": [...], "reasoning": "..."}}"""
        try:
            response = await self.llm.generate(prompt, response_format={"type": "json_object"})
            result = json.loads(response)
            mutations = []
            for t in result.get("add_tags", []):
                mutations.append({"type": "add_tag", "tag": t})
            for t in result.get("remove_tags", []):
                mutations.append({"type": "remove_tag", "tag": t})
            return {
                "natural_language_suggestion": result.get("suggestion", ""),
                "suggested_mutations": mutations,
                "suggested_tags": [t for t in tags if t not in result.get("remove_tags", [])] + result.get("add_tags", []),
                "reasoning": result.get("reasoning", ""),
            }
        except Exception:
            return None

    def _build_nl_suggestion(self, mutations: List[Dict], current_tags: List[str]) -> str:
        if not mutations:
            return "当前事件标签未检测到明显冲突，建议保持现状。"
        parts = []
        for m in mutations:
            if m["type"] == "add_tag":
                parts.append(f"建议添加标签「{m['tag']}」")
            elif m["type"] == "remove_tag":
                parts.append(f"建议移除标签「{m['tag']}」")
        return "；".join(parts) + "。"

    # ========================================================================
    # 应用 Mutation
    # ========================================================================

    async def apply_mutations(
        self, user_id: str, novel_id: str, event_id: str, mutations: List[Dict], reason: Optional[str] = None
    ) -> Dict:
        """应用重构 mutations"""
        await self._check_novel(novel_id, user_id)

        # 查找事件
        event = await self._db_find_one(
            "narrative_events", {"event_id": event_id, "novel_id": novel_id, "user_id": user_id}
        )
        if not event:
            event = await self._db_find_one(
                "narrative_events", {"id": event_id, "novel_id": novel_id, "user_id": user_id}
            )
        if not event:
            raise ValueError("Event not found")

        current_tags = self._parse_json_array(event.get("tags", "[]"))
        current_summary = event.get("event_summary", "")
        history_mutations = self._parse_json_array(event.get("mutations", "[]"))

        applied = []
        for m in mutations:
            m_type = m.get("type", "")
            try:
                if m_type == "add_tag":
                    tag = m.get("tag", "")
                    if tag and tag not in current_tags:
                        current_tags.append(tag)
                        applied.append({"type": "add_tag", "applied": True, "message": f"Added tag '{tag}'"})
                    else:
                        applied.append({"type": "add_tag", "applied": False, "message": f"Tag '{tag}' already exists or empty"})
                elif m_type == "remove_tag":
                    tag = m.get("tag", "")
                    if tag and tag in current_tags:
                        current_tags.remove(tag)
                        applied.append({"type": "remove_tag", "applied": True, "message": f"Removed tag '{tag}'"})
                    else:
                        applied.append({"type": "remove_tag", "applied": False, "message": f"Tag '{tag}' not found"})
                elif m_type == "replace_summary":
                    new_summary = m.get("new_summary", "")
                    if new_summary:
                        current_summary = new_summary
                        applied.append({"type": "replace_summary", "applied": True, "message": "Summary replaced"})
                    else:
                        applied.append({"type": "replace_summary", "applied": False, "message": "Empty new_summary"})
                else:
                    applied.append({"type": m_type, "applied": False, "message": f"Unknown mutation type: {m_type}"})
            except Exception as e:
                applied.append({"type": m_type, "applied": False, "message": str(e)})

        # 追加到历史
        history_mutations.append({
            "applied_at": self._now(),
            "reason": reason or "",
            "mutations": [a for a in applied if a["applied"]],
        })

        # 持久化
        event["tags"] = json.dumps(current_tags)
        event["event_summary"] = current_summary
        event["mutations"] = json.dumps(history_mutations)
        event["updated_at"] = self._now()

        await self._db_update("narrative_events", {"id": event["id"]}, event)

        return {
            "success": True,
            "updated_event": event,
            "applied_mutations": applied,
        }

    # ========================================================================
    # 宏观诊断
    # ========================================================================

    async def run_diagnosis(
        self,
        user_id: str,
        novel_id: str,
        traits: Optional[List[str]] = None,
        trigger_reason: str = "手动触发",
    ) -> Dict:
        """执行全人设诊断"""
        novel = await self._check_novel(novel_id, user_id)

        traits = traits or DEFAULT_TRAITS
        all_breakpoints = []
        errors = []
        results = []

        for trait in traits:
            try:
                bps = await self.scan_breakpoints(user_id, novel_id, trait)
                all_breakpoints.extend(bps)

                # 按 trait 分组
                grouped = [bp for bp in bps]

                now = self._now()
                diagnosis = {
                    "id": str(uuid.uuid4()),
                    "novel_id": novel_id,
                    "user_id": user_id,
                    "trigger_reason": trigger_reason,
                    "trait": trait,
                    "conflict_tags": json.dumps(list(set(tag for bp in bps for tag in bp.get("tags", [])))),
                    "breakpoints": json.dumps(grouped),
                    "breakpoint_count": len(grouped),
                    "status": "completed",
                    "resolved": 0,
                    "context_patch": self._build_context_patch(grouped, trait) if grouped else "",
                    "total_words_at_run": novel.get("total_words", 0),
                    "created_at": now,
                }
                await self._db_insert("macro_diagnosis_results", diagnosis)
                results.append(diagnosis)
            except Exception as e:
                errors.append({"trait": trait, "error": str(e)})

        return {
            "total_breakpoints": len(all_breakpoints),
            "traits_scanned": len(traits),
            "results": results,
            "errors": errors,
        }

    def _build_context_patch(self, breakpoints: List[Dict], trait: str) -> str:
        """生成上下文修正指令"""
        ooc_count = sum(1 for bp in breakpoints if bp.get("breakpoint_type") == "OOC")
        scar_count = sum(1 for bp in breakpoints if bp.get("breakpoint_type") == "SCAR_TRIGGERED")
        breakout_count = sum(1 for bp in breakpoints if bp.get("breakpoint_type") == "CHARACTER_BREAKOUT")

        parts = []
        if ooc_count > 0:
            parts.append(f"检测到 {ooc_count} 处 OOC（角色偏离）断点")
        if scar_count > 0:
            parts.append(f"检测到 {scar_count} 处创伤触发")
        if breakout_count > 0:
            parts.append(f"检测到 {breakout_count} 处角色突破")

        if not parts:
            return ""

        return f"【{trait}人设诊断】" + "；".join(parts) + "。建议在后续章节中通过内心独白或回忆闪回合理化这些行为，或调整事件描述以符合人设。"

    async def get_latest_diagnosis(self, user_id: str, novel_id: str) -> Optional[Dict]:
        """获取最新诊断"""
        results = await self._db_find(
            "macro_diagnosis_results",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="created_at DESC",
        )
        return results[0] if results else None

    async def get_diagnosis_history(self, user_id: str, novel_id: str, limit: int = 10) -> List[Dict]:
        """获取诊断历史"""
        results = await self._db_find(
            "macro_diagnosis_results",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="created_at DESC",
        )
        return results[:limit]

    async def resolve_diagnosis(self, user_id: str, novel_id: str, diagnosis_id: str) -> Dict:
        """标记诊断已解决"""
        diag = await self._db_find_one(
            "macro_diagnosis_results", {"id": diagnosis_id, "novel_id": novel_id, "user_id": user_id}
        )
        if not diag:
            raise ValueError("Diagnosis not found")

        diag["resolved"] = 1
        diag["resolved_at"] = self._now()
        diag["resolved_by"] = "manual"
        await self._db_update("macro_diagnosis_results", {"id": diagnosis_id}, diag)
        return {"success": True}

    async def get_latest_unresolved(self, user_id: str, novel_id: str) -> Optional[Dict]:
        """获取最新未解决诊断"""
        results = await self._db_find(
            "macro_diagnosis_results",
            {"novel_id": novel_id, "user_id": user_id, "resolved": 0},
            order_by="created_at DESC",
        )
        return results[0] if results else None

    async def should_auto_trigger(self, user_id: str, novel_id: str, total_words: int) -> bool:
        """判断是否应自动触发诊断"""
        latest = await self.get_latest_diagnosis(user_id, novel_id)
        if not latest:
            return total_words >= MACRO_DIAGNOSIS_WORD_INTERVAL
        last_words = latest.get("total_words_at_run", 0)
        return (total_words - last_words) >= MACRO_DIAGNOSIS_WORD_INTERVAL

    # ========================================================================
    # Narrative Events CRUD
    # ========================================================================

    async def list_events(self, user_id: str, novel_id: str, chapter_number: Optional[int] = None) -> List[Dict]:
        where = {"novel_id": novel_id, "user_id": user_id}
        if chapter_number is not None:
            where["chapter_number"] = chapter_number
        return await self._db_find("narrative_events", where, order_by="chapter_number ASC")

    async def create_event(self, user_id: str, novel_id: str, data: Dict) -> Dict:
        await self._check_novel(novel_id, user_id)
        now = self._now()
        entity = {
            "id": str(uuid.uuid4()),
            "event_id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "chapter_number": data.get("chapter_number", 0),
            "event_summary": data.get("event_summary", ""),
            "tags": json.dumps(data.get("tags", [])),
            "mutations": "[]",
            "created_at": now,
            "updated_at": now,
        }
        await self._db_insert("narrative_events", entity)
        return entity

    async def update_event(self, user_id: str, event_id: str, data: Dict) -> Optional[Dict]:
        event = await self._db_find_one("narrative_events", {"id": event_id, "user_id": user_id})
        if not event:
            event = await self._db_find_one("narrative_events", {"event_id": event_id, "user_id": user_id})
        if not event:
            return None
        for key in ["chapter_number", "event_summary", "tags"]:
            if key in data:
                if key == "tags" and isinstance(data[key], list):
                    event[key] = json.dumps(data[key])
                else:
                    event[key] = data[key]
        event["updated_at"] = self._now()
        await self._db_update("narrative_events", {"id": event["id"]}, event)
        return event

    async def delete_event(self, user_id: str, event_id: str) -> bool:
        event = await self._db_find_one("narrative_events", {"id": event_id, "user_id": user_id})
        if not event:
            event = await self._db_find_one("narrative_events", {"event_id": event_id, "user_id": user_id})
        if not event:
            return False
        await self._db_delete("narrative_events", {"id": event["id"]})
        return True

    # ========================================================================
    # Helpers
    # ========================================================================

    @staticmethod
    def _parse_json_array(raw: str) -> List[str]:
        try:
            result = json.loads(raw) if raw else []
            return result if isinstance(result, list) else []
        except (json.JSONDecodeError, TypeError):
            return []

    async def _db_find(self, table: str, where: Dict, order_by: str = None) -> List[Dict]:
        if self.db:
            return await self.db.find(table, where, order_by)
        return []

    async def _db_find_one(self, table: str, where: Dict) -> Optional[Dict]:
        if self.db:
            return await self.db.find_one(table, where)
        return None

    async def _db_insert(self, table: str, entity: Dict) -> None:
        if self.db:
            await self.db.insert(table, entity)

    async def _db_update(self, table: str, where: Dict, entity: Dict) -> None:
        if self.db:
            await self.db.update(table, where, entity)

    async def _db_delete(self, table: str, where: Dict) -> None:
        if self.db:
            await self.db.delete(table, where)

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat()
