import type { EntityManager } from 'typeorm';
import { changeResource, type ResourceKey } from './ledger';

/** Persist the task and its reservation together. Only enqueue after commit. */
export async function admitResourceTask<T>(
  manager: Pick<EntityManager, 'transaction'>,
  key: ResourceKey,
  units: number,
  persist: (tx: EntityManager) => Promise<T>,
): Promise<{ created: false } | { created: true; task: T }> {
  const snapshot = { ...key };
  return manager.transaction('READ COMMITTED', async tx => {
    const reservation = await changeResource(tx, snapshot, 'reserved', units);
    if (!reservation.applied) return { created: false } as const;
    const task = await persist(tx);
    return { created: true, task } as const;
  });
}
