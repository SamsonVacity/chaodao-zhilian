import type { EntityManager } from 'typeorm';

export type ModelBudgetPeriod = 'lifetime' | 'daily' | 'monthly';
export type ModelBudgetUnit = 'tokens' | 'images';

export interface ModelBudgetCheck {
  /** false when the optional budget/usage schema has not been created yet */
  available: boolean;
  allowed: boolean;
  used: string;
  capacity: string;
  remaining: string;
}

export interface ModelBudgetUnitUsage {
  unit: ModelBudgetUnit;
  used: string;
  /** null means unlimited for this unit */
  capacity: string | null;
  remaining: string | null;
}

export interface ModelBudgetSnapshot {
  available: boolean;
  budget: {
    period: ModelBudgetPeriod;
    tokenCapacity: string | null;
    imageCapacity: string | null;
    revision: string;
    updatedBy: string | null;
    updatedAt: string | null;
  } | null;
  units: ModelBudgetUnitUsage[];
}

// Static SQL fragments only — never assembled from request input.
const PERIOD_START: Record<ModelBudgetPeriod, string> = {
  lifetime: `'-infinity'::timestamptz`,
  daily: `date_trunc('day', statement_timestamp(), 'Asia/Shanghai')`,
  monthly: `date_trunc('month', statement_timestamp(), 'Asia/Shanghai')`,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const noLimit = (available = true): ModelBudgetCheck =>
  ({available, allowed: true, used: '0', capacity: '0', remaining: '0'});

const emptySnapshot = (available: boolean): ModelBudgetSnapshot =>
  ({available, budget: null, units: []});

async function usageFor(
  db: Pick<EntityManager, 'query'>, owner: string, unit: ModelBudgetUnit, period: ModelBudgetPeriod,
): Promise<string> {
  const [row] = await db.query(`SELECT COALESCE(SUM(quantity),0)::text AS used
    FROM resource_model_usage WHERE owner_id = $1 AND unit = $2
    AND created_at >= ${PERIOD_START[period]}`, [owner, unit]);
  return row?.used ?? '0';
}

/** Budget row plus measured usage for both units; missing schema reports available:false. */
export async function readModelBudget(
  db: Pick<EntityManager, 'query'>, owner: string,
): Promise<ModelBudgetSnapshot> {
  if (!UUID.test(owner)) return emptySnapshot(true);
  let row: any;
  try {
    [row] = await db.query(`SELECT period, token_capacity::text AS "tokenCapacity",
      image_capacity::text AS "imageCapacity", revision::text AS revision,
      updated_by::text AS "updatedBy", updated_at AS "updatedAt"
      FROM resource_model_budgets WHERE owner_id = $1`, [owner]);
  } catch (error: any) {
    if (error?.code === '42P01') return emptySnapshot(false);
    throw error;
  }
  if (!row) return emptySnapshot(true);
  const period: ModelBudgetPeriod = PERIOD_START[row.period] ? row.period : 'lifetime';
  const units: ModelBudgetUnitUsage[] = [];
  try {
    for (const [unit, capacity] of [['tokens', row.tokenCapacity], ['images', row.imageCapacity]] as const) {
      const used = await usageFor(db, owner, unit, period);
      units.push({
        unit,
        used,
        capacity,
        remaining: capacity === null ? null :
          (BigInt(capacity) > BigInt(used) ? BigInt(capacity) - BigInt(used) : 0n).toString(),
      });
    }
  } catch (error: any) {
    if (error?.code === '42P01') return emptySnapshot(false);
    throw error;
  }
  return {
    available: true,
    budget: {period, tokenCapacity:row.tokenCapacity, imageCapacity:row.imageCapacity,
      revision:row.revision, updatedBy:row.updatedBy ?? null, updatedAt:row.updatedAt ?? null},
    units,
  };
}

/**
 * Pre-dispatch model budget check.
 *
 * Usage comes from resource_model_usage, so this is only meaningful while the
 * usage ledger is being written (the caller gates on MODEL_USAGE_LEDGER).
 * Token demand is a prompt estimate: the real prompt+completion may overrun it,
 * which is why the budget is a guard rail, not a billing boundary.
 */
export async function checkModelBudget(
  db: Pick<EntityManager, 'query'>,
  input: { owner: string; unit: ModelBudgetUnit; needed: number },
): Promise<ModelBudgetCheck> {
  const { owner, unit, needed } = input;
  if (!UUID.test(owner)) return noLimit();
  if (!Number.isSafeInteger(needed) || needed < 0) return noLimit();

  let snapshot: ModelBudgetSnapshot;
  try {
    snapshot = await readModelBudget(db, owner);
  } catch (error: any) {
    // Budget schema is optional: a missing table must not take the gateway down.
    if (error?.code === '42P01') return noLimit(false);
    throw error;
  }
  if (!snapshot.available) return noLimit(false);
  if (!snapshot.budget) return noLimit();

  const entry = snapshot.units.find(row=>row.unit===unit);
  if (!entry || entry.capacity === null) return noLimit();
  const used = BigInt(entry.used);
  const capacity = BigInt(entry.capacity);
  const demand = BigInt(needed);
  return {
    available: true,
    allowed: used + demand <= capacity,
    used: used.toString(),
    capacity: capacity.toString(),
    remaining: entry.remaining ?? '0',
  };
}
