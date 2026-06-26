"""PostgreSQL 章节演化仓储（多用户改造）

管理 3 张表：
- chapter_evolution_snapshots: 演化快照
- chapter_evolution_action_log: 演化动作日志
- chapter_evolution_conflicts: 演化冲突
"""
import json
import logging
import uuid
from typing import Any, Dict, List, Optional

from domain.evolution.models import ChapterEvolutionSnapshot, EvolutionAction, EvolutionState, utcnow_iso
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


def _json_loads(value: Any, fallback: Any):
    if value is None or value == "":
        return fallback
    if isinstance(value, (dict, list)):
        return value  # JSONB 已经是 Python 对象
    try:
        return json.loads(value)
    except Exception:
        return fallback


class PgEvolutionRepository:
    """PG 章节演化仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, snapshot: ChapterEvolutionSnapshot) -> None:
        pool = await self._get_pool()
        data = snapshot.to_dict()
        async with pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute(
                    """INSERT INTO chapter_evolution_snapshots (
                        snapshot_id, novel_id, branch_id, chapter_number, schema_version, status,
                        opening_state_json, delta_actions_json, machine_state_json,
                        override_patches_json, ending_state_json, source_refs_json, conflicts_json,
                        created_at, updated_at
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
                    ON CONFLICT (snapshot_id) DO UPDATE SET
                        status = EXCLUDED.status,
                        opening_state_json = EXCLUDED.opening_state_json,
                        delta_actions_json = EXCLUDED.delta_actions_json,
                        machine_state_json = EXCLUDED.machine_state_json,
                        override_patches_json = EXCLUDED.override_patches_json,
                        ending_state_json = EXCLUDED.ending_state_json,
                        source_refs_json = EXCLUDED.source_refs_json,
                        conflicts_json = EXCLUDED.conflicts_json,
                        updated_at = EXCLUDED.updated_at
                    """,
                    data["snapshot_id"],
                    data["novel_id"],
                    data["branch_id"],
                    data["chapter_number"],
                    data["schema_version"],
                    data["status"],
                    json.dumps(data["opening_state"], ensure_ascii=False),
                    json.dumps(data["delta_actions"], ensure_ascii=False),
                    json.dumps(data["machine_state"], ensure_ascii=False),
                    json.dumps(data["human_override_patches"], ensure_ascii=False),
                    json.dumps(data["ending_state"], ensure_ascii=False),
                    json.dumps(data["source_refs"], ensure_ascii=False),
                    json.dumps(data["conflicts"], ensure_ascii=False),
                    data["created_at"],
                    data["updated_at"],
                )

                # 写入 action log
                for action in snapshot.delta_actions:
                    await conn.execute(
                        """INSERT INTO chapter_evolution_action_log (
                            action_id, snapshot_id, novel_id, branch_id, chapter_number,
                            action_type, payload_json, source_ref_json, confidence, created_at
                        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
                        ON CONFLICT (action_id) DO NOTHING
                        """,
                        action.action_id,
                        snapshot.snapshot_id,
                        snapshot.novel_id,
                        snapshot.branch_id,
                        snapshot.chapter_number,
                        action.type,
                        json.dumps(action.payload, ensure_ascii=False),
                        json.dumps(action.source_refs, ensure_ascii=False),
                        action.confidence,
                        utcnow_iso(),
                    )

                # 写入 conflicts
                for conflict in snapshot.conflicts:
                    await self._insert_conflict_in_tx(conn, snapshot, conflict)

    async def _insert_conflict_in_tx(self, conn, snapshot: ChapterEvolutionSnapshot, conflict: Dict[str, Any]) -> None:
        conflict_id = conflict.get("conflict_id") or str(uuid.uuid4())
        await conn.execute(
            """INSERT INTO chapter_evolution_conflicts (
                conflict_id, snapshot_id, novel_id, branch_id, chapter_number,
                conflict_type, level, message, payload_json, resolution_status, created_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            ON CONFLICT (conflict_id) DO NOTHING
            """,
            conflict_id,
            snapshot.snapshot_id,
            snapshot.novel_id,
            snapshot.branch_id,
            snapshot.chapter_number,
            conflict.get("conflict_type") or conflict.get("type") or "REDUCER_ERROR",
            conflict.get("level") or "blocking",
            conflict.get("message") or "",
            json.dumps(conflict, ensure_ascii=False),
            conflict.get("resolution_status") or "open",
            utcnow_iso(),
        )

    async def list_snapshots(
        self,
        novel_id: str,
        branch_id: str = "main",
        status: Optional[str] = None,
        limit: int = 100,
    ) -> List[ChapterEvolutionSnapshot]:
        pool = await self._get_pool()
        params: list = [novel_id, branch_id]
        sql = """
            SELECT * FROM chapter_evolution_snapshots
            WHERE novel_id = $1 AND branch_id = $2
        """
        if status:
            sql += " AND status = $3"
            params.append(status)
        sql += f" ORDER BY chapter_number DESC LIMIT ${len(params) + 1}"
        params.append(limit)
        async with pool.acquire() as conn:
            rows = await conn.fetch(sql, *params)
        return [self._row_to_snapshot(dict(r)) for r in rows]

    async def get_by_id(self, snapshot_id: str) -> Optional[ChapterEvolutionSnapshot]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM chapter_evolution_snapshots WHERE snapshot_id = $1",
                snapshot_id,
            )
        return self._row_to_snapshot(dict(row)) if row else None

    async def get_by_chapter(
        self, novel_id: str, branch_id: str, chapter_number: int
    ) -> Optional[ChapterEvolutionSnapshot]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """SELECT * FROM chapter_evolution_snapshots
                   WHERE novel_id = $1 AND branch_id = $2 AND chapter_number = $3
                     AND status != 'stale'
                   ORDER BY updated_at DESC LIMIT 1""",
                novel_id,
                branch_id,
                chapter_number,
            )
        return self._row_to_snapshot(dict(row)) if row else None

    async def get_latest_active_before(
        self, novel_id: str, branch_id: str, chapter_number: int
    ) -> Optional[ChapterEvolutionSnapshot]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """SELECT * FROM chapter_evolution_snapshots
                   WHERE novel_id = $1 AND branch_id = $2 AND chapter_number < $3
                     AND status = 'active'
                   ORDER BY chapter_number DESC, updated_at DESC LIMIT 1""",
                novel_id,
                branch_id,
                chapter_number,
            )
        return self._row_to_snapshot(dict(row)) if row else None

    async def get_latest_active(self, novel_id: str, branch_id: str = "main") -> Optional[ChapterEvolutionSnapshot]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """SELECT * FROM chapter_evolution_snapshots
                   WHERE novel_id = $1 AND branch_id = $2 AND status = 'active'
                   ORDER BY chapter_number DESC, updated_at DESC LIMIT 1""",
                novel_id,
                branch_id,
            )
        return self._row_to_snapshot(dict(row)) if row else None

    async def mark_stale_from(self, novel_id: str, branch_id: str, chapter_number: int) -> int:
        pool = await self._get_pool()
        now = utcnow_iso()
        async with pool.acquire() as conn:
            # 先数受影响行数
            row = await conn.fetchrow(
                """SELECT COUNT(*) AS c FROM chapter_evolution_snapshots
                   WHERE novel_id = $1 AND branch_id = $2 AND chapter_number >= $3
                     AND status != 'stale'""",
                novel_id,
                branch_id,
                chapter_number,
            )
            await conn.execute(
                """UPDATE chapter_evolution_snapshots
                   SET status = 'stale', updated_at = $1
                   WHERE novel_id = $2 AND branch_id = $3 AND chapter_number >= $4
                     AND status != 'stale'""",
                now,
                novel_id,
                branch_id,
                chapter_number,
            )
        return int(row["c"]) if row else 0

    async def mark_blocked(self, snapshot_id: str, conflicts: List[Dict[str, Any]]) -> None:
        pool = await self._get_pool()
        now = utcnow_iso()
        async with pool.acquire() as conn:
            current = await conn.fetchrow(
                "SELECT conflicts_json FROM chapter_evolution_snapshots WHERE snapshot_id = $1",
                snapshot_id,
            )
            merged = list(_json_loads(current["conflicts_json"] if current else None, [])) + list(conflicts or [])
            async with conn.transaction():
                await conn.execute(
                    """UPDATE chapter_evolution_snapshots
                       SET status = 'blocking', conflicts_json = $1, updated_at = $2
                       WHERE snapshot_id = $3""",
                    json.dumps(merged, ensure_ascii=False),
                    now,
                    snapshot_id,
                )
                if current:
                    for conflict in conflicts or []:
                        conflict_id = conflict.get("conflict_id") or str(uuid.uuid4())
                        await conn.execute(
                            """INSERT INTO chapter_evolution_conflicts (
                                conflict_id, snapshot_id, novel_id, branch_id, chapter_number,
                                conflict_type, level, message, payload_json, resolution_status, created_at
                            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
                            ON CONFLICT (conflict_id) DO NOTHING
                            """,
                            conflict_id,
                            snapshot_id,
                            "unknown",  # novel_id unknown at this point, snapshot lookup needed
                            "main",
                            0,
                            conflict.get("conflict_type") or conflict.get("type") or "REDUCER_ERROR",
                            conflict.get("level") or "blocking",
                            conflict.get("message") or "",
                            json.dumps(conflict, ensure_ascii=False),
                            conflict.get("resolution_status") or "open",
                            utcnow_iso(),
                        )

    async def update_overrides(
        self, snapshot_id: str, patches: List[Dict[str, Any]], ending_state: Dict[str, Any]
    ) -> None:
        pool = await self._get_pool()
        now = utcnow_iso()
        async with pool.acquire() as conn:
            await conn.execute(
                """UPDATE chapter_evolution_snapshots
                   SET status = 'active',
                       override_patches_json = $1,
                       ending_state_json = $2,
                       updated_at = $3
                   WHERE snapshot_id = $4""",
                json.dumps(patches or [], ensure_ascii=False),
                json.dumps(ending_state or {}, ensure_ascii=False),
                now,
                snapshot_id,
            )

    async def count_by_status(self, novel_id: str, branch_id: str = "main") -> Dict[str, int]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT status, COUNT(*) AS c FROM chapter_evolution_snapshots
                   WHERE novel_id = $1 AND branch_id = $2
                   GROUP BY status""",
                novel_id,
                branch_id,
            )
        return {str(r["status"]): int(r["c"]) for r in rows}

    async def update_conflict_resolution(self, conflict_id: str, resolution_status: str) -> bool:
        pool = await self._get_pool()
        now = utcnow_iso()
        async with pool.acquire() as conn:
            result = await conn.execute(
                """UPDATE chapter_evolution_conflicts
                   SET resolution_status = $1, resolved_at = $2
                   WHERE conflict_id = $3""",
                resolution_status,
                now,
                conflict_id,
            )
        return result != "UPDATE 0"

    @staticmethod
    def _row_to_snapshot(row: Dict[str, Any]) -> ChapterEvolutionSnapshot:
        actions = [
            EvolutionAction.from_dict(a)
            for a in _json_loads(row.get("delta_actions_json"), [])
        ]
        return ChapterEvolutionSnapshot(
            snapshot_id=row["snapshot_id"],
            novel_id=row["novel_id"],
            branch_id=row.get("branch_id") or "main",
            chapter_number=int(row["chapter_number"]),
            schema_version=row.get("schema_version") or "v2.0",
            status=row.get("status") or "active",
            opening_state=EvolutionState.from_dict(_json_loads(row.get("opening_state_json"), {})),
            delta_actions=actions,
            machine_state=EvolutionState.from_dict(_json_loads(row.get("machine_state_json"), {})),
            human_override_patches=_json_loads(row.get("override_patches_json"), []),
            ending_state=EvolutionState.from_dict(_json_loads(row.get("ending_state_json"), {})),
            source_refs=_json_loads(row.get("source_refs_json"), []),
            conflicts=_json_loads(row.get("conflicts_json"), []),
            created_at=row.get("created_at") or "",
            updated_at=row.get("updated_at") or "",
        )
