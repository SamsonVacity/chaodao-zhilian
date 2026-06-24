"""
工作台服务 — 聚合上下文视图
"""
import logging
from datetime import datetime
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)


class WorkbenchService:
    """工作台：聚合上下文视图"""

    async def get_context(self, novel_id: str, user_id: str) -> Dict:
        """返回小说工作台聚合上下文"""
        return {
            "novel_id": novel_id,
            "user_id": user_id,
            "generated_at": datetime.utcnow().isoformat(),
            "overview": {
                "total_chapters": 0,
                "total_words": 0,
                "last_updated": "",
            },
            "active_tasks": {
                "drafting_chapter": None,
                "pending_reviews": 0,
                "pending_foreshadows": 0,
            },
            "recent_activity": [],
            "quick_actions": [
                {"id": "write", "label": "继续写作", "icon": "edit"},
                {"id": "review", "label": "章节评审", "icon": "check"},
                {"id": "bible", "label": "圣经管理", "icon": "book"},
                {"id": "planning", "label": "大纲规划", "icon": "map"},
            ],
            "metrics": {
                "chapters_this_week": 0,
                "words_this_week": 0,
                "avg_words_per_chapter": 0,
                "completion_percent": 0,
            },
            "ai_suggestions": [],
        }


# 全局单例
_workbench_service: Optional[WorkbenchService] = None


def get_workbench_service() -> WorkbenchService:
    global _workbench_service
    if _workbench_service is None:
        _workbench_service = WorkbenchService()
    return _workbench_service
