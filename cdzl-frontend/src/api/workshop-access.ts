// Shared client for the authenticated /permissions/me/workshops route. No client-supplied owner.
export type Workshop = 'drama' | 'meme'
export type AccessState = 'unavailable' | 'unconfigured' | 'denied' | 'read' | 'write' | 'admin'
export type WorkshopAccess = Readonly<Record<Workshop, AccessState>>

export const accessLabel: Record<AccessState, string> = {
  unavailable: '权限暂不可用', unconfigured: '服务未配置', denied: '尚未授权',
  read: '仅可查看', write: '可创作', admin: '应用管理',
}

export function canOpen(state: AccessState): boolean {
  return state === 'read' || canCreate(state)
}

export function canCreate(state: AccessState): boolean {
  return state === 'write' || state === 'admin'
}

function stateOf(row: Record<string, unknown>): AccessState {
  const { configured, level, canRead, canWrite } = row
  if (level === null && canRead === false && canWrite === false) {
    if (configured === false) return 'unconfigured'
    if (configured === true) return 'denied'
  }
  if (configured !== true || canRead !== true) return 'unavailable'
  if (level === 'read' && canWrite === false) return 'read'
  if ((level === 'write' || level === 'admin') && canWrite === true) return level
  return 'unavailable'
}

export function parseWorkshopAccess(raw: unknown): WorkshopAccess {
  const rows = raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw
  const access: Record<Workshop, AccessState> = { drama: 'unavailable', meme: 'unavailable' }
  const seen = new Set<Workshop>()
  if (Array.isArray(rows)) for (const row of rows) {
    if (!row || (row.app !== 'drama' && row.app !== 'meme')) continue
    const app: Workshop = row.app
    access[app] = seen.has(app) ? 'unavailable' : stateOf(row)
    seen.add(app)
  }
  return Object.freeze(access)
}

export async function fetchWorkshopAccess(signal?: AbortSignal): Promise<WorkshopAccess> {
  signal?.throwIfAborted()
  const { default: request } = await import('./request')
  signal?.throwIfAborted()
  const result = await request.get('/permissions/me/workshops', { signal })
  signal?.throwIfAborted()
  return parseWorkshopAccess(result)
}

/** Cancel an obsolete lookup on logout, account switch, or explicit recheck. */
export function createWorkshopAccessReader(load = fetchWorkshopAccess) {
  let pending: AbortController | undefined
  function clear() {
    pending?.abort()
    pending = undefined
  }
  async function read(owner: string | null | undefined): Promise<WorkshopAccess | null> {
    clear()
    if (!owner?.trim()) return null
    const controller = new AbortController()
    pending = controller
    try {
      const result = await load(controller.signal)
      return controller.signal.aborted ? null : result
    } catch {
      return controller.signal.aborted ? null : parseWorkshopAccess(null)
    } finally {
      if (pending === controller) pending = undefined
    }
  }
  return { read, clear }
}
