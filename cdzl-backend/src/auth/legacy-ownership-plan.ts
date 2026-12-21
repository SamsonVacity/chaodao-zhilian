import { personalScope, type ResourceScope } from './workspace-scope';

/** Offline input: resource keys are stable inventory identifiers, never filesystem paths. */
export type Inventory = ReadonlyMap<string, ResourceScope>;
export type Assignment = Readonly<{ key: string; ownerId: string }>;
export type OwnershipChange = Readonly<{ key: string; before: ResourceScope; after: ResourceScope }>;

function validKey(key: string) {
  return typeof key === 'string' && !!key && key.trim() === key;
}

/** No defaults, no first-user/admin fallback. Only reviewed assignments are eligible. */
export function planOwnership(inventory: Inventory, assignments: readonly Assignment[], knownOwners: ReadonlySet<string>) {
  const reviewed = new Set<string>();
  const changes: OwnershipChange[] = [];
  for (const { key, ownerId } of assignments) {
    if (!validKey(key) || reviewed.has(key)) throw new Error('Invalid or duplicate resource key');
    reviewed.add(key);
    const current = inventory.get(key);
    if (current?.kind !== 'unassigned') throw new Error('Expected an inventoried unassigned resource');
    if (!knownOwners.has(ownerId)) throw new Error('Unknown owner');
    changes.push({ key, before: { kind: 'unassigned' }, after: personalScope({ id: ownerId }) });
  }
  const pending = Array.from(inventory).filter(([key, scope]) =>
    scope.kind === 'unassigned' && !reviewed.has(key)).map(([key]) => key);
  return { changes, pending };
}

function sameScope(actual: ResourceScope | undefined, expected: ResourceScope) {
  return actual?.kind === expected.kind && (expected.kind !== 'personal' ||
    (actual.kind === 'personal' && actual.ownerId === expected.ownerId));
}

/** Pure dry run: refuses stale plans in either direction. Never mutates the source or moves files. */
export function simulateOwnership(inventory: Inventory, changes: readonly OwnershipChange[], direction: 'apply' | 'rollback'): Inventory {
  if (direction !== 'apply' && direction !== 'rollback') throw new Error('Unknown direction');
  const result = new Map(inventory);
  for (const change of changes) {
    const { key, before, after } = change;
    if (!validKey(key) || before.kind !== 'unassigned' || after.kind !== 'personal') throw new Error('Invalid ownership change');
    const owner = personalScope({ id: after.ownerId });
    if (!sameScope(result.get(key), direction === 'apply' ? before : owner)) throw new Error('Inventory changed');
    result.set(key, direction === 'apply' ? owner : { kind: 'unassigned' });
  }
  return result;
}
