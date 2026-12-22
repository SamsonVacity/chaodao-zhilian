import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { ResourceKey } from './ledger';

export interface ResourceBalance {
  period: 'daily' | 'monthly' | 'lifetime';
  resource: ResourceKey['resource'];
  capacity: string;
  reserved: string;
  settled: string;
  remaining: string;
}

// The entire operation belongs to its reservation period, including late releases.
// The caller supplies $1=owner and optionally $2=resource; never interpolate client values.
export const budgetUsage = (single: boolean) => `
  SELECT b.resource, b.capacity, b.period,
    COALESCE(SUM(CASE WHEN terminal.state IS NULL THEN hold.units ELSE 0 END),0) AS reserved,
    COALESCE(SUM(terminal.units) FILTER (WHERE terminal.state='settled'),0) AS settled
  FROM resource_budgets b
  LEFT JOIN resource_events hold ON hold.owner_id=b.owner_id AND hold.resource=b.resource
    AND hold.state='reserved' AND hold.created_at >= CASE b.period
      WHEN 'daily' THEN date_trunc('day',statement_timestamp(),'Asia/Shanghai')
      WHEN 'monthly' THEN date_trunc('month',statement_timestamp(),'Asia/Shanghai')
      ELSE '-infinity'::timestamptz END
  LEFT JOIN resource_events terminal ON terminal.owner_id=hold.owner_id AND terminal.resource=hold.resource
    AND terminal.operation_id=hold.operation_id AND terminal.state <> 'reserved'
  WHERE b.owner_id=$1 ${single ? 'AND b.resource=$2' : ''}
  GROUP BY b.resource,b.capacity,b.period`;

/** One statement snapshot. Decimal strings keep bigint storage sizes exact in JSON. */
export async function resourceBalances(
  tx: Pick<EntityManager, 'query'>,
  owner: string,
): Promise<ResourceBalance[]> {
  if (typeof owner !== 'string' || !owner.trim() || owner !== owner.trim()) {
    throw new BadRequestException('Missing account for resource balance');
  }
  return tx.query(`WITH totals AS (${budgetUsage(false)})
    SELECT resource, period, capacity::text, reserved::text, settled::text,
      GREATEST(capacity-reserved-settled,0)::text AS remaining
    FROM totals ORDER BY resource`, [owner]);
}
