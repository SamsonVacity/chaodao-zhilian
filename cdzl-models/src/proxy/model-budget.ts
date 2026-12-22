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

// Static SQL fragments only — never assembled from request input.
const PERIOD_START: Record<ModelBudgetPeriod, string> = {
  lifetime: `'-infinity'::timestamptz`,
  daily: `date_trunc('day', statement_timestamp(), 'Asia/Shanghai')`,
  monthly: `date_trunc('month', statement_timestamp(), 'Asia/Shanghai')`,
};

const noLimit = (available = true): ModelBudgetCheck =>
  ({available, allowed: true, used: '0', capacity: '0', remaining: '0'});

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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(owner)) return noLimit();
  if (!Number.isSafeInteger(needed) || needed < 0) return noLimit();

  let budget: any;
  try {
    [budget] = await db.query(`SELECT period, token_capacity::text AS "tokenCapacity",
      image_capacity::text AS "imageCapacity" FROM resource_model_budgets WHERE owner_id = $1`, [owner]);
  } catch (error: any) {
    // Budget schema is optional: a missing table must not take the gateway down.
    if (error?.code === '42P01') return noLimit(false);
    throw error;
  }
  if (!budget) return noLimit();

  const period: ModelBudgetPeriod = PERIOD_START[budget.period] ? budget.period : 'lifetime';
  const capacityText = unit === 'tokens' ? budget.tokenCapacity : budget.imageCapacity;
  if (capacityText === null || capacityText === undefined) return noLimit();

  let usedText = '0';
  try {
    const [row] = await db.query(`SELECT COALESCE(SUM(quantity),0)::text AS used
      FROM resource_model_usage WHERE owner_id = $1 AND unit = $2
      AND created_at >= ${PERIOD_START[period]}`, [owner, unit]);
    usedText = row?.used ?? '0';
  } catch (error: any) {
    if (error?.code === '42P01') return noLimit(false);
    throw error;
  }

  const used = BigInt(usedText);
  const capacity = BigInt(capacityText);
  const demand = BigInt(needed);
  const remaining = capacity > used ? capacity - used : 0n;
  return {
    available: true,
    allowed: used + demand <= capacity,
    used: used.toString(),
    capacity: capacity.toString(),
    remaining: remaining.toString(),
  };
}
