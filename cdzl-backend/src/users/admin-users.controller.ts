/**
 * 管理后台 - 用户管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/users            — 用户列表（分页、筛选、搜索）
 *   GET    /admin/users/stats      — 用户统计
 *   GET    /admin/users/:id        — 用户详情
 *   GET    /admin/users/:id/detail — 用户详情（含 Token、用量、登录历史）
 *   POST   /admin/users            — 创建用户
 *   POST   /admin/users/batch      — 批量操作
 *   PUT    /admin/users/:id        — 更新用户
 *   PATCH  /admin/users/:id/role   — 修改用户角色
 *   PATCH  /admin/users/:id/status — 启用/禁用用户
 *   DELETE /admin/users/:id        — 删除用户
 */
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query, Req, Logger,
  BadRequestException, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UsersService } from './users.service';
import { AuditService } from '../audit/audit.service';
import { User, UserRole } from './entities/user.entity';
import { CreateUserDto, UpdateUserDto, QueryUsersDto } from './dto/create-user.dto';
import { pick, diffObject } from '../audit/audit-rules';
import { Roles } from '../common/guards/jwt-auth.guard';
import { resourceBalances } from '../resources/balances';

/** 用户审计快照字段：只留决定权限与身份的字段，password 等敏感列不落日志 */
const USER_SNAPSHOT_FIELDS = ['username', 'nickname', 'email', 'role', 'roleId', 'isActive', 'mfaEnabled'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@ApiTags('管理后台 - 用户管理')
@ApiBearerAuth()
@Controller('admin/users')
@Roles('admin', 'maintainer')
export class AdminUsersController {
  private readonly logger = new Logger(AdminUsersController.name);

  constructor(
    private svc: UsersService,
    private audit: AuditService,
    private config: ConfigService,
    @InjectDataSource() private db: DataSource,
  ) {}

  @Get()
  @ApiOperation({ summary: '用户列表（分页、筛选、搜索）' })
  @ApiResponse({ status: 200, description: '返回用户列表及分页信息' })
  findAll(@Query() query: QueryUsersDto, @Req() req: any) {
    const user = req.user;
    const isAdmin = user?.role === 'admin' || user?.role === 'maintainer';
    // 非管理员只能看到自己（用于令牌创建等场景的关联用户下拉框）
    return this.svc.findAll({ ...query, selfUserId: isAdmin ? undefined : user?.id });
  }

  @Get('stats')
  @ApiOperation({ summary: '用户统计' })
  @ApiResponse({ status: 200, description: '返回用户总数、活跃数、按角色统计' })
  getStats() { return this.svc.getStats(); }

  @Get(':id')
  @ApiOperation({ summary: '用户详情' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '用户详情' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  @Post()
  @ApiOperation({ summary: '创建用户' })
  @ApiResponse({ status: 201, description: '创建成功' })
  @ApiResponse({ status: 409, description: '用户名或邮箱已存在' })
  async create(@Body() body: CreateUserDto, @Req() req: any) {
    const result = await this.svc.create(body as any);
    await this.audit.log({
      action: 'create',
      resource: 'user',
      resourceId: result.id,
      targetName: result.username,
      after: pick(result, USER_SNAPSHOT_FIELDS),
      details: { createdBy: req.user?.username },
    }).catch(() => {});
    return result;
  }

  @Put(':id')
  @ApiOperation({ summary: '更新用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  async update(@Param('id') id: string, @Body() body: UpdateUserDto, @Req() req: any) {
    // 先取旧值，才能算出「改了什么」，否则审计只能看到提交上来的字段
    const before = await this.svc.findOne(id).catch(() => null);
    const result = await this.svc.update(id, body as any);
    const beforeSnap = pick(before, USER_SNAPSHOT_FIELDS);
    const afterSnap = pick(result, USER_SNAPSHOT_FIELDS);
    await this.audit.log({
      action: 'update',
      resource: 'user',
      resourceId: id,
      targetName: before?.username || before?.nickname || id,
      before: beforeSnap,
      after: afterSnap,
      details: { changed: diffObject(beforeSnap, afterSnap), submitted: Object.keys(body || {}) },
    }).catch(() => {});
    return result;
  }

  @Patch(':id/role')
  @ApiOperation({ summary: '修改用户角色（支持 roleId 或旧 role 字符串）' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '角色修改成功' })
  async updateRole(
    @Param('id') id: string,
    @Body('role') role: UserRole,
    @Body('roleId') roleId: string,
    @Req() req: any,
  ) {
    const before = await this.svc.findOne(id).catch(() => null);
    let result;
    if (roleId) {
      result = await this.svc.updateRoleByRoleId(id, roleId);
    } else {
      result = await this.svc.updateRole(id, role);
    }
    // 改角色等于改权限边界，单独记一条高危日志
    await this.audit.log({
      action: 'updateRole',
      resource: 'user',
      resourceId: id,
      targetName: before?.username || before?.nickname || id,
      severity: 'high',
      before: { role: before?.role, roleId: before?.roleId },
      after: { role: result?.role ?? role, roleId: result?.roleId ?? roleId },
      details: { targetUser: before?.username },
    }).catch(() => {});
    return result;
  }

  @Patch(':id/status')
  @ApiOperation({ summary: '启用/禁用用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '状态修改成功' })
  async updateStatus(@Param('id') id: string, @Body('isActive') isActive: boolean, @Req() req: any) {
    const before = await this.svc.findOne(id).catch(() => null);
    const result = await this.svc.updateStatus(id, isActive);
    await this.audit.log({
      action: 'updateStatus',
      resource: 'user',
      resourceId: id,
      targetName: before?.username || before?.nickname || id,
      before: { isActive: before?.isActive },
      after: { isActive },
      details: { effect: isActive ? '已启用账号' : '已禁用账号' },
    }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  async remove(@Param('id') id: string, @Req() req: any) {
    // 删除后无法回查，必须在删之前留下完整快照
    const before = await this.svc.findOne(id).catch(() => null);
    const result = await this.svc.remove(id);
    await this.audit.log({
      action: 'delete',
      resource: 'user',
      resourceId: id,
      targetName: before?.username || before?.nickname || id,
      severity: 'critical',
      before: pick(before, USER_SNAPSHOT_FIELDS),
      details: { deletedUser: before?.username, deletedEmail: before?.email },
    }).catch(() => {});
    return result;
  }

  @Get(':id/detail')
  @ApiOperation({ summary: '用户详情（含 Token、用量、登录历史）' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '用户详情' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  async getUserDetail(@Param('id') id: string) {
    const user = await this.svc.findOne(id);

    // 查询关联的 Token（从 cdzl-models 服务）
    let tokens: any[] = [];
    let usage = { totalTokens: 0, totalCost: 0, todayTokens: 0, monthTokens: 0 };
    try {
      const modelsUrl = this.config.get<string>('MODELS_SERVICE_URL', 'http://localhost:18003');
      const tokenResp = await fetch(`${modelsUrl}/api/v1/models/tokens?linkedUserId=${id}&pageSize=100`);
      if (tokenResp.ok) {
        const tokenData = await tokenResp.json() as any;
        tokens = (tokenData.data || []).map((t: any) => ({
          id: t.id,
          name: t.name,
          key: t.key ? t.key.slice(0, 10) + '...' : '',
          status: t.status,
          models: t.models,
          remainQuota: t.remainQuota,
          usedQuota: t.usedQuota,
          unlimitedQuota: t.unlimitedQuota,
          lastUsedAt: t.lastUsedAt,
        }));

        // 查询用量统计
        const tokenIds = (tokenData.data || []).map((t: any) => t.id);
        if (tokenIds.length > 0) {
          const statsResp = await fetch(`${modelsUrl}/api/v1/models/logs/usage/stats-by-tokens?tokenIds=${tokenIds.join(',')}`);
          if (statsResp.ok) {
            usage = await statsResp.json() as any;
          }
        }
      }
    } catch (error: any) {
      this.logger.warn(`Failed to fetch tokens from cdzl-models: ${error.message}`);
    }

    // 查询登录历史（从审计日志）
    let loginHistory: any[] = [];
    try {
      const auditLogs = await this.audit.findAll({
        userId: id,
        action: 'login',
        page: 1,
        limit: 10,
      });
      loginHistory = (auditLogs.data || []).map((log: any) => ({
        ip: log.ip,
        userAgent: log.userAgent,
        time: log.createdAt,
      }));
    } catch {
      // 忽略审计日志查询失败
    }

    return { user, tokens, usage, loginHistory };
  }

  @Post('batch')
  @ApiOperation({ summary: '批量操作用户' })
  @ApiResponse({ status: 200, description: '批量操作结果' })
  async batchAction(@Body() body: { ids: string[]; action: string; value?: string }, @Req() req: any) {
    const result = await this.svc.batchAction(body.ids, body.action, body.value);
    await this.audit.log({
      action: 'batch',
      resource: 'user',
      severity: 'critical',
      targetName: `${body.ids.length} 个用户`,
      details: {
        batchAction: body.action,
        value: body.value,
        affected: body.ids.length,
        ids: body.ids,
        result,
      },
    }).catch(() => {});
    return result;
  }

  /**
   * 离职移交：把一个账号名下可转移的资源转给另一个账号。
   *
   * 转移：个人素材、生成记录、应用授权、待核对渲染、资源额度（目标取两者之和）。
   * 不转移：用量账本历史（留在原账号，原账号额度清零但保留行，外键因此仍然成立）、
   * 通知、偏好、审计日志、会话——这些属于个人身份或事实记录，跟着人走没有意义。
   * 短剧项目文件存放在 sidecar 的账号工作区里，属于文件系统迁移，不在本次范围。
   */
  /**
   * 用户全景档案：一页看完账号、权限、额度、用量、存储、待核对任务与审计。
   * 模型用量表由网关维护，与后端共库时才有；没建表就如实返回 available:false。
   */
  @Get(':id/panorama')
  @ApiOperation({ summary: '用户全景档案（账号/权限/额度/用量/存储/待核对/审计）' })
  async panorama(@Param('id') id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('用户 ID 不是合法 UUID');
    const account = await this.db.query(
      `SELECT id, username, nickname, email, role, "isActive",
              "createdAt"::text AS "createdAt", "lastLoginAt"::text AS "lastLoginAt"
       FROM users WHERE id = $1`, [id]);
    if (!account.length) throw new NotFoundException('用户不存在');

    const permissions = await this.db.query(
      `SELECT "serviceId", level, "grantedBy"::text AS "grantedBy", "updatedAt"::text AS "updatedAt"
       FROM service_permissions WHERE "userId" = $1 ORDER BY "serviceId"`, [id]);
    const budgets = await resourceBalances(this.db, id);

    const storage = await this.db.query(
      `SELECT count(*)::int AS assets, COALESCE(SUM("sizeBytes"),0)::text AS bytes
       FROM meme_assets WHERE "userId" = $1`, [id]);

    let modelUsage: { available: boolean; rows: any[] };
    try {
      const rows = await this.db.query(
        `SELECT kind, unit, count(*)::int AS events, COALESCE(SUM(quantity),0)::text AS quantity,
                COALESCE(SUM(rated_cost),0)::text AS "ratedCost"
         FROM resource_model_usage WHERE owner_id = $1
         GROUP BY kind, unit ORDER BY kind, unit`, [id]);
      modelUsage = { available: true, rows };
    } catch (error: any) {
      if (error?.code !== '42P01') throw error;
      modelUsage = { available: false, rows: [] };
    }

    const memeTasks = await this.db.query(
      `SELECT status, count(*)::int AS n FROM meme_generations
       WHERE "userId" = $1 AND status IN ('queued','processing') GROUP BY status`, [id]);
    const renders = await this.db.query(
      `SELECT project_id AS "projectId", episode, phase, task_id AS "taskId", spec, duration_seconds,
              created_at::text AS "createdAt"
       FROM resource_render_requests
       WHERE owner_id = $1 AND phase IN ('submitting','acknowledged','unconfirmed')
       ORDER BY created_at DESC LIMIT 20`, [id]);

    const audit = await this.audit.findAll({ userId: id, page: 1, limit: 10 });

    return {
      account: account[0],
      permissions,
      budgets,
      storage: storage[0],
      modelUsage,
      pending: { memeTasks, renders },
      audit: audit?.data ?? [],
    };
  }

  @Post(':id/transfer')
  @ApiOperation({ summary: '离职移交：把该账号的资源转交给另一个账号' })
  @ApiResponse({ status: 200, description: '移交结果与各项数量' })
  async transferOwnership(
    @Param('id') id: string,
    @Body() body: { targetId?: string; reason?: string },
    @Req() req: any,
  ) {
    const sourceId = String(id ?? '').trim();
    const targetId = String(body?.targetId ?? '').trim();
    const reason = String(body?.reason ?? '').trim();
    if (!UUID_RE.test(sourceId)) throw new BadRequestException('来源账号不是合法 UUID');
    if (!UUID_RE.test(targetId)) throw new BadRequestException('目标账号不是合法 UUID');
    if (sourceId === targetId) throw new BadRequestException('不能把资源移交给同一个账号');
    if (!reason || reason.length > 200) throw new BadRequestException('必须填写移交原因（1-200 字）');

    const outcome = await this.db.transaction('READ COMMITTED', async tx => {
      const [source] = await tx.query(
        `SELECT id, username, "isActive" FROM users WHERE id = $1 FOR UPDATE`, [sourceId]);
      const [target] = await tx.query(
        `SELECT id, username, "isActive" FROM users WHERE id = $1 FOR UPDATE`, [targetId]);
      if (!source) throw new NotFoundException('来源账号不存在');
      if (!target) throw new NotFoundException('目标账号不存在');
      if (!target.isActive) throw new BadRequestException('目标账号已停用，不能接收移交');

      const count = async (sql: string, args: any[]) =>
        (await tx.query(`${sql} RETURNING 1`, args)).length;
      const counts: Record<string, number> = {};

      counts.memeAssets = await count(
        `UPDATE meme_assets SET "userId" = $1 WHERE "userId" = $2`, [targetId, sourceId]);
      counts.memeGenerations = await count(
        `UPDATE meme_generations SET "userId" = $1 WHERE "userId" = $2`, [targetId, sourceId]);
      // 同一服务两边都有授权时保留目标的，不覆盖接任者已有的权限
      counts.permissions = (await tx.query(
        `UPDATE service_permissions p SET "userId" = $1
         WHERE p."userId" = $2
           AND NOT EXISTS (
             SELECT 1 FROM service_permissions t
             WHERE t."userId" = $1 AND t."serviceId" = p."serviceId")
         RETURNING 1`, [targetId, sourceId])).length;
      // 目标已经持有的服务：来源那份是重复授权，直接并掉，不给离职账号留残留
      counts.permissionsMerged = (await tx.query(
        `DELETE FROM service_permissions WHERE "userId" = $1 RETURNING 1`, [sourceId])).length;
      counts.renderRequests = await count(
        `UPDATE resource_render_requests SET owner_id = $1 WHERE owner_id = $2`, [targetId, sourceId]);

      const budgets = await tx.query(
        `SELECT resource, capacity, period FROM resource_budgets WHERE owner_id = $1 FOR UPDATE`,
        [sourceId]);
      for (const row of budgets) {
        await tx.query(`INSERT INTO resource_budgets(owner_id, resource, capacity, period)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (owner_id, resource) DO UPDATE SET
            capacity = resource_budgets.capacity + EXCLUDED.capacity,
            revision = resource_budgets.revision + 1`,
          [targetId, row.resource, row.capacity, row.period]);
        await tx.query(`UPDATE resource_budgets SET capacity = 0, revision = revision + 1
          WHERE owner_id = $1 AND resource = $2`, [sourceId, row.resource]);
      }
      counts.budgets = budgets.length;
      return { moved: counts, sourceName: source.username, targetName: target.username };
    });

    await this.audit.log({
      action: 'transferOwnership',
      resource: 'user',
      resourceId: sourceId,
      targetName: `${outcome.sourceName} → ${outcome.targetName}`,
      severity: 'critical',
      details: { targetId, reason, moved: outcome.moved, actor: req.user?.id },
    }).catch(() => {});

    return { transferred: outcome.moved, sourceId, targetId, reason };
  }
}
