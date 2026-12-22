import type { EntityManager } from 'typeorm';

// Compare registered files, not filesystem paths. Never infer a refund from missing metadata.
export async function reviewMemeStorage(tx: Pick<EntityManager,'query'>, owner: string) {
  const [summary] = await tx.query(`WITH files AS (
      SELECT "fileName"::text AS operation_id, "sizeBytes" AS bytes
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
      COALESCE((SELECT json_agg(json_build_object('name',safe_orphans.name,'sizeBytes',safe_orphans.size_bytes) ORDER BY safe_orphans.name)
        FROM (SELECT files.operation_id AS name,files.bytes AS size_bytes FROM files
          LEFT JOIN events ON events.operation_id=files.operation_id
          WHERE files.operation_id ~ '^(asset|result)-[A-Za-z0-9-]+[.](png|gif|webp|jpg|jpeg)$'
            AND files.bytes BETWEEN 0 AND 10485760 AND (events.operation_id IS NULL OR events.charged<files.bytes)
          ORDER BY files.operation_id LIMIT 100) safe_orphans), '[]'::json)::text AS orphans,
      count(*) FILTER (WHERE copies IS NULL AND settled AND charged>0)::text AS "unmatchedCharges",
      count(*) FILTER (WHERE copies>1 OR (copies=1 AND charged IS NOT NULL AND
        (NOT settled OR (unknown=0 AND known<>charged))))::text AS "conflicts"
    FROM registered FULL JOIN events USING(operation_id)`, [owner]);
  return summary;
}
