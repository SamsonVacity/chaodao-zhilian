import type { EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';

// Client labels are reporting hints only, never ownership or idempotency keys.
export function usageContext(tag: string | null, task?: unknown) {
  const prefix = tag?.split(':', 1)[0];
  const app = prefix === 'drama' || prefix === 'meme' ? prefix : 'unknown';
  const taskRef = typeof task === 'string' && /^[A-Za-z0-9._:-]{1,100}$/.test(task) ? task : null;
  return { id: randomUUID(), app, tag, taskRef };
}

interface UsageEvent {
  context: ReturnType<typeof usageContext>;
  owner: string;
  model: string;
  kind: string;
  success: boolean;
  result: any;
  estimated: boolean;
  cost: number | null;
  /** 请求规格，例如图片的 1024x1024；拿不到就不记，不编造 */
  spec?: string | null;
}

const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export async function appendModelUsage(db: Pick<EntityManager, 'query'>, event: UsageEvent) {
  const { context, owner, model, kind, success, result, estimated, cost, spec } = event;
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
  const normalized = typeof spec === 'string' && /^[0-9]{1,5}x[0-9]{1,5}$/.test(spec.trim()) ? spec.trim() : null;
  await db.query(`INSERT INTO resource_model_usage
    (event_id,owner_id,model,kind,success,unit,quantity,source,rated_cost,app,context_tag,task_ref,spec)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (event_id) DO NOTHING`,
    [context.id,owner,model,kind,success,image ? 'images' : 'tokens',quantity,source,rated,
      context.app,context.tag,context.taskRef,normalized]);
}
