"""MemoryOrchestratorImpl — 记忆编排实现

通过 HTTP 调用 NestJS 后端的记忆模块进行 CRUD 操作。
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional


class MemoryOrchestratorImpl:
    """记忆编排器——封装后端 HTTP 调用"""

    BACKEND_URL = "http://127.0.0.1:18002"

    async def store_atom(self, novel_id: str, entity_id: str, entity_type: str,
                         chapter_number: int, content: str, kind: str = "fact",
                         importance: float = 0.5) -> Dict:
        """存储一条记忆原子"""
        import aiohttp
        async with aiohttp.ClientSession() as session:
            url = f"{self.BACKEND_URL}/api/v1/plot/novels/{novel_id}/memory/atoms"
            payload = {
                "entityId": entity_id,
                "entityType": entity_type,
                "chapterNumber": chapter_number,
                "content": content,
                "kind": kind,
                "importance": importance,
            }
            async with session.post(url, json=payload) as resp:
                return await resp.json() if resp.status in (200, 201) else {"error": resp.status}

    async def get_atoms(self, novel_id: str, entity_id: str = None,
                        chapter_number: int = None, kind: str = None) -> List[Dict]:
        """查询记忆原子"""
        import aiohttp
        async with aiohttp.ClientSession() as session:
            params = {}
            if entity_id:
                params["entityId"] = entity_id
            if chapter_number:
                params["chapter"] = chapter_number
            if kind:
                params["kind"] = kind
            url = f"{self.BACKEND_URL}/api/v1/plot/novels/{novel_id}/memory/atoms"
            async with session.get(url, params=params) as resp:
                data = await resp.json() if resp.status == 200 else {}
                return data.get("data", []) if isinstance(data, dict) else []

    async def build_projection(self, novel_id: str, character_id: str,
                               chapter_number: int) -> Dict:
        """构建角色投射"""
        import aiohttp
        async with aiohttp.ClientSession() as session:
            url = f"{self.BACKEND_URL}/api/v1/plot/novels/{novel_id}/memory/projection/{character_id}"
            params = {"chapter": chapter_number}
            async with session.get(url, params=params) as resp:
                return await resp.json() if resp.status == 200 else {}

    async def compile_context(self, novel_id: str, chapter_number: int,
                              character_ids: List[str] = None) -> Dict:
        """编译上下文"""
        import aiohttp
        async with aiohttp.ClientSession() as session:
            url = f"{self.BACKEND_URL}/api/v1/plot/novels/{novel_id}/memory/context/compile"
            payload = {"chapterNumber": chapter_number, "characterIds": character_ids or []}
            async with session.post(url, json=payload) as resp:
                return await resp.json() if resp.status == 200 else {}
