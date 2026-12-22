import type { EntityManager } from 'typeorm';

// Compare registered files, not filesystem paths. Never infer a refund from missing metadata.
export async function reviewMemeStorage(tx: Pick<EntityManager,'query'>, owner: string) {
  const [summary] = await tx.query(`WITH files AS (
      SELECT 'asset:' || "fileName"::text AS operation_id, "sizeBytes" AS bytes
      FROM meme_assets WHERE "userId"=$1 AND "fileName" IS NOT NULL
      UNION ALL
      SELECT 'output:' || id::text, "sizeBytes" FROM meme_generations
      WHERE "userId"=$1 AND status='succeeded' AND "fileName" IS NOT NULL
    ), registered AS (
      SELECT operation_id, count(*) AS copies, sum(bytes) FILTER (WHERE bytes>=0) AS known,
        count(*) FILTER (WHERE bytes IS NULL OR bytes<0) AS unknown
      FROM files GROUP BY operation_id
    ), events AS (
      SELECT operation_id, sum(delta) AS charged, bool_or(state='settled') AS settled
      FROM resource_events WHERE owner_id=$1 AND resource='storage_bytes'
        AND (operation_id LIKE 'asset:%' OR operation_id LIKE 'output:%') GROUP BY operation_id
    )
    SELECT COALESCE(sum(copies),0)::text AS "registeredFiles",
      COALESCE(sum(known),0)::text AS "knownBytes",
      COALESCE(sum(unknown),0)::text AS "unknownSizes",
      COALESCE(sum(charged) FILTER (WHERE settled),0)::text AS "settledBytes",
      count(*) FILTER (WHERE copies=1 AND unknown=0 AND (charged IS NULL OR charged<known))::text AS "unmeteredFiles",
      COALESCE(sum(CASE WHEN charged IS NULL THEN known WHEN settled THEN GREATEST(known-charged,0) ELSE 0 END)
        FILTER (WHERE copies=1 AND unknown=0),0)::text AS "unmeteredBytes",
      count(*) FILTER (WHERE copies IS NULL AND settled AND charged>0)::text AS "unmatchedCharges",
      count(*) FILTER (WHERE copies>1 OR (copies=1 AND charged IS NOT NULL AND
        (NOT settled OR (unknown=0 AND known<>charged))))::text AS "conflicts"
    FROM registered FULL JOIN events USING(operation_id)`, [owner]);
  return summary;
}

/** Registered files with no storage ledger entry at all — the backfill candidates. */
export async function listUnmeteredMemeStorage(tx: Pick<EntityManager,'query'>, owner: string, limit = 100) {
  const size = Math.min(Math.max(Math.trunc(limit) || 1, 1), 100);
  return tx.query(`WITH files AS (
      SELECT 'asset:' || "fileName"::text AS operation_id, "sizeBytes" AS bytes
      FROM meme_assets WHERE "userId"=$1 AND "fileName" IS NOT NULL
      UNION ALL
      SELECT 'output:' || id::text, "sizeBytes" FROM meme_generations
      WHERE "userId"=$1 AND status='succeeded' AND "fileName" IS NOT NULL
    )
    SELECT f.operation_id AS "operationId", f.bytes::text AS bytes
    FROM files f
    WHERE f.bytes BETWEEN 1 AND 10485760
      AND NOT EXISTS (SELECT 1 FROM resource_events e WHERE e.owner_id=$1
        AND e.resource='storage_bytes' AND e.operation_id=f.operation_id)
    ORDER BY f.operation_id LIMIT $2`, [owner, size]);
}
