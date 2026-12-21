import { UnauthorizedException } from '@nestjs/common';

/** Construct only from the authenticated principal, never from client parameters. */
export function personalScope(principal: { id: string }) {
  const id = principal?.id;
  if (typeof id !== 'string' || !id.trim() || id !== id.trim()) {
    throw new UnauthorizedException();
  }
  // The account ID is opaque; never treat it as a filesystem path.
  return Object.freeze({ kind: 'personal' as const, ownerId: id });
}

export type WorkspaceScope = ReturnType<typeof personalScope>;
export type ResourceScope = WorkspaceScope | { kind: 'public' } | { kind: 'unassigned' };

/** Only explicitly published resources are shared. Unassigned legacy records stay private. */
export function allowsResource(
  actor: WorkspaceScope,
  resource: ResourceScope | null | undefined,
  action: 'read' | 'write',
): boolean {
  if (actor?.kind !== 'personal' || typeof actor.ownerId !== 'string' || !actor.ownerId.trim()) return false;
  if (action !== 'read' && action !== 'write') return false;
  if (resource?.kind === 'public') return action === 'read';
  return resource?.kind === 'personal' && resource.ownerId === actor.ownerId;
}
