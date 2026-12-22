import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { budgetUsage } from './balances';

export type ResourceKey = { owner: string; resource: 'meme_generation' | 'drama_video' | 'storage_bytes'; operation: string };
type State = 'reserved' | 'settled' | 'released';
type Port = Pick<EntityManager, 'query'>;

function validate(key: ResourceKey, amount: number) {
  if (typeof key?.owner !== 'string' || !key.owner.trim() || key.owner !== key.owner.trim() ||
      typeof key.operation !== 'string' || !key.operation.trim() || key.operation !== key.operation.trim() ||
      !['meme_generation', 'drama_video', 'storage_bytes'].includes(key.resource) ||
      !Number.isSafeInteger(amount) || amount < 0) {
    throw new BadRequestException('Invalid resource operation');
  }
}

/** Caller owns the READ COMMITTED transaction. All changes lock the same owner/resource budget first. */
export async function changeResource(tx: Port, key: ResourceKey, target: State, amount: number) {
  validate(key, amount);
  if (!['reserved', 'settled', 'released'].includes(target) ||
      (target === 'reserved' && amount === 0) || (target === 'released' && amount !== 0)) {
    throw new BadRequestException('Invalid reservation amount');
  }
  const scope = [key.owner, key.resource];
  const identity = [...scope, key.operation];
  const [budget] = await tx.query(`SELECT capacity FROM resource_budgets
    WHERE owner_id=$1 AND resource=$2 FOR UPDATE`, scope);
  if (!budget) throw new ForbiddenException('Resource budget not configured');
  const [entry] = await tx.query(`SELECT state, units FROM resource_events
    WHERE owner_id=$1 AND resource=$2 AND operation_id=$3 ORDER BY seq DESC LIMIT 1`, identity);
  if (entry?.state === target && BigInt(entry.units) === BigInt(amount)) return { state: target, applied: false };
  let reservedAt: string | null = null;
  if (target === 'reserved') {
    if (entry) throw new ConflictException('Resource operation already exists');
    const [balance] = await tx.query(`WITH totals AS (${budgetUsage(true)})
      SELECT reserved+settled AS used, statement_timestamp()::text AS instant FROM totals`, scope);
    reservedAt = balance.instant;
    if (BigInt(balance.used) + BigInt(amount) > BigInt(budget.capacity)) throw new ForbiddenException('Resource quota exceeded');
  } else if (entry?.state !== 'reserved' || BigInt(amount) > BigInt(entry.units)) {
    throw new ConflictException('No matching open reservation');
  }
  const delta = BigInt(amount) - BigInt(entry?.units ?? 0);
  await tx.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta,created_at)
    VALUES($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz,statement_timestamp()))`,
    [...identity,target,amount,delta.toString(),reservedAt]);
  return { state: target, applied: true };
}
