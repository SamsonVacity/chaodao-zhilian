"""
PostChapterPipeline — 章后统一管线（8 步结构化版）

对标 cdzl-plotpilot/src/modules/autopilot/post-chapter-pipeline.service.ts (588行)

步骤顺序：
  1. narrativeSync    — LLM 调用产出摘要/事件/三元组/伏笔/因果边/角色突变/张力
  2. saveSummary      — 保存章节摘要
  3. saveTriples      — 保存知识三元组
  4. processForeshadows— 处理伏笔（新埋设 + 自动闭合）
  5. updateStorylines — 更新故事线进度
  6. updateCharacters — 更新角色状态
  7. saveCausalEdges  — 保存因果边
  8. bridgeContext    — 桥接上下文
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional

import aiohttp

from ...shared.enums import (
    LLM_ENGINE_URL,
    NARRATIVE_SYNC_PROMPT,
    BACKEND_BASE_URL,
)

logger = logging.getLogger(__name__)


class PostChapterPipeline:
    """
    章后统一管线 — 章节完成后执行结构化后处理。

    每步可独立失败和重试，非致命错误不阻塞管线。
    """

    def __init__(self):
        pass

    async def execute(
        self,
        chapter_data: Dict[str, Any],
        novel_data: Dict[str, Any],
    ) -> Dict[str, Any]:
        """执行完整的章后管线"""
        chapter_number = chapter_data.get("number", 0)
        novel_id = novel_data.get("id", "")
        chapter_id = chapter_data.get("id", "")

        logger.info(
            f"Post-chapter pipeline starting: chapter {chapter_number}, novel {novel_id}"
        )

        ctx = {
            "chapter": chapter_data,
            "novel": novel_data,
            "analysis": self._default_result(chapter_number, chapter_data.get("title", "")),
            "stepResults": {},
        }

        steps = [
            ("narrativeSync", self._step_narrative_sync),
            ("saveSummary", self._step_save_summary),
            ("saveTriples", self._step_save_triples),
            ("processForeshadows", self._step_process_foreshadows),
            ("updateStorylines", self._step_update_storylines),
            ("updateCharacters", self._step_update_characters),
            ("saveCausalEdges", self._step_save_causal_edges),
            ("bridgeContext", self._step_bridge_context),
        ]

        for step_name, step_fn in steps:
            try:
                logger.debug(f"  Step: {step_name}")
                ctx = await step_fn(ctx)
                if step_name not in ctx["stepResults"]:
                    ctx["stepResults"][step_name] = {"passed": True}
            except Exception as e:
                logger.warning(f"  Step {step_name} failed (non-fatal): {e}")
                ctx["stepResults"][step_name] = {"passed": False, "message": str(e)}

        passed_count = sum(1 for v in ctx["stepResults"].values() if v.get("passed", False))
        logger.info(
            f"Post-chapter pipeline completed: {passed_count}/{len(steps)} steps passed, "
            f"tension={ctx['analysis']['tensionScore']}"
        )

        ctx["analysis"]["stepResults"] = ctx["stepResults"]
        return ctx["analysis"]

    # ========================================================================
    # Step 1: 叙事同步
    # ========================================================================

    async def _step_narrative_sync(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        chapter = ctx["chapter"]
        novel = ctx["novel"]

        # 获取活跃伏笔和角色数据
        active_foreshadows = await self._fetch_active_foreshadows(novel["id"])
        storylines = await self._fetch_storylines(novel["id"])
        characters = await self._fetch_characters(novel["id"])

        user_prompt = json.dumps({
            "chapter_title": chapter.get("title", ""),
            "chapter_number": chapter.get("number", 0),
            "chapter_content": (chapter.get("content", "") or "")[:8000],
            "novel_premise": novel.get("premise", ""),
            "active_foreshadows": [
                {"id": f.get("id"), "title": f.get("title"), "planted_in": f.get("plantChapterTitle")}
                for f in active_foreshadows
            ],
            "storylines": [{"id": s.get("id"), "name": s.get("title")} for s in storylines],
            "characters": [
                {"id": c.get("id"), "name": c.get("name"), "current_status": c.get("status")}
                for c in characters
            ],
        }, ensure_ascii=False)

        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "systemPrompt": NARRATIVE_SYNC_PROMPT,
                        "userPrompt": user_prompt,
                        "temperature": 0.3,
                        "maxTokens": 4000,
                    },
                ) as resp:
                    if resp.status != 200:
                        raise RuntimeError(f"LLM responded {resp.status}")
                    data = await resp.json()
                    text = data.get("text") or data.get("output", "")
                    ctx["analysis"] = self._parse_analysis(text, chapter)
                    ctx["stepResults"]["narrativeSync"] = {"passed": True}
        except Exception as e:
            logger.error(f"Narrative sync failed: {e}")
            ctx["analysis"] = self._default_result(
                chapter.get("number", 0), chapter.get("title", "")
            )
            ctx["stepResults"]["narrativeSync"] = {"passed": False, "message": str(e)}

        return ctx

    # ========================================================================
    # Step 2-8: 数据处理步骤
    # ========================================================================

    async def _step_save_summary(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        analysis = ctx["analysis"]
        if not analysis.get("summary"):
            ctx["stepResults"]["saveSummary"] = {"passed": False, "message": "No summary"}
            return ctx

        # 保存到后端
        try:
            async with aiohttp.ClientSession() as session:
                url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/knowledge/summaries"
                async with session.post(url, json={
                    "chapterId": ctx["chapter"].get("id"),
                    "chapterNumber": ctx["chapter"].get("number"),
                    "chapterTitle": ctx["chapter"].get("title"),
                    "summary": analysis["summary"],
                }) as resp:
                    if resp.status >= 400:
                        body = await resp.text()
                        raise RuntimeError(f"Backend returned {resp.status}: {body[:200]}")
        except Exception as e:
            logger.warning(f"saveSummary failed: {e}")
            ctx["stepResults"]["saveSummary"] = {"passed": False, "message": str(e)}
            return ctx

        ctx["stepResults"]["saveSummary"] = {"passed": True}
        return ctx

    async def _step_save_triples(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        events = ctx["analysis"].get("events", [])
        if not events:
            ctx["stepResults"]["saveTriples"] = {"passed": True, "message": "No events"}
            return ctx

        saved = 0
        failures = 0
        try:
            async with aiohttp.ClientSession() as session:
                for event in events:
                    if not all([event.get("subject"), event.get("predicate"), event.get("object")]):
                        continue
                    try:
                        url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/knowledge/triples"
                        async with session.post(url, json={
                            "subject": event["subject"],
                            "predicate": event["predicate"],
                            "object": event["object"],
                            "source": "post_chapter_pipeline",
                        }) as resp:
                            if resp.status in (200, 201):
                                saved += 1
                            else:
                                failures += 1
                    except Exception:
                        failures += 1
        except Exception as e:
            logger.warning(f"saveTriples session error: {e}")
            ctx["stepResults"]["saveTriples"] = {"passed": False, "message": str(e)}
            return ctx

        msg = f"Saved {saved}/{len(events)} triples"
        if failures > 0:
            msg += f" ({failures} failed)"
        ctx["stepResults"]["saveTriples"] = {"passed": saved > 0, "message": msg}
        return ctx

    async def _step_process_foreshadows(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        foreshadows = ctx["analysis"].get("foreshadows", [])
        if not foreshadows:
            ctx["stepResults"]["processForeshadows"] = {"passed": True, "message": "No foreshadows"}
            return ctx

        planted = 0
        revealed = 0
        failures = 0
        try:
            active = await self._fetch_active_foreshadows(ctx["novel"]["id"])
            async with aiohttp.ClientSession() as session:
                for item in foreshadows:
                    try:
                        if item.get("status") == "planted":
                            url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/foreshadows"
                            async with session.post(url, json={
                                "title": item.get("title", ""),
                                "description": item.get("description", ""),
                                "severity": item.get("severity", "minor"),
                                "status": "planted",
                                "plantChapterId": ctx["chapter"].get("id"),
                                "plantChapterTitle": ctx["chapter"].get("title"),
                            }) as resp:
                                if resp.status in (200, 201):
                                    planted += 1
                                else:
                                    failures += 1
                        elif item.get("status") == "revealed":
                            # 匹配并闭合
                            match = next(
                                (f for f in active if
                                 item.get("title", "").lower() in f.get("title", "").lower()
                                 or f.get("title", "").lower() in item.get("title", "").lower()),
                                None
                            )
                            if match:
                                url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/foreshadows/{match['id']}"
                                async with session.patch(url, json={
                                    "status": "revealed",
                                    "revealChapterId": ctx["chapter"].get("id"),
                                    "revealChapterTitle": ctx["chapter"].get("title"),
                                }) as resp:
                                    if resp.status in (200, 201):
                                        revealed += 1
                                    else:
                                        failures += 1
                            else:
                                failures += 1
                    except Exception as e:
                        logger.warning(f"processForeshadows item error: {e}")
                        failures += 1
        except Exception as e:
            logger.warning(f"processForeshadows session error: {e}")
            ctx["stepResults"]["processForeshadows"] = {"passed": False, "message": str(e)}
            return ctx

        msg = f"Planted {planted}, revealed {revealed}"
        if failures > 0:
            msg += f" ({failures} failed)"
        ctx["stepResults"]["processForeshadows"] = {
            "passed": (planted + revealed) > 0 or len(foreshadows) == 0,
            "message": msg,
        }
        return ctx

    async def _step_update_storylines(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        updates = ctx["analysis"].get("storylineUpdates", [])
        if not updates:
            ctx["stepResults"]["updateStorylines"] = {"passed": True, "message": "No updates"}
            return ctx

        updated = 0
        failures = 0
        try:
            storylines = await self._fetch_storylines(ctx["novel"]["id"])
            async with aiohttp.ClientSession() as session:
                for update in updates:
                    try:
                        match = next(
                            (s for s in storylines if
                             update.get("storylineName", "").lower() in s.get("title", "").lower()),
                            None
                        )
                        if match:
                            url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/storylines/{match['id']}"
                            new_progress = min(100, (match.get("progress", 0) or 0) + (update.get("progress", 0) or 0))
                            async with session.patch(url, json={"progress": new_progress}) as resp:
                                if resp.status in (200, 201):
                                    updated += 1
                                else:
                                    failures += 1
                        else:
                            failures += 1
                    except Exception as e:
                        logger.warning(f"updateStorylines item error: {e}")
                        failures += 1
        except Exception as e:
            logger.warning(f"updateStorylines session error: {e}")
            ctx["stepResults"]["updateStorylines"] = {"passed": False, "message": str(e)}
            return ctx

        msg = f"Updated {updated}/{len(updates)} storylines"
        if failures > 0:
            msg += f" ({failures} failed)"
        ctx["stepResults"]["updateStorylines"] = {
            "passed": updated > 0, "message": msg
        }
        return ctx

    async def _step_update_characters(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        updates = ctx["analysis"].get("characterUpdates", [])
        if not updates:
            ctx["stepResults"]["updateCharacters"] = {"passed": True, "message": "No updates"}
            return ctx

        updated = 0
        failures = 0
        try:
            characters = await self._fetch_characters(ctx["novel"]["id"])
            async with aiohttp.ClientSession() as session:
                for update in updates:
                    try:
                        match = next(
                            (c for c in characters if
                             update.get("characterName", "").lower() in c.get("name", "").lower()),
                            None
                        )
                        if match and update.get("stateChange"):
                            url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/bible/characters/{match['id']}"
                            arc_update = match.get("arc", "") + f"\n[Ch{ctx['chapter'].get('number')}] {update['stateChange']}"
                            async with session.patch(url, json={
                                "status": "active",
                                "arc": arc_update,
                            }) as resp:
                                if resp.status in (200, 201):
                                    updated += 1
                                else:
                                    failures += 1
                        else:
                            failures += 1
                    except Exception as e:
                        logger.warning(f"updateCharacters item error: {e}")
                        failures += 1
        except Exception as e:
            logger.warning(f"updateCharacters session error: {e}")
            ctx["stepResults"]["updateCharacters"] = {"passed": False, "message": str(e)}
            return ctx

        msg = f"Updated {updated}/{len(updates)} characters"
        if failures > 0:
            msg += f" ({failures} failed)"
        ctx["stepResults"]["updateCharacters"] = {
            "passed": updated > 0, "message": msg
        }
        return ctx

    async def _step_save_causal_edges(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        edges = ctx["analysis"].get("causalEdges", [])
        if not edges:
            ctx["stepResults"]["saveCausalEdges"] = {"passed": True, "message": "No causal edges"}
            return ctx

        saved = 0
        failures = 0
        try:
            async with aiohttp.ClientSession() as session:
                for edge in edges:
                    if not edge.get("sourceEvent") or not edge.get("targetEvent"):
                        continue
                    try:
                        url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/knowledge/triples"
                        async with session.post(url, json={
                            "subject": edge["sourceEvent"],
                            "predicate": f"[因果:{edge.get('relation', '触发')}]",
                            "object": edge["targetEvent"],
                            "source": "post_chapter_pipeline:causal",
                        }) as resp:
                            if resp.status in (200, 201):
                                saved += 1
                            else:
                                failures += 1
                    except Exception:
                        failures += 1
        except Exception as e:
            logger.warning(f"saveCausalEdges session error: {e}")
            ctx["stepResults"]["saveCausalEdges"] = {"passed": False, "message": str(e)}
            return ctx

        msg = f"Saved {saved}/{len(edges)} causal edges"
        if failures > 0:
            msg += f" ({failures} failed)"
        ctx["stepResults"]["saveCausalEdges"] = {
            "passed": saved > 0, "message": msg
        }
        return ctx

    async def _step_bridge_context(self, ctx: Dict[str, Any]) -> Dict[str, Any]:
        # 确保摘要已保存（桥接上下文）
        if ctx["analysis"].get("summary"):
            try:
                async with aiohttp.ClientSession() as session:
                    url = f"{BACKEND_BASE_URL}/novels/{ctx['novel']['id']}/knowledge/summaries"
                    async with session.post(url, json={
                        "chapterId": ctx["chapter"].get("id"),
                        "chapterNumber": ctx["chapter"].get("number"),
                        "chapterTitle": ctx["chapter"].get("title"),
                        "summary": ctx["analysis"]["summary"],
                    }) as resp:
                        if resp.status >= 400:
                            body = await resp.text()
                            raise RuntimeError(f"Backend returned {resp.status}: {body[:200]}")
            except Exception as e:
                logger.warning(f"bridgeContext failed: {e}")
                ctx["stepResults"]["bridgeContext"] = {"passed": False, "message": str(e)}
                return ctx

        ctx["stepResults"]["bridgeContext"] = {"passed": True}
        return ctx

    # ========================================================================
    # 数据获取辅助
    # ========================================================================

    async def _fetch_active_foreshadows(self, novel_id: str) -> List[Dict[str, Any]]:
        try:
            async with aiohttp.ClientSession() as session:
                url = f"{BACKEND_BASE_URL}/novels/{novel_id}/foreshadows?status=planted"
                async with session.get(url) as resp:
                    if resp.status == 200:
                        data = await resp.json()
                        items = data if isinstance(data, list) else data.get("data", [])
                        return items
                    else:
                        logger.warning(f"fetch_active_foreshadows: backend returned {resp.status}")
        except aiohttp.ClientError as e:
            logger.warning(f"fetch_active_foreshadows connection error: {e}")
        except Exception as e:
            logger.warning(f"fetch_active_foreshadows unexpected error: {e}")
        return []

    async def _fetch_storylines(self, novel_id: str) -> List[Dict[str, Any]]:
        try:
            async with aiohttp.ClientSession() as session:
                url = f"{BACKEND_BASE_URL}/novels/{novel_id}/storylines"
                async with session.get(url) as resp:
                    if resp.status == 200:
                        data = await resp.json()
                        return data if isinstance(data, list) else data.get("data", [])
                    else:
                        logger.warning(f"fetch_storylines: backend returned {resp.status}")
        except aiohttp.ClientError as e:
            logger.warning(f"fetch_storylines connection error: {e}")
        except Exception as e:
            logger.warning(f"fetch_storylines unexpected error: {e}")
        return []

    async def _fetch_characters(self, novel_id: str) -> List[Dict[str, Any]]:
        try:
            async with aiohttp.ClientSession() as session:
                url = f"{BACKEND_BASE_URL}/novels/{novel_id}/bible/characters"
                async with session.get(url) as resp:
                    if resp.status == 200:
                        data = await resp.json()
                        return data if isinstance(data, list) else data.get("data", [])
                    else:
                        logger.warning(f"fetch_characters: backend returned {resp.status}")
        except aiohttp.ClientError as e:
            logger.warning(f"fetch_characters connection error: {e}")
        except Exception as e:
            logger.warning(f"fetch_characters unexpected error: {e}")
        return []

    # ========================================================================
    # 解析辅助
    # ========================================================================

    def _parse_analysis(self, raw: str, chapter: Dict[str, Any]) -> Dict[str, Any]:
        """解析 LLM 返回的 JSON"""
        try:
            match = re.search(r'\{[\s\S]*\}', raw)
            if match:
                parsed = json.loads(match.group(0))
                return {
                    "summary": parsed.get("summary", ""),
                    "events": parsed.get("events", []) if isinstance(parsed.get("events"), list) else [],
                    "foreshadows": parsed.get("foreshadows", []) if isinstance(parsed.get("foreshadows"), list) else [],
                    "storylineUpdates": parsed.get("storylineUpdates", []) if isinstance(parsed.get("storylineUpdates"), list) else [],
                    "tensionScore": parsed.get("tensionScore", 50) if isinstance(parsed.get("tensionScore"), (int, float)) else 50,
                    "characterUpdates": parsed.get("characterUpdates", []) if isinstance(parsed.get("characterUpdates"), list) else [],
                    "causalEdges": parsed.get("causalEdges", []) if isinstance(parsed.get("causalEdges"), list) else [],
                    "stepResults": {},
                }
        except (json.JSONDecodeError, KeyError) as e:
            logger.warning(f"Failed to parse LLM JSON: {e}")

        return self._default_result(chapter.get("number", 0), chapter.get("title", ""))

    def _default_result(self, chapter_number: int, chapter_title: str) -> Dict[str, Any]:
        return {
            "summary": f"第{chapter_number}章：{chapter_title}",
            "events": [],
            "foreshadows": [],
            "storylineUpdates": [],
            "tensionScore": 50,
            "characterUpdates": [],
            "causalEdges": [],
            "stepResults": {},
        }
