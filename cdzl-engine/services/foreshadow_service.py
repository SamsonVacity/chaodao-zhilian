"""
伏笔系统服务 (P1)
- 伏笔注册表管理
- 自动检测新伏笔（LLM）
- 自动检测伏笔揭示（LLM）
- 伏笔自动闭合
- 伏笔健康检查 + 统计
- 伏笔揭示时机规划

迁移自 cdzl-plotpilot: src/modules/planning/planning.service.ts (伏笔相关方法)
"""
import json
import logging
from typing import List, Optional, Dict, Any

from services.llm_service import llm_service

logger = logging.getLogger(__name__)

# ==================== LLM Prompts ====================

FORESHADOW_DETECT_SYSTEM = """检测小说章节中是否埋设了新伏笔。

伏笔类型：人物身世伏笔、事件预兆伏笔、物品/道具伏笔、关系伏笔、世界秘密伏笔

只返回 JSON 数组：
[
  {
    "title": "伏笔名称",
    "description": "伏笔描述",
    "severity": "minor|moderate|major|critical"
  }
]"""

FORESHADOW_REVEAL_SYSTEM = """你是一位伏笔分析专家。请检查章节中是否揭示了以下活跃伏笔。

只返回 JSON 数组：
[
  {
    "foreshadowTitle": "伏笔标题",
    "revealed": true,
    "confidence": 0.9,
    "evidence": "揭示证据"
  }
]"""

STALE_CHAPTER_THRESHOLD = 10


