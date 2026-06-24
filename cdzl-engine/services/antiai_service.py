"""
AI 防御服务 — 正则扫描检测 AI 生成痕迹 + 白名单排除 + 多维度统计
"""
import json
import logging
import re
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class AntiAiService:
    """AI 防御：正则规则扫描、白名单、统计"""

    # 内置全局规则
    GLOBAL_RULES = [
        {
            "id": "global-001",
            "pattern": r"综上所述[,，]",
            "severity": "high",
            "category": "structure",
            "description": "AI 常用总结过渡词",
            "is_active": True,
        },
        {
            "id": "global-002",
            "pattern": r"值得注意的是[,，]",
            "severity": "medium",
            "category": "cliche",
            "description": "AI 常用陈词滥调",
            "is_active": True,
        },
        {
            "id": "global-003",
            "pattern": r"此外[,，].*也",
            "severity": "low",
            "category": "structure",
            "description": "AI 典型连接结构",
            "is_active": True,
        },
        {
            "id": "global-004",
            "pattern": r"(不仅|不但).*(而且|还|更)",
            "severity": "low",
            "category": "cliche",
            "description": "AI 常用递进句式",
            "is_active": True,
        },
        {
            "id": "global-005",
            "pattern": r"总而言之[,，]",
            "severity": "high",
            "category": "structure",
            "description": "AI 常用总结句式",
            "is_active": True,
        },
        {
            "id": "global-006",
            "pattern": r"(他|她)的(眼中|目光)闪[过烁]",
            "severity": "medium",
            "category": "voice",
            "description": "AI 常见人物描写",
            "is_active": True,
        },
        {
            "id": "global-007",
            "pattern": r"心中涌起一[股阵]",
            "severity": "medium",
            "category": "voice",
            "description": "AI 常见情感描写",
            "is_active": True,
        },
        {
            "id": "global-008",
            "pattern": r"在这一刻[,，]",
            "severity": "low",
            "category": "behavior",
            "description": "AI 常用时间标记",
            "is_active": True,
        },
    ]

    def __init__(self):
        self._rules: Dict[str, Dict] = {}          # rule_id -> rule
        self._whitelist: Dict[str, List[Dict]] = {} # novel_id -> entries
        self._scans: Dict[str, List[Dict]] = {}     # novel_id -> scan results
        self._scan_id_counter = 0

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────────────── Rules CRUD ───────────────────

    async def list_rules(self, novel_id: str, user_id: str,
                          category: str = "", active_only: bool = True) -> List[Dict]:
        """列出规则：用户规则 + 全局规则"""
        user_rules = [
            r for r in self._rules.values()
            if r.get("novel_id") == novel_id
        ]
        all_rules = user_rules + self.GLOBAL_RULES
        if active_only:
            all_rules = [r for r in all_rules if r.get("is_active", True)]
        if category:
            all_rules = [r for r in all_rules if r.get("category") == category]
        return all_rules

    async def create_rule(self, novel_id: str, data: Dict, user_id: str) -> Dict:
        """创建规则（需验证正则）"""
        try:
            re.compile(data["pattern"])
        except re.error as e:
            return {"error": f"Invalid regex pattern: {e}"}

        rid = self._uid()
        rule = {
            "id": rid,
            "novel_id": novel_id,
            "user_id": user_id,
            "pattern": data["pattern"],
            "severity": data.get("severity", "low"),
            "category": data.get("category", "cliche"),
            "description": data.get("description", ""),
            "replacement_hint": data.get("replacement_hint", ""),
            "is_active": data.get("is_active", True),
            "created_at": self._now(),
            "updated_at": self._now(),
        }
        self._rules[rid] = rule
        return rule

    async def update_rule(self, novel_id: str, rule_id: str, data: Dict, user_id: str) -> Optional[Dict]:
        """更新规则（全局规则不可修改）"""
        # 检查是否为全局规则
        if rule_id.startswith("global-"):
            return {"error": "Cannot modify global rules"}
        rule = self._rules.get(rule_id)
        if not rule or rule.get("novel_id") != novel_id:
            return None
        for key in ("pattern", "severity", "category", "description", "replacement_hint", "is_active"):
            if key in data:
                rule[key] = data[key]
        if "pattern" in data:
            try:
                re.compile(data["pattern"])
            except re.error as e:
                return {"error": f"Invalid regex pattern: {e}"}
        rule["updated_at"] = self._now()
        self._rules[rule_id] = rule
        return rule

    async def delete_rule(self, novel_id: str, rule_id: str, user_id: str) -> bool:
        if rule_id.startswith("global-"):
            return False
        if rule_id in self._rules:
            del self._rules[rule_id]
            return True
        return False

    # ─────────────────── Whitelist ───────────────────

    async def list_whitelist(self, novel_id: str, user_id: str) -> List[Dict]:
        return self._whitelist.get(novel_id, [])

    async def add_whitelist(self, novel_id: str, data: Dict, user_id: str) -> Dict:
        entry = {
            "id": self._uid(),
            "novel_id": novel_id,
            "user_id": user_id,
            "pattern": data["pattern"],
            "reason": data.get("reason", ""),
            "scope": data.get("scope", "global"),
            "scope_value": data.get("scope_value", ""),
            "created_at": self._now(),
        }
        if novel_id not in self._whitelist:
            self._whitelist[novel_id] = []
        self._whitelist[novel_id].append(entry)
        return entry

    async def remove_whitelist(self, novel_id: str, entry_id: str, user_id: str) -> bool:
        entries = self._whitelist.get(novel_id, [])
        self._whitelist[novel_id] = [e for e in entries if e["id"] != entry_id]
        return True

    # ─────────────────── Scan ───────────────────

    async def scan(self, novel_id: str, data: Dict, user_id: str) -> Dict:
        """扫描内容中的 AI 痕迹"""
        content = data.get("content", "")
        chapter_number = data.get("chapter_number", 0)

        # 收集规则（用户规则 + 全局规则）
        user_rules = [r for r in self._rules.values() if r.get("novel_id") == novel_id]
        all_rules = user_rules + self.GLOBAL_RULES
        active_rules = [r for r in all_rules if r.get("is_active", True)]

        # 编译白名单正则
        whitelist_entries = self._whitelist.get(novel_id, [])
        whitelist_patterns = []
        for w in whitelist_entries:
            try:
                whitelist_patterns.append(re.compile(w["pattern"]))
            except re.error:
                pass

        results = []
        by_severity = {"low": 0, "medium": 0, "high": 0, "critical": 0}

        for rule in active_rules:
            try:
                compiled = re.compile(rule["pattern"])
            except re.error:
                continue

            for match in compiled.finditer(content):
                matched_text = match.group(0)
                # 白名单检查
                whitelisted = any(wp.search(matched_text) for wp in whitelist_patterns)
                if whitelisted:
                    continue

                result = {
                    "id": self._uid(),
                    "novel_id": novel_id,
                    "user_id": user_id,
                    "chapter_number": chapter_number,
                    "rule_id": rule.get("id", ""),
                    "matched_text": matched_text,
                    "position": match.start(),
                    "severity": rule.get("severity", "low"),
                    "category": rule.get("category", ""),
                    "description": rule.get("description", ""),
                    "replacement_hint": rule.get("replacement_hint", ""),
                    "handled": 0,  # 0=pending, 1=resolved, 2=whitelisted
                    "created_at": self._now(),
                }
                results.append(result)
                by_severity[rule.get("severity", "low")] += 1

        # 保存扫描结果
        if novel_id not in self._scans:
            self._scans[novel_id] = []
        self._scans[novel_id].extend(results)

        return {
            "novel_id": novel_id,
            "chapter_number": chapter_number,
            "total_matches": len(results),
            "by_severity": by_severity,
            "results": results,
        }

    async def get_scan_results(self, novel_id: str, user_id: str,
                                chapter_number: Optional[int] = None) -> List[Dict]:
        results = self._scans.get(novel_id, [])
        if chapter_number is not None:
            results = [r for r in results if r["chapter_number"] == chapter_number]
        return results

    # ─────────────────── Statistics ───────────────────

    async def get_statistics(self, novel_id: str, user_id: str) -> Dict:
        results = self._scans.get(novel_id, [])
        by_severity = {"low": 0, "medium": 0, "high": 0, "critical": 0}
        by_handled = {"pending": 0, "resolved": 0, "whitelisted": 0}
        by_chapter: Dict[int, Dict] = {}

        for r in results:
            sev = r.get("severity", "low")
            by_severity[sev] = by_severity.get(sev, 0) + 1

            handled_map = {0: "pending", 1: "resolved", 2: "whitelisted"}
            h = handled_map.get(r.get("handled", 0), "pending")
            by_handled[h] += 1

            ch = r.get("chapter_number", 0)
            if ch not in by_chapter:
                by_chapter[ch] = {"total": 0, "low": 0, "medium": 0, "high": 0, "critical": 0}
            by_chapter[ch]["total"] += 1
            by_chapter[ch][sev] = by_chapter[ch].get(sev, 0) + 1

        return {
            "novel_id": novel_id,
            "total_scans": len(results),
            "by_severity": by_severity,
            "by_handled": by_handled,
            "by_chapter": by_chapter,
        }


# 全局单例
_antiai_service: Optional[AntiAiService] = None


def get_antiai_service() -> AntiAiService:
    global _antiai_service
    if _antiai_service is None:
        _antiai_service = AntiAiService()
    return _antiai_service
