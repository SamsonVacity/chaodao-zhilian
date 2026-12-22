import type { EntityManager } from 'typeorm';

interface UsageEvent {
  id: string;
  owner: string;
  model: string;
  kind: string;
  success: boolean;
  result: any;
  estimated: boolean;
  cost: number | null;
}

const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export async function appendModelUsage(db: Pick<EntityManager, 'query'>, event: UsageEvent) {
  const { id, owner, model, kind, success, result, estimated, cost } = event;
  const image = kind === 'image';
  const usage = result?.usage;
  const split = count(usage?.prompt_tokens) && count(usage?.completion_tokens);
  const amount = image ? (Array.isArray(result?.data) ? result.data.length : undefined)
    : usage?.total_tokens ?? (split ? usage.prompt_tokens + usage.completion_tokens : undefined);
  const quantity = count(amount) ? amount : null;
  const source = quantity === null ? 'unknown' : estimated ? 'estimated' : 'reported';
  // Rate-card estimates are not provider invoices. No price or incomplete usage is not zero cost.
  const complete = image || (split && quantity === usage.prompt_tokens + usage.completion_tokens);
  const rated = success && quantity !== null && complete && cost !== null && Number.isFinite(cost) && cost >= 0 ? cost : null;
  await db.query(`INSERT INTO resource_model_usage
    (event_id,owner_id,model,kind,success,unit,quantity,source,rated_cost)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (event_id) DO NOTHING`,
    [id,owner,model,kind,success,image ? 'images' : 'tokens',quantity,source,rated]);
}
