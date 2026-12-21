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

export type WorkshopGrant = 'read' | 'write' | 'admin' | null

/** Send only the new level. The authenticated server supplies the operator and service ID. */
export function adminWorkshopClient(client: {
  get: (url: string, options: { signal?: AbortSignal }) => Promise<unknown>
  put: (url: string, body: { level: WorkshopGrant }) => Promise<unknown>
}) {
  function path(userId: string) {
    if (typeof userId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(userId)) {
      throw new TypeError('请选择有效的用户')
    }
    return `/admin/workshop-access/${userId}`
  }
  const saving = new Set<string>()
  return {
    async inspect(userId: string, signal?: AbortSignal) {
      signal?.throwIfAborted()
      const raw = await client.get(path(userId), { signal })
      signal?.throwIfAborted()
      return parseWorkshopAccess(raw)
    },
    async change(userId: string, app: Workshop, level: WorkshopGrant) {
      if (app !== 'drama' && app !== 'meme') throw new TypeError('未知工坊')
      if (level !== null && level !== 'read' && level !== 'write' && level !== 'admin') {
        throw new TypeError('请选择授权等级或明确撤销')
      }
      const url = `${path(userId)}/${app}`
      if (saving.has(url)) throw new Error('正在保存该工坊授权')
      saving.add(url)
      try {
        const summary = parseWorkshopAccess(await client.put(url, { level }))
        // A disabled account or changed configuration can make the effective grant differ.
        return { summary, effective: summary[app] === (level ?? 'denied') }
      } finally {
        saving.delete(url)
      }
    },
  }
}

/** Resolve the matched route record rather than trusting query parameters or a referrer. */
export function workshopForView(view: string): Workshop | undefined {
  if (view === 'MemeStudioView') return 'meme'
  if (view === 'DramaWorkbenchView') return 'drama'
  return undefined
}

/** Called after login checks. Obsolete navigation must not redirect a new account. */
export function createWorkshopNavigation(load = fetchWorkshopAccess) {
  const reader = createWorkshopAccessReader(load)
  return async (app: Workshop | undefined, currentAccount: () => string | null | undefined, requiresWrite = false) => {
    reader.clear()
    if (!app) return true
    const owner = currentAccount()
    if (!owner) return false
    const summary = await reader.read(owner)
    if (!summary || currentAccount() !== owner) return false
    const state = summary[app]
    if (requiresWrite ? canCreate(state) : canOpen(state)) return true
    return { path: '/', replace: true, query: { workshop: app, access: state } }
  }
}
