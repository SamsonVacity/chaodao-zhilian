/**
 * 审计推断规则
 *
 * 拦截器拿不到业务语义时，靠「HTTP 方法 + 路径」推断出这次操作大概是什么，
 * 保证即使某个新接口忘了写埋点，也能留下一条说得清的记录。
 */

/** 路径片段 → 资源名 */
const RESOURCE_MAP: Record<string, string> = {
  users: 'user',
  roles: 'role',
  services: 'service',
  permissions: 'permission',
  invites: 'invite',
  announcements: 'announcement',
  categories: 'category',
  products: 'product',
  drama: 'drama',
  terminal: 'terminal',
  auth: 'auth',
  metrics: 'metric',
  models: 'model',
  openclaw: 'config',
  audit: 'audit',
  health: 'system',
};

/** 路径末段 → 具体动作（优先级高于按 HTTP 方法推断） */
const LAST_SEGMENT_ACTION: Record<string, string> = {
  login: 'login',
  logout: 'logout',
  refresh: 'refreshToken',
  register: 'register',
  batch: 'batch',
  validate: 'validate',
  revoke: 'revoke',
  read: 'read',
  export: 'export',
  status: 'updateStatus',
  role: 'updateRole',
  password: 'updatePassword',
  reset: 'reset',
  verify: 'verify',
  'mfa/setup': 'mfa_setup',
  'mfa/enable': 'mfa_enable',
  'mfa/disable': 'mfa_disable',
};

export interface InferredOp {
  action: string;
  resource: string;
  resourceId?: string;
  targetName?: string;
}

/** UUID / 纯数字 / 短十六进制都当作资源 ID */
const ID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$|^\d+$|^[0-9a-f]{16,}$/;

/**
 * 从请求推断业务语义。
 *
 * 例：
 *   PATCH /api/v1/admin/users/<uuid>/role  → updateRole, user, <uuid>
 *   DELETE /api/v1/admin/invites/12        → delete, invite, 12
 *   POST   /api/v1/auth/login              → login, auth
 */
export function inferOperation(method: string, path: string): InferredOp {
  const clean = (path || '').split('?')[0].replace(/^\/api\/v\d+/, '');
  const segs = clean.split('/').filter(Boolean);

  let resource = 'unknown';
  for (const s of segs) {
    if (RESOURCE_MAP[s]) {
      resource = RESOURCE_MAP[s];
      break;
    }
  }

  // 资源 ID：路径里第一个像 ID 的片段
  const resourceId = segs.find(s => ID_PATTERN.test(s));

  // 动作：优先看最后一个非 ID 片段是否有专门映射
  const lastNonId = [...segs].reverse().find(s => s !== resourceId);
  let action: string;
  if (lastNonId && LAST_SEGMENT_ACTION[lastNonId]) {
    action = LAST_SEGMENT_ACTION[lastNonId];
  } else {
    const m = (method || '').toUpperCase();
    action = m === 'POST' ? 'create' : m === 'PUT' || m === 'PATCH' ? 'update' : m === 'DELETE' ? 'delete' : 'read';
  }

  return { action, resource, resourceId };
}

/** 具备高风险特征的资源 */
const SENSITIVE_RESOURCES = new Set(['role', 'permission', 'user', 'audit', 'service']);

/** 破坏性/提权类动作 */
const HIGH_RISK_ACTIONS = new Set([
  'delete',
  'batch',
  'revoke',
  'updateRole',
  'mfa_disable',
  'purge',
  'cleanup',
]);

/** 需要重点留意的动作 */
const MEDIUM_RISK_ACTIONS = new Set([
  'create',
  'update',
  'updateStatus',
  'updatePassword',
  'reset',
  'batchCreate',
]);

/**
 * 计算风险等级。
 *
 * critical —— 删除敏感资源、批量的敏感操作
 * high     —— 删除普通资源、改角色、撤权限、关闭 MFA、批量操作
 * medium   —— 常规写操作（创建/更新）
 * low      —— 登录、查看、导出等
 */
