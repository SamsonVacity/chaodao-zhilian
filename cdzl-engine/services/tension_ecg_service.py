"""
张力心电图服务 (P1)
- 单章张力评分（LLM）
- 跨章节张力曲线
- 张力异常检测（连续下降/平坦期/剧烈波动）
- 张力统计 + 趋势分析

迁移自 cdzl-plotpilot: src/modules/autopilot/tension-cardiogram.service.ts
"""
import json
import logging
from typing import List, Optional, Dict, Any

from services.llm_service import llm_service

logger = logging.getLogger(__name__)

# ==================== LLM Prompt ====================

TENSION_SYSTEM_PROMPT = """你是一位专业的文学评论家。请评估以下小说章节的张力水平。

张力评估维度：
1. 冲突强度：角色间的冲突有多激烈（0-100）
2. 悬念程度：未解之谜和期待感（0-100）
3. 情感冲击：情感起伏和共鸣（0-100）
4. 节奏感：叙事节奏的紧凑程度（0-100）
5. 转折/惊喜：情节转折的意外性（0-100）

只返回 JSON：
{
  "conflictIntensity": 70,
  "suspenseLevel": 65,
  "emotionalImpact": 80,
  "pacing": 60,
  "twistSurprise": 30,
  "overallScore": 65,
  "analysis": "简要分析（中文 1-2 句）"
}"""


class TensionPoint:
    """张力数据点"""
    def __init__(
        self,
        chapterNumber: int = 0,
        chapterTitle: str = "",
        score: int = 50,
        conflictIntensity: int = 50,
        suspenseLevel: int = 50,
        emotionalImpact: int = 50,
        pacing: int = 50,
        twistSurprise: int = 0,
        analysis: str = "",
    ):
        self.chapterNumber = chapterNumber
        self.chapterTitle = chapterTitle
        self.score = score
        self.conflictIntensity = conflictIntensity
        self.suspenseLevel = suspenseLevel
        self.emotionalImpact = emotionalImpact
        self.pacing = pacing
        self.twistSurprise = twistSurprise
        self.analysis = analysis

    def to_dict(self) -> dict:
        return {
            "chapterNumber": self.chapterNumber,
            "chapterTitle": self.chapterTitle,
            "score": self.score,
            "conflictIntensity": self.conflictIntensity,
            "suspenseLevel": self.suspenseLevel,
            "emotionalImpact": self.emotionalImpact,
            "pacing": self.pacing,
            "twistSurprise": self.twistSurprise,
            "analysis": self.analysis,
        }


class TensionAnomaly:
    """张力异常"""
    def __init__(
        self,
        chapterNumber: int = 0,
        type: str = "decline",
        severity: str = "warning",
        message: str = "",
    ):
        self.chapterNumber = chapterNumber
        self.type = type
        self.severity = severity
        self.message = message

    def to_dict(self) -> dict:
        return {
            "chapterNumber": self.chapterNumber,
            "type": self.type,
            "severity": self.severity,
            "message": self.message,
        }


