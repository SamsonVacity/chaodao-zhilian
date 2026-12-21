import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { ResourceKey } from './ledger';

export interface ResourceBalance {
  resource: ResourceKey['resource'];
  capacity: string;
  reserved: string;
  settled: string;
  remaining: string;
}

/** One statement snapshot. Decimal strings keep bigint storage sizes exact in JSON. */
export async function resourceBalances(
  tx: Pick<EntityManager, 'query'>,
  owner: string,
): Promise<ResourceBalance[]> {
  if (typeof owner !== 'string' || !owner.trim() || owner !== owner.trim()) {
    throw new BadRequestException('Missing account for resource balance');
  }
  return tx.query(`WITH totals AS (
      SELECT resource, SUM(delta) AS used,
        COALESCE(SUM(units) FILTER (WHERE state='settled'),0) AS settled
      FROM resource_events WHERE owner_id=$1 GROUP BY resource
    )
    SELECT b.resource, b.capacity::text AS capacity,
      COALESCE(t.used-t.settled,0)::text AS reserved,
      COALESCE(t.settled,0)::text AS settled,
      GREATEST(b.capacity-COALESCE(t.used,0),0)::text AS remaining
    FROM resource_budgets b LEFT JOIN totals t ON t.resource=b.resource
    WHERE b.owner_id=$1 ORDER BY b.resource`, [owner]);
}