export function computeSeverity(op: {
  action?: string;
  resource?: string;
  status?: string;
  method?: string;
}): string {
  const action = op.action || '';
  const resource = op.resource || '';
  const method = (op.method || '').toUpperCase();
  const failed = op.status === 'failure';

  // 写操作失败也要升一级，因为失败的删除往往意味着有人在做不该做的事
  if (method === 'DELETE' && SENSITIVE_RESOURCES.has(resource)) return 'critical';
  if (action === 'batch' && SENSITIVE_RESOURCES.has(resource)) return 'critical';
  if (action === 'delete' && SENSITIVE_RESOURCES.has(resource)) return 'critical';

  if (method === 'DELETE') return 'high';
  if (HIGH_RISK_ACTIONS.has(action)) return 'high';
  if (failed && method !== 'GET') return 'high';

  // 登录/登出成功属于日常行为，不该和「改权限」一个风险等级；
  // 失败路径已在上面升到 high，正好对应撞库、暴力破解这类场景。
  if (['login', 'logout', 'refreshToken', 'read'].includes(action)) return 'low';

  if (MEDIUM_RISK_ACTIONS.has(action)) return 'medium';
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') return 'medium';

  return 'low';
}

/** 会被替换掉的敏感字段名（小写比较） */
const SENSITIVE_KEYS = new Set([
  'password',
  'oldpassword',
  'newpassword',
  'confirmpassword',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'clientsecret',
  'apikey',
  'api_key',
  'privatekey',
  'totpsecret',
  'mfasecret',
  'recoverycode',
]);

/**
 * 清洗掉对象里的敏感字段。
 *
 * 审计要「详细」，但绝不能把密码、密钥、Token 原文写进日志表 ——
 * 那等于把审计系统变成凭据泄漏源。递归处理，深层对象同样生效。
 */
export function sanitize(input: any, depth = 0): any {
  if (depth > 6 || input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.slice(0, 100).map(v => sanitize(v, depth + 1));
  }
  if (typeof input === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(input)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = v ? '***' : v;
      } else if (typeof v === 'string' && v.length > 2000) {
        // 长文本截断，避免日志表被大 payload 撑爆
        out[k] = v.slice(0, 2000) + '…(truncated)';
      } else {
        out[k] = sanitize(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof input === 'string' && input.length > 2000) {
    return input.slice(0, 2000) + '…(truncated)';
  }
  return input;
}

/**
 * 从对象里挑出指定字段，用于生成变更快照。
 *
 * 直接存整个实体有两个问题：会把密码哈希、refreshToken 之类的敏感列带进日志，
 * 而且字段一多前端根本看不出哪里变了。只留审计关心的字段。
 */
export function pick(obj: any, keys: string[]): Record<string, any> | null {
  if (!obj) return null;
  const out: Record<string, any> = {};
  for (const k of keys) {
    if (obj[k] !== undefined) out[k] = obj[k] instanceof Date ? obj[k].toISOString() : obj[k];
  }
  return out;
}

/**
 * 计算两个快照之间的差异，只返回真正变化的字段。
 *
 * 返回形如 { role: { from: 'user', to: 'admin' } }，前端可以直接渲染成
 * 「role: user → admin」，比让用户自己对两坨 JSON 强得多。
 */
export function diffObject(
  before: Record<string, any> | null,
  after: Record<string, any> | null,
): Record<string, { from: any; to: any }> {
  const out: Record<string, { from: any; to: any }> = {};
  if (!before || !after) return out;
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    const a = before[k];
    const b = after[k];
    const sa = typeof a === 'object' ? JSON.stringify(a) : String(a ?? '');
    const sb = typeof b === 'object' ? JSON.stringify(b) : String(b ?? '');
    if (sa !== sb) out[k] = { from: a ?? null, to: b ?? null };
  }
  return out;
}

/**
 * 该请求是否值得写入审计日志。
 *
 * 原则：所有写操作都记；读操作只记真正有审计价值的（导出、终端、敏感查询），
 * 避免高频无意义请求把库灌满。
 */
export function shouldAudit(method: string, path: string, body?: any): boolean {
  const m = (method || '').toUpperCase();
  const clean = (path || '').split('?')[0];

  // 基础设施端点不记
  if (clean.startsWith('/health') || clean.includes('/metrics/record')) return false;
  if (clean.startsWith('/socket.io')) return false;

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) {
    // 高频无意义写操作：标记已读
    if (/\/announcements\/\d+\/read$/.test(clean)) return false;
    // 短剧工坊导入外部小说是分片上传：一本长篇上百片，逐片落库只会灌满审计日志。
    // 只有最后一片（last=true，真正落盘建索引的那一片）算一次「导入」。
    if (/\/drama\/projects\/[^/]+\/source\/upload$/.test(clean) && body?.last !== true) {
      return false;
    }
    return true;
  }

  if (m === 'GET') {
    // 敏感读操作：导出、终端访问
    if (clean.includes('/export')) return true;
    if (clean.includes('/terminal')) return true;
    return false;
  }

  return false;
}
