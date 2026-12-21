/**
 * 操作审计服务
 *
 * 职责：
 *   1. 记录 —— 业务层标注语义（log），拦截器补齐请求事实后统一落库（persist）
 *   2. 查询 —— 多维筛选、关键字检索、单条详情
 *   3. 分析 —— 多维度统计聚合
 *   4. 导出 —— CSV
 *   5. 完整性 —— 链式哈希校验，发现日志被改写或缺段
 */
import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, In, MoreThan } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { AuditLog } from './entities/audit-log.entity';
import { AuditGateway } from './gateways/audit.gateway';
import { auditAls, AuditContext } from './audit-context';
import { computeSeverity, inferOperation, sanitize } from './audit-rules';
import { getClientIp } from '../common/utils/ip.util';

const RESOURCE_LABELS: Record<string, string> = {
  user: '用户',
  role: '角色',
  service: '服务',
  permission: '权限',
  invite: '邀请码',
  announcement: '公告',
  category: '分类',
  product: '产品',
  drama: '短剧',
  terminal: '终端',
  auth: '认证',
  metric: '指标',
  model: '模型',
  config: '配置',
  audit: '审计',
  system: '系统',
};

const ACTION_LABELS: Record<string, string> = {
  create: '创建',
  update: '更新',
  delete: '删除',
  login: '登录',
  logout: '登出',
  register: '注册',
  refreshToken: '刷新令牌',
  updateRole: '修改角色',
  updateStatus: '变更状态',
  updatePassword: '修改密码',
  batch: '批量操作',
  batchCreate: '批量创建',
  revoke: '撤销权限',
  validate: '校验',
  read: '查看',
  export: '导出',
  reset: '重置',
  purge: '清理日志',
  mfa_setup: '开启两步验证',
  mfa_enable: '启用两步验证',
  mfa_disable: '关闭两步验证',
  login_mfa_challenge: '两步验证挑战',
  login_failed: '登录失败',
};

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog) private repo: Repository<AuditLog>,
    @InjectDataSource() private dataSource: DataSource,
    private auditGateway: AuditGateway,
  ) {}

  /** The audit userId is the operator; resourceId identifies the affected account. */
  async workshopChanges(targetId: string) {
    if (typeof targetId !== 'string' || !targetId.trim()) throw new BadRequestException('缺少目标用户');
    const rows = await this.repo.find({
      where: {
        resource: 'permission', resourceId: targetId,
        targetName: In(['drama', 'meme']), action: In(['create', 'update', 'revoke']),
      },
      select: ['id', 'createdAt', 'userId', 'operatorName', 'targetName', 'action', 'status', 'before', 'after', 'details'],
      order: { createdAt: 'DESC', id: 'DESC' }, take: 30,
    });
    const level = (value: unknown) => value === 'read' || value === 'write' || value === 'admin' || value === null ? value : 'unknown';
    const snapshot = (raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('level' in raw)) return null;
      const grant = level(raw.level);
      return grant === 'unknown' ? null : { level: grant };
    };
    return rows.map(row => {
      const details = row.details as Record<string, unknown> | null;
      const outcome = details?.outcome;
      return {
        id: row.id, createdAt: row.createdAt, actorId: row.userId, operatorName: row.operatorName,
        targetUserId: targetId, app: row.targetName, action: row.action, status: row.status,
        before: snapshot(row.before),
        after: outcome === 'write_completed' ? snapshot(row.after) : null,
        requestedLevel: level(details?.requestedLevel),
        outcome: outcome === 'write_completed' || outcome === 'write_error' || outcome === 'snapshot_error' ? outcome : null,
      };
    });
  }

  /** 该库是否支持链式完整性（只有 PostgreSQL 有 advisory lock） */
  private get supportsChain(): boolean {
    return this.dataSource?.options?.type === 'postgres';
  }

  // ==================================================================
  // 记录
  // ==================================================================

  /**
   * 业务层记录入口。
   *
   * 调用点有一堆是 `await this.audit.log({...}).catch(() => {})`，所以必须
   * 永远返回一个对象，不能让调用方因为拿到 null 而炸掉。
   */
  async log(data: Partial<AuditLog>): Promise<any> {
    const ctx = auditAls.getStore();

    // 有请求上下文：只做标注，由拦截器在响应结束后合并请求事实统一落库
    if (ctx) {
      ctx.meta = { ...ctx.meta, ...this.stripUndefined(data as any) };
      ctx.hasBusinessLog = true;
      return { deferred: true, requestId: ctx.requestId };
    }

    // 无请求上下文（定时任务 / 启动脚本 / 种子数据）：直接落库
    return this.write({ ...data, source: data.source || 'system' });
  }

  private stripUndefined(obj: Record<string, any>): Record<string, any> {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  /**
   * 由拦截器调用：把「请求事实」与「业务标注」合并成一条完整记录。
   *
   * 全程吞异常 —— 审计写失败绝不能影响已经返回给用户的响应。
   */
  async persistFromRequest(req: any, res: any, ctx: AuditContext): Promise<void> {
    try {
      const m = ctx.meta || {};
      const err = ctx.error;
      const inferred = inferOperation(req.method, req.originalUrl || req.url || '');
      const statusCode = err ? err.status || err.statusCode || 500 : res?.statusCode || 200;

      const payload: Partial<AuditLog> = {
        ...(m as any),
        userId: m.userId ?? req.user?.id ?? null,
        // 登录类接口是 @Public 的，拦截器拿不到 req.user，只能靠业务埋点给的
        // userId / details.username 反推操作者名，否则日志里全是「匿名」
        operatorName:
          m.operatorName ??
          req.user?.nickname ??
          req.user?.username ??
          (m.userId ? m.details?.username || '未知用户' : '匿名'),
        operatorRole: m.operatorRole ?? req.user?.role ?? m.details?.role ?? null,
        action: m.action || inferred.action,
        resource: m.resource || inferred.resource,
        resourceId: m.resourceId ?? inferred.resourceId ?? null,
        targetName: m.targetName ?? inferred.targetName ?? null,
        method: req.method,
        path: (req.originalUrl || req.url || '').split('?')[0],
        statusCode,
        status: err || statusCode >= 400 ? 'failure' : 'success',
        errorMessage: err ? String(err.message || err).slice(0, 1000) : null,
        durationMs: Date.now() - ctx.startAt,
        ip: m.ip || getClientIp(req),
        userAgent: (m.userAgent || req.headers?.['user-agent'] || '').slice(0, 500) || null,
        source: m.source || 'web',
        requestId: ctx.requestId,
      };

      payload.severity = m.severity || computeSeverity(payload as any);
      await this.write(payload);
    } catch (e: any) {
      this.logger.warn(`审计落库失败: ${e?.message}`);
    }
  }

  /** 真正写库 + 广播 */
  async write(payload: Partial<AuditLog>): Promise<AuditLog | null> {
    const data: Partial<AuditLog> = {
      ...payload,
      details: payload.details === undefined ? null : sanitize(payload.details),
      before: payload.before === undefined ? null : sanitize(payload.before),
      after: payload.after === undefined ? null : sanitize(payload.after),
    };

    const saved = this.supportsChain
      ? await this.writeWithChain(data)
      : await this.repo.save(this.repo.create(data));

    try {
      this.auditGateway.broadcastNewLog(saved);
    } catch {
      /* 广播失败不影响落库 */
    }
    return saved;
  }

  /**
   * 带链式哈希的写入。
   *
   * 用事务级 advisory lock 串行化，保证 seq 与 prevHash 严格对应上一条，
   * 这样校验时任何一条被改动或删除都会导致链断裂，能立刻定位。
   */
  private async writeWithChain(data: Partial<AuditLog>): Promise<AuditLog> {
    return this.dataSource.transaction(async manager => {
      // 同一时间只允许一个审计写入，代价是几十毫秒的排队，换来链条严格单调
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext('cdzl_audit_chain'))`);

      const prevRows = await manager.query(
        `SELECT seq, "integrityHash" FROM audit_logs ORDER BY seq DESC NULLS LAST LIMIT 1`,
      );
      const prevSeq = prevRows?.[0]?.seq ? BigInt(prevRows[0].seq) : 0n;
      const prevHash = prevRows?.[0]?.integrityHash || '';
      const seq = (prevSeq + 1n).toString();
      const id = randomUUID();

      const hash = this.computeHash(prevHash, { ...data, id, seq });

      const entity = manager.create(AuditLog, {
        ...data,
        id,
        seq,
        integrityHash: hash,
      } as any);

      return manager.save(entity);
    });
  }

  /**
   * 计算本条记录的完整性摘要。
   *
   * 覆盖「谁、对什么、做了什么、结果如何、变更内容」这些审计关键事实，
   * 任何一个被改动都会让重算结果与库里的值对不上。
   */
  private computeHash(prevHash: string, p: any): string {
    const canonical = JSON.stringify([
      prevHash,
      p.id ?? '',
      p.seq ?? '',
      p.userId ?? '',
      p.action ?? '',
      p.resource ?? '',
      p.resourceId ?? '',
      p.status ?? '',
      p.path ?? '',
      p.details ?? null,
      p.before ?? null,
      p.after ?? null,
    ]);
    return createHash('sha256').update(canonical).digest('hex');
  }

  // ==================================================================
  // 查询
  // ==================================================================

  /** 构建筛选条件（查询与导出共用，避免两处口径不一致） */
  private applyFilters(qb: any, q: any) {
    if (q.userId) qb.andWhere('log.userId = :userId', { userId: q.userId });
    if (q.action) qb.andWhere('log.action = :action', { action: q.action });
    if (q.resource) qb.andWhere('log.resource = :resource', { resource: q.resource });
    if (q.source) qb.andWhere('log.source = :source', { source: q.source });
    if (q.status) qb.andWhere('log.status = :status', { status: q.status });
    if (q.severity) qb.andWhere('log.severity = :severity', { severity: q.severity });
    if (q.method) qb.andWhere('log.method = :method', { method: q.method });
    if (q.resourceId) qb.andWhere('log.resourceId = :resourceId', { resourceId: q.resourceId });
    if (q.ip) qb.andWhere('log.ip = :ip', { ip: q.ip });
    if (q.requestId) qb.andWhere('log.requestId = :requestId', { requestId: q.requestId });

    if (q.startDate) qb.andWhere('log.createdAt >= :startDate', { startDate: new Date(q.startDate) });
    if (q.endDate) {
      const end = new Date(q.endDate);
      end.setHours(23, 59, 59, 999);
      qb.andWhere('log.createdAt <= :endDate', { endDate: end });
    }

    // 关键字：一次性搜操作者、对象名、资源ID、IP、路径、失败原因、详情 JSON
    // 用 LOWER() LIKE 而不是 ILIKE，SQLite（本地开发）也能跑同一套语句
    if (q.keyword) {
      const kw = `%${String(q.keyword).trim().toLowerCase()}%`;
      qb.andWhere(
        `(
          LOWER(COALESCE(log."operatorName", '')) LIKE :kw OR
          LOWER(COALESCE(log."targetName", '')) LIKE :kw OR
          LOWER(COALESCE(log."resourceId", '')) LIKE :kw OR
          LOWER(COALESCE(log.ip, '')) LIKE :kw OR
          LOWER(COALESCE(log.path, '')) LIKE :kw OR
          LOWER(COALESCE(log."errorMessage", '')) LIKE :kw OR
          LOWER(log.action) LIKE :kw OR
          LOWER(CAST(log.details AS text)) LIKE :kw
        )`,
        { kw },
      );
    }
    return qb;
  }

  /** 分页查询操作日志 */
  async findAll(query: {
    page?: number;
    limit?: number;
    userId?: string;
    action?: string;
    resource?: string;
    source?: string;
    status?: string;
    severity?: string;
    method?: string;
    resourceId?: string;
    ip?: string;
    requestId?: string;
    keyword?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortOrder?: string;
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));

    const qb = this.repo.createQueryBuilder('log').leftJoinAndSelect('log.user', 'user');
    this.applyFilters(qb, query);

    const sortable = ['createdAt', 'durationMs', 'severity', 'statusCode'];
    const sortBy = sortable.includes(query.sortBy || '') ? query.sortBy! : 'createdAt';
    const order = (query.sortOrder || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    qb.orderBy(`log.${sortBy}`, order).addOrderBy('log.seq', 'DESC');

    qb.skip((page - 1) * limit).take(limit);
    const [data, total] = await qb.getManyAndCount();
    return { data: data.map(d => this.decorate(d)), total, page, limit };
  }

  /** 单条详情（详情页会顺带取出同一次请求的其他记录） */
  async findOne(id: string) {
    const log = await this.repo.findOne({ where: { id }, relations: ['user'] });
    if (!log) throw new NotFoundException('审计记录不存在');
    let related: AuditLog[] = [];
    if (log.requestId) {
      related = await this.repo.find({
        where: { requestId: log.requestId },
        order: { seq: 'ASC' },
      });
      related = related.filter(r => r.id !== log.id);
    }
    return { ...this.decorate(log), related: related.map(r => this.decorate(r)) };
  }

  /** 给前端补上中文标签，省得每个页面自己维护映射表 */
  private decorate(log: AuditLog) {
    return {
      ...log,
      actionLabel: ACTION_LABELS[log.action] || log.action,
      resourceLabel: RESOURCE_LABELS[log.resource] || log.resource,
    };
  }

  /** 筛选项枚举：前端下拉框直接用它，不需要硬编码 */
  async getFilterOptions(range?: { startDate?: string; endDate?: string }) {
    const base = this.repo.createQueryBuilder('log');
    this.applyFilters(base, range || {});

    const actions = await base
      .clone()
      .select('log.action', 'value')
      .addSelect('COUNT(*)', 'count')
      .groupBy('log.action')
      .orderBy('count', 'DESC')
      .getRawMany();

    const resources = await base
      .clone()
      .select('log.resource', 'value')
      .addSelect('COUNT(*)', 'count')
      .groupBy('log.resource')
      .orderBy('count', 'DESC')
      .getRawMany();

    return {
      actions: actions.map(r => ({
        value: r.value,
        label: ACTION_LABELS[r.value] || r.value,
        count: parseInt(r.count, 10),
      })),
      resources: resources.map(r => ({
        value: r.value,
        label: RESOURCE_LABELS[r.value] || r.value,
        count: parseInt(r.count, 10),
      })),
      statuses: [
        { value: 'success', label: '成功' },
        { value: 'failure', label: '失败' },
      ],
      severities: [
        { value: 'low', label: '低' },
        { value: 'medium', label: '中' },
        { value: 'high', label: '高' },
        { value: 'critical', label: '严重' },
      ],
    };
  }

  // ==================================================================
  // 统计
  // ==================================================================

  /** 统计聚合 */
  async getStats(query: { startDate?: string; endDate?: string; userId?: string }) {
    const build = (select: string, alias: string) => {
      const qb = this.repo.createQueryBuilder('log').select(select, alias).addSelect('COUNT(*)', 'count');
      this.applyFilters(qb, query);
      // 按出现次数倒序，前端图表不必再排序
      return qb.groupBy(select).orderBy('count', 'DESC');
    };

    const byAction = await build('log.action', 'action').getRawMany();
    const byResource = await build('log.resource', 'resource').getRawMany();
    const bySource = await build('log.source', 'source').getRawMany();
    const byStatus = await build('log.status', 'status').getRawMany();
    const bySeverity = await build('log.severity', 'severity').getRawMany();

    // 按用户（Top 10）
    // 注意：GROUP BY 必须用完整表达式而不是别名 —— PG 里别名可能和真实列名
    // （user.username）撞车，会报 "must appear in the GROUP BY clause"。
    const userExpr = `COALESCE(log."operatorName", user.nickname, user.username, '匿名/系统')`;
    const userQb = this.repo
      .createQueryBuilder('log')
      .leftJoin('log.user', 'user')
      .select(userExpr, 'username')
      .addSelect('COUNT(*)', 'count');
    this.applyFilters(userQb, query);
    const byUser = await userQb.groupBy(userExpr).orderBy('count', 'DESC').limit(10).getRawMany();

    // 按 IP（Top 10）—— 异常来源追踪
    const ipQb = this.repo
      .createQueryBuilder('log')
      .select('log.ip', 'ip')
      .addSelect('COUNT(*)', 'count');
    this.applyFilters(ipQb, query);
    const byIp = await ipQb.groupBy('log.ip').orderBy('count', 'DESC').limit(10).getRawMany();

    // 按日趋势（GROUP BY 用完整表达式，避免与列名/类型名冲突）
    const dateExpr = `TO_CHAR(log."createdAt", 'YYYY-MM-DD')`;
    const dateQb = this.repo
      .createQueryBuilder('log')
      .select(dateExpr, 'date')
      .addSelect('COUNT(*)', 'count')
      .addSelect(`COUNT(*) FILTER (WHERE log.status = 'failure')`, 'failCount');
    this.applyFilters(dateQb, query);
    if (!query.startDate) dateQb.andWhere(`log."createdAt" >= NOW() - INTERVAL '30 days'`);
    const byDate = await dateQb
      .groupBy(dateExpr)
      .orderBy(dateExpr, 'ASC')
      .getRawMany();

    // 按小时分布（找出非工作时间的可疑操作）
    const hourExpr = `EXTRACT(HOUR FROM log."createdAt")`;
    const hourQb = this.repo
      .createQueryBuilder('log')
      .select(hourExpr, 'hour')
      .addSelect('COUNT(*)', 'count');
    this.applyFilters(hourQb, query);
    const byHour = await hourQb.groupBy(hourExpr).orderBy(hourExpr, 'ASC').getRawMany();

    // 总数与失败数
    const totalQb = this.repo.createQueryBuilder('log');
    this.applyFilters(totalQb, query);
    const total = await totalQb.getCount();

    const failQb = this.repo.createQueryBuilder('log').andWhere(`log.status = 'failure'`);
    this.applyFilters(failQb, query);
    const failureTotal = await failQb.getCount();

    const criticalQb = this.repo
      .createQueryBuilder('log')
      .andWhere(`log.severity IN ('high','critical')`);
    this.applyFilters(criticalQb, query);
    const highRiskTotal = await criticalQb.getCount();

    // 今日统计（不受筛选影响，用于顶部卡片）
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayQb = this.repo.createQueryBuilder('log').andWhere('log.createdAt >= :today', { today });
    const todayTotal = await todayQb.getCount();
    const todayFail = await todayQb.clone().andWhere(`log.status = 'failure'`).getCount();
    const todayUsers = await todayQb
      .clone()
      .select('COUNT(DISTINCT log."operatorName")', 'c')
      .getRawOne();

    return {
      total,
      failureTotal,
      highRiskTotal,
      successRate: total > 0 ? Number((((total - failureTotal) / total) * 100).toFixed(1)) : 100,
      today: {
        total: todayTotal,
        failure: todayFail,
        operators: parseInt(todayUsers?.c || '0', 10),
      },
      byAction: byAction.map(r => ({ action: r.action, label: ACTION_LABELS[r.action] || r.action, count: parseInt(r.count, 10) })),
      byResource: byResource.map(r => ({ resource: r.resource, label: RESOURCE_LABELS[r.resource] || r.resource, count: parseInt(r.count, 10) })),
      bySource: bySource.map(r => ({ source: r.source || 'unknown', count: parseInt(r.count, 10) })),
      byStatus: byStatus.map(r => ({ status: r.status || 'success', count: parseInt(r.count, 10) })),
      bySeverity: bySeverity.map(r => ({ severity: r.severity || 'low', count: parseInt(r.count, 10) })),
      byUser: byUser.map(r => ({ username: r.username, count: parseInt(r.count, 10) })),
      byIp: byIp.map(r => ({ ip: r.ip || 'unknown', count: parseInt(r.count, 10) })),
      byDate: byDate.map(r => ({ date: r.date, count: parseInt(r.count, 10), failCount: parseInt(r.failCount || '0', 10) })),
      byHour: byHour.map(r => ({ hour: Number(r.hour), count: parseInt(r.count, 10) })),
    };
  }

  // ==================================================================
  // 导出
  // ==================================================================

  /** 导出 CSV（默认上限 5 万条，避免一次拉爆内存） */
  async exportCsv(query: any): Promise<string> {
    const qb = this.repo.createQueryBuilder('log').leftJoinAndSelect('log.user', 'user');
    this.applyFilters(qb, query);
    qb.orderBy('log.createdAt', 'DESC').take(50000);
    const rows = await qb.getMany();

    const header = [
      '时间',
      '操作者',
      '角色',
      '操作',
      '资源类型',
      '资源ID',
      '对象名称',
      '结果',
      '风险等级',
      'HTTP方法',
      '请求路径',
      '状态码',
      '耗时(ms)',
      '来源',
      'IP',
      'UserAgent',
      '失败原因',
      '变更前',
      '变更后',
      '详情',
      '请求ID',
    ];

    const esc = (v: any) => {
      if (v === null || v === undefined) return '';
      const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.createdAt ? new Date(r.createdAt).toLocaleString('zh-CN', { hour12: false }) : '',
          r.operatorName || r.user?.username || '系统',
          r.operatorRole || '',
          ACTION_LABELS[r.action] || r.action,
          RESOURCE_LABELS[r.resource] || r.resource,
          r.resourceId || '',
          r.targetName || '',
          r.status === 'failure' ? '失败' : '成功',
          r.severity || '',
          r.method || '',
          r.path || '',
          r.statusCode ?? '',
          r.durationMs ?? '',
          r.source || '',
          r.ip || '',
          r.userAgent || '',
          r.errorMessage || '',
          r.before ? JSON.stringify(r.before) : '',
          r.after ? JSON.stringify(r.after) : '',
          r.details ? JSON.stringify(r.details) : '',
          r.requestId || '',
        ]
          .map(esc)
          .join(','),
      );
    }
    // BOM 让 Excel 正确识别 UTF-8 中文
    return '\uFEFF' + lines.join('\r\n');
  }

  // ==================================================================
  // 完整性校验
  // ==================================================================

  /**
   * 校验日志链条是否完整。
   *
   * 逐条按 seq 重算哈希，与库中存的值比对：
   *   - 值对不上 → 这条记录被改过
   *   - seq 不连续 → 中间的记录被删掉了
   */
  async verifyIntegrity(limit = 5000) {
    if (!this.supportsChain) {
      return { supported: false, checked: 0, valid: true, message: '当前数据库不支持链式校验' };
    }

    const rows: any[] = await this.repo.query(
      `SELECT * FROM audit_logs WHERE seq IS NOT NULL ORDER BY seq ASC LIMIT $1`,
      [limit],
    );

    const broken: any[] = [];
    let prevHash = '';
    let prevSeq = 0n;

    for (const r of rows) {
      const seq = BigInt(r.seq);
      if (prevSeq !== 0n && seq !== prevSeq + 1n) {
        broken.push({
          id: r.id,
          seq: r.seq,
          reason: '序号不连续（可能被删除）',
          expectedSeq: (prevSeq + 1n).toString(),
        });
      }
      const expected = this.computeHash(prevHash, {
        id: r.id,
        seq: r.seq,
        userId: r.userId,
        action: r.action,
        resource: r.resource,
        resourceId: r.resourceId,
        status: r.status,
        path: r.path,
        details: r.details,
        before: r.before,
        after: r.after,
      });
      if (r.integrityHash && r.integrityHash !== expected) {
        broken.push({ id: r.id, seq: r.seq, reason: '内容与校验值不符（可能被篡改）' });
      }
      prevHash = r.integrityHash || expected;
      prevSeq = seq;
    }

    return {
      supported: true,
      checked: rows.length,
      valid: broken.length === 0,
      broken,
      firstSeq: rows[0]?.seq ?? null,
      lastSeq: rows[rows.length - 1]?.seq ?? null,
    };
  }

  // ==================================================================
  // 保留策略
  // ==================================================================

  /**
   * 清理过期日志。
   *
   * 强制 dryRun 先看数量，确认后才真删 —— 审计日志误删是不可逆事故。
   * 另外强烈不建议清空：链条会断，完整性校验会报缺段。
   */
  async purge(beforeDate: string, dryRun: boolean) {
    if (!beforeDate) throw new BadRequestException('必须指定截止日期');
    const cutoff = new Date(beforeDate);
    if (isNaN(cutoff.getTime())) throw new BadRequestException('截止日期格式不正确');

    const count = await this.repo.count({ where: { createdAt: MoreThan(new Date(0)) } });
    const targetQb = this.repo
      .createQueryBuilder('log')
      .where('log.createdAt < :cutoff', { cutoff });
    const willDelete = await targetQb.getCount();

    if (dryRun) {
      return { dryRun: true, willDelete, total: count, cutoff: cutoff.toISOString() };
    }

    const res = await targetQb.delete().execute();
    return { dryRun: false, deleted: res.affected || 0, cutoff: cutoff.toISOString() };
  }
}