class TensionECGService:
    """张力心电图服务 — 单章评分 + 跨章曲线 + 异常检测"""

    # ==================== 公开方法 ====================

    async def calculate_tension(
        self,
        content: str,
        title: str = "",
        chapter_number: int = 0,
        model: Optional[str] = None,
    ) -> TensionPoint:
        """计算单章张力评分

        Args:
            content: 章节文本
            title: 章节标题
            chapter_number: 章节编号
        """
        if not content or not content.strip():
            return TensionPoint(chapterNumber=chapter_number, chapterTitle=title, score=50)

        try:
            user_prompt = json.dumps({
                "chapter_title": title,
                "chapter_number": chapter_number,
                "content": content[:6000],
            }, ensure_ascii=False)

            result = await llm_service.generate(
                prompt_node_key="tension_ecg.calculate",
                input_params={
                    "systemPrompt": TENSION_SYSTEM_PROMPT,
                    "userPrompt": user_prompt,
                    "temperature": 0.2,
                    "maxTokens": 500,
                    "responseFormat": {"type": "json_object"},
                },
                model=model,
                response_format={"type": "json_object"},
            )

            parsed = json.loads(result["text"])
            score = max(0, min(100, round(parsed.get("overallScore", 50))))

            return TensionPoint(
                chapterNumber=chapter_number,
                chapterTitle=title,
                score=score,
                conflictIntensity=parsed.get("conflictIntensity", 50),
                suspenseLevel=parsed.get("suspenseLevel", 50),
                emotionalImpact=parsed.get("emotionalImpact", 50),
                pacing=parsed.get("pacing", 50),
                twistSurprise=parsed.get("twistSurprise", 0),
                analysis=parsed.get("analysis", ""),
            )
        except Exception as e:
            logger.warning(f"Tension calculation failed for chapter {chapter_number}: {e}")

        return TensionPoint(chapterNumber=chapter_number, chapterTitle=title, score=50)

    def detect_anomalies(self, tension_points: List[TensionPoint]) -> List[TensionAnomaly]:
        """检测张力异常

        检测类型：
        - decline: 连续 N 章张力下降
        - flatline: 连续 N 章张力过低 (<30)
        - volatility: 相邻两章波动过大 (>40)
        """
        if len(tension_points) < 3:
            return []

        anomalies: List[TensionAnomaly] = []
        scores = [p.score for p in tension_points]

        # 检测连续下降
        consecutive_decline = 0
        for i in range(1, len(scores)):
            if scores[i] < scores[i - 1] - 5:
                consecutive_decline += 1
            else:
                consecutive_decline = 0

            if consecutive_decline >= 3:
                start_ch = tension_points[i - consecutive_decline].chapterNumber
                end_ch = tension_points[i].chapterNumber
                sev = "critical" if consecutive_decline >= 5 else "warning"
                anomalies.append(TensionAnomaly(
                    chapterNumber=tension_points[i].chapterNumber,
                    type="decline",
                    severity=sev,
                    message=f"连续 {consecutive_decline} 章张力下降（{start_ch}-{end_ch}），建议增加冲突或转折",
                ))

        # 检测平坦期
        flatline_count = 0
        for i, p in enumerate(tension_points):
            if p.score < 30:
                flatline_count += 1
            else:
                flatline_count = 0
            if flatline_count >= 3:
                anomalies.append(TensionAnomaly(
                    chapterNumber=p.chapterNumber,
                    type="flatline",
                    severity="warning",
                    message=f"第 {p.chapterNumber} 章开始连续 {flatline_count} 章张力过低（<30），建议增加戏剧冲突",
                ))

        # 检测剧烈波动
        for i in range(1, len(scores)):
            diff = abs(scores[i] - scores[i - 1])
            if diff > 40:
                anomalies.append(TensionAnomaly(
                    chapterNumber=tension_points[i].chapterNumber,
                    type="volatility",
                    severity="warning",
                    message=f"第 {tension_points[i].chapterNumber} 章张力波动过大（{scores[i - 1]} → {scores[i]}），节奏可能不协调",
                ))

        return anomalies

    def get_stats(self, tension_points: List[TensionPoint]) -> dict:
        """获取张力统计

        Returns:
            {average, max, min, trend, chapters, anomalies}
        """
        anomalies = self.detect_anomalies(tension_points)

        if not tension_points:
            return {
                "average": 0,
                "max": 0,
                "min": 0,
                "trend": "stable",
                "chapters": [],
                "anomalies": [a.to_dict() for a in anomalies],
            }

        scores = [p.score for p in tension_points]
        average = round(sum(scores) / len(scores))
        max_score = max(scores)
        min_score = min(scores)

        # 趋势判断（比较前 1/3 和后 1/3 的平均值）
        trend = "stable"
        if len(scores) >= 4:
            third = max(1, len(scores) // 3)
            first_avg = sum(scores[:third]) / third
            last_avg = sum(scores[-third:]) / third
            if last_avg > first_avg + 5:
                trend = "rising"
            elif last_avg < first_avg - 5:
                trend = "falling"

        return {
            "average": average,
            "max": max_score,
            "min": min_score,
            "trend": trend,
            "chapters": [p.to_dict() for p in tension_points],
            "anomalies": [a.to_dict() for a in anomalies],
        }

    async def get_full_ecg(
        self,
        chapters: List[dict],
        model: Optional[str] = None,
    ) -> dict:
        """获取完整张力心电图

        Args:
            chapters: 章节列表 [{number, title, content, tensionScore}]

        流程：
        1. 对无 tensionScore 的章节用 LLM 评分
        2. 对已有分数的章节直接使用
        3. 汇总统计 + 异常检测
        """
        points: List[TensionPoint] = []

        for ch in chapters:
            content = ch.get("content") or ""
            existing_score = ch.get("tensionScore")

            if existing_score is not None and not content.strip():
                # 已有分数且内容未变化，直接使用
                points.append(TensionPoint(
                    chapterNumber=ch.get("number", 0),
                    chapterTitle=ch.get("title", ""),
                    score=existing_score,
                ))
            elif content.strip():
                # 需要计算或重新计算
                point = await self.calculate_tension(
                    content=content,
                    title=ch.get("title", ""),
                    chapter_number=ch.get("number", 0),
                    model=model,
                )
                points.append(point)
            else:
                points.append(TensionPoint(
                    chapterNumber=ch.get("number", 0),
                    chapterTitle=ch.get("title", ""),
                    score=50,
                ))

        return self.get_stats(points)


# 全局单例
tension_ecg_service = TensionECGService()
