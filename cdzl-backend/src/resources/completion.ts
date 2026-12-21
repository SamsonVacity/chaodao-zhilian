import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { changeResource, type ResourceKey } from './ledger';

type Completion = { state: 'settled'; units: number } | { state: 'released'; units: 0 };

/** Persist a terminal task transition in the ledger transaction, never re-run it on replay. */
export async function finishResourceTask(
  manager: Pick<EntityManager, 'transaction'>,
  key: ResourceKey,
  completion: Completion,
  persist: (tx: EntityManager) => Promise<number>,
): Promise<boolean> {
  const snapshot = { ...key };
  const { state, units } = completion;
  if (state !== 'settled' && state !== 'released') throw new ConflictException('Invalid terminal state');
  return manager.transaction('READ COMMITTED', async tx => {
    const event = await changeResource(tx, snapshot, state, units);
    if (!event.applied) return false;
    // The callback must condition its UPDATE on the owner, operation and prior state.
    if (await persist(tx) !== 1) throw new ConflictException('Task state changed before completion');
    return true;
  });
}
