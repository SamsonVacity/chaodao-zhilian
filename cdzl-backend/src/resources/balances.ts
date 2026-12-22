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
  WITH budgets AS (
    SELECT * FROM resource_budgets WHERE owner_id=$1 ${single ? 'AND resource=$2' : ''}
  ), operations AS (
    SELECT h.owner_id,h.resource,h.operation_id,h.units AS held,h.created_at,t.state,t.units AS terminal_units,
      (SELECT COALESCE(SUM(r.delta),0) FROM resource_events r WHERE r.owner_id=h.owner_id
        AND r.resource=h.resource AND r.reference_operation=h.operation_id AND r.state='refunded') AS refunded
    FROM resource_events h JOIN budgets b ON b.owner_id=h.owner_id AND b.resource=h.resource
    LEFT JOIN LATERAL (SELECT state,units FROM resource_events
      WHERE owner_id=h.owner_id AND resource=h.resource AND operation_id=h.operation_id
        AND state <> 'reserved' ORDER BY seq DESC LIMIT 1) t ON true
    WHERE h.state='reserved'
  )
  SELECT b.resource,b.capacity,b.period,
    COALESCE(SUM(o.held) FILTER (WHERE o.state IS NULL AND o.created_at >= CASE b.period
      WHEN 'daily' THEN date_trunc('day',statement_timestamp(),'Asia/Shanghai')
      WHEN 'monthly' THEN date_trunc('month',statement_timestamp(),'Asia/Shanghai') ELSE '-infinity'::timestamptz END),0) AS reserved,
    COALESCE(SUM(CASE WHEN o.state='settled' AND o.created_at >= CASE b.period
      WHEN 'daily' THEN date_trunc('day',statement_timestamp(),'Asia/Shanghai')
      WHEN 'monthly' THEN date_trunc('month',statement_timestamp(),'Asia/Shanghai') ELSE '-infinity'::timestamptz END
      THEN o.terminal_units ELSE 0 END),0)
      + COALESCE(SUM(o.refunded) FILTER (WHERE o.state='settled' AND o.created_at >= CASE b.period
        WHEN 'daily' THEN date_trunc('day',statement_timestamp(),'Asia/Shanghai')
        WHEN 'monthly' THEN date_trunc('month',statement_timestamp(),'Asia/Shanghai') ELSE '-infinity'::timestamptz END),0)
      AS settled
  FROM budgets b LEFT JOIN operations o ON o.owner_id=b.owner_id AND o.resource=b.resource
  GROUP BY b.owner_id,b.resource,b.capacity,b.period`;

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