class ForeshadowService:
    """伏笔系统服务 — 注册表 + 检测 + 闭合 + 健康检查"""

    # ==================== 公开方法 ====================

    async def detect_new_foreshadows(
        self,
        content: str,
        chapter_id: str = "",
        chapter_title: str = "",
        model: Optional[str] = None,
    ) -> List[dict]:
        """从新章节内容中检测新伏笔

        Returns:
            [{title, description, severity, plantChapterId, plantChapterTitle}]
        """
        if not content or not content.strip():
            return []

        try:
            result = await llm_service.generate(
                prompt_node_key="foreshadow.detect_new",
                input_params={
                    "systemPrompt": FORESHADOW_DETECT_SYSTEM,
                    "userPrompt": content[:5000],
                    "temperature": 0.3,
                    "maxTokens": 1000,
                    "responseFormat": {"type": "json_object"},
                },
                model=model,
                response_format={"type": "json_object"},
            )
            parsed = json.loads(result["text"])

            new_foreshadows = []
            if isinstance(parsed, list):
                for item in parsed:
                    if not item.get("title"):
                        continue
                    new_foreshadows.append({
                        "title": item["title"],
                        "description": item.get("description", ""),
                        "severity": item.get("severity", "minor"),
                        "plantChapterId": chapter_id,
                        "plantChapterTitle": chapter_title,
                        "status": "planted",
                    })

            logger.info(f"Detected {len(new_foreshadows)} new foreshadows in chapter {chapter_title}")
            return new_foreshadows
        except Exception as e:
            logger.warning(f"New foreshadow detection failed: {e}")
            return []

    async def detect_foreshadow_reveals(
        self,
        content: str,
        active_foreshadows: List[dict],
        model: Optional[str] = None,
    ) -> List[dict]:
        """检测新章节中是否有伏笔揭示

        Args:
            content: 章节文本
            active_foreshadows: 活跃伏笔列表 [{id, title, description}]

        Returns:
            [{foreshadowId, foreshadowTitle, confidence, evidence}]
        """
        if not content or not content.strip() or not active_foreshadows:
            return []

        try:
            user_prompt = json.dumps({
                "chapter_content": content[:5000],
                "active_foreshadows": [
                    {"id": f.get("id"), "title": f.get("title"), "description": f.get("description")}
                    for f in active_foreshadows
                ],
            }, ensure_ascii=False)

            result = await llm_service.generate(
                prompt_node_key="foreshadow.detect_reveal",
                input_params={
                    "systemPrompt": FORESHADOW_REVEAL_SYSTEM,
                    "userPrompt": user_prompt,
                    "temperature": 0.2,
                    "maxTokens": 1000,
                    "responseFormat": {"type": "json_object"},
                },
                model=model,
                response_format={"type": "json_object"},
            )
            parsed = json.loads(result["text"])

            reveals = []
            if isinstance(parsed, list):
                for item in parsed:
                    if not item.get("revealed"):
                        continue
                    # 匹配活跃伏笔
                    match_title = (item.get("foreshadowTitle") or "").lower()
                    for f in active_foreshadows:
                        if match_title in (f.get("title") or "").lower():
                            reveals.append({
                                "foreshadowId": f.get("id"),
                                "foreshadowTitle": f.get("title"),
                                "confidence": item.get("confidence", 0.5),
                                "evidence": item.get("evidence", ""),
                            })
                            break

            return reveals
        except Exception as e:
            logger.warning(f"Foreshadow reveal detection failed: {e}")
            return []

    def health_check(
        self,
        all_foreshadows: List[dict],
        current_chapter: int = 0,
    ) -> dict:
        """伏笔健康检查

        Returns:
            {total, active, revealed, abandoned, staleCount, warnings}
        """
        active = [f for f in all_foreshadows if f.get("status") == "planted"]
        revealed = [f for f in all_foreshadows if f.get("status") == "revealed"]
        abandoned = [f for f in all_foreshadows if f.get("status") == "abandoned"]

        warnings = []
        stale_count = 0

        for f in active:
            plant_chapter_num = int(f.get("plantChapterId") or 0)
            chapters_ago = current_chapter - plant_chapter_num
            if chapters_ago > STALE_CHAPTER_THRESHOLD:
                stale_count += 1
                warnings.append(
                    f"伏笔\"{f.get('title', '')}\"已埋设 {chapters_ago} 章未闭合，考虑安排揭示"
                )

        return {
            "total": len(all_foreshadows),
            "active": len(active),
            "revealed": len(revealed),
            "abandoned": len(abandoned),
            "staleCount": stale_count,
            "warnings": warnings,
        }

    def get_stats(
        self,
        all_foreshadows: List[dict],
        chapter_map: Optional[Dict[str, int]] = None,
    ) -> dict:
        """获取伏笔统计

        Args:
            all_foreshadows: 所有伏笔列表
            chapter_map: {chapter_id: chapter_number} 映射（用于计算平均闭合章节数）

        Returns:
            {bySeverity, byStatus, avgChaptersToReveal, closureRate}
        """
        by_severity = {"minor": 0, "moderate": 0, "major": 0, "critical": 0}
        by_status = {"planted": 0, "revealed": 0, "abandoned": 0}

        for f in all_foreshadows:
            sev = f.get("severity", "minor")
            if sev in by_severity:
                by_severity[sev] += 1
            st = f.get("status", "planted")
            if st in by_status:
                by_status[st] += 1

        # 平均闭合章节数
        avg_chapters = 0
        if chapter_map:
            revealed_fs = [
                f for f in all_foreshadows
                if f.get("status") == "revealed" and f.get("revealChapterId")
            ]
            if revealed_fs:
                total = 0
                count = 0
                for f in revealed_fs:
                    plant_num = chapter_map.get(f.get("plantChapterId") or "", 0)
                    reveal_num = chapter_map.get(f.get("revealChapterId") or "", 0)
                    if plant_num > 0 and reveal_num > 0:
                        total += reveal_num - plant_num
                        count += 1
                if count > 0:
                    avg_chapters = round(total / count, 1)

        # 闭合率
        planted = by_status["planted"]
        closed = by_status["revealed"]
        closure_rate = round((closed / (planted + closed)) * 100) if (planted + closed) > 0 else 0

        return {
            "bySeverity": by_severity,
            "byStatus": by_status,
            "avgChaptersToReveal": avg_chapters,
            "closureRate": closure_rate,
        }

    def payoff_scheduling(
        self,
        active_foreshadows: List[dict],
        current_chapter: int = 0,
    ) -> dict:
        """伏笔揭示时机规划

        Args:
            active_foreshadows: 活跃伏笔列表
            current_chapter: 当前章节编号

        Returns:
            {currentChapter, activeCount, schedule[]}
        """
        schedule = []
        for f in active_foreshadows:
            plant_chapter = int(f.get("plantChapterId") or current_chapter)
            expected_reveal = f.get("expectedRevealAfter", 5)
            ideal_chapter = plant_chapter + expected_reveal

            if ideal_chapter <= current_chapter:
                urgency = "overdue"
                approach = "立即安排揭示"
            elif ideal_chapter <= current_chapter + 2:
                urgency = "urgent"
                approach = "在接下来2章内揭示"
            elif ideal_chapter <= current_chapter + 5:
                urgency = "planned"
                approach = f"在第{ideal_chapter}章左右揭示"
            else:
                urgency = "distant"
                approach = "可适当延后"

            schedule.append({
                "foreshadowId": f.get("id", ""),
                "foreshadowTitle": f.get("title", ""),
                "severity": f.get("severity", "minor"),
                "plantedChapter": plant_chapter,
                "idealRevealChapter": ideal_chapter,
                "urgency": urgency,
                "suggestedApproach": approach,
            })

        # 按紧迫度排序
        order_map = {"overdue": 0, "urgent": 1, "planned": 2, "distant": 3}
        schedule.sort(key=lambda x: order_map.get(x["urgency"], 4))

        return {
            "currentChapter": current_chapter,
            "activeCount": len(active_foreshadows),
            "schedule": schedule,
        }


# 全局单例
foreshadow_service = ForeshadowService()
