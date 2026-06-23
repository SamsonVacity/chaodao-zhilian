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
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query, UseGuards, Req, Logger } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { UsersService } from './users.service';
import { AuditService } from '../audit/audit.service';
import { User, UserRole } from './entities/user.entity';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateUserDto, UpdateUserDto, QueryUsersDto } from './dto/create-user.dto';
import { getClientIp } from '../common/utils/ip.util';

@ApiTags('管理后台 - 用户管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/users')
export class AdminUsersController {
  private readonly logger = new Logger(AdminUsersController.name);

  constructor(
    private svc: UsersService,
    private audit: AuditService,
    private config: ConfigService,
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
    await this.audit.log({ userId: req.user?.id, action: 'create', resource: 'user', resourceId: result.id, details: { username: result.username, role: result.role }, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
    return result;
  }

  @Put(':id')
  @ApiOperation({ summary: '更新用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  async update(@Param('id') id: string, @Body() body: UpdateUserDto, @Req() req: any) {
    const result = await this.svc.update(id, body as any);
    await this.audit.log({ userId: req.user?.id, action: 'update', resource: 'user', resourceId: id, details: body, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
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
    let result;
    if (roleId) {
      result = await this.svc.updateRoleByRoleId(id, roleId);
    } else {
      result = await this.svc.updateRole(id, role);
    }
    await this.audit.log({ userId: req.user?.id, action: 'updateRole', resource: 'user', resourceId: id, details: { role, roleId }, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
    return result;
  }

  @Patch(':id/status')
  @ApiOperation({ summary: '启用/禁用用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '状态修改成功' })
  async updateStatus(@Param('id') id: string, @Body('isActive') isActive: boolean, @Req() req: any) {
    const result = await this.svc.updateStatus(id, isActive);
    await this.audit.log({ userId: req.user?.id, action: 'updateStatus', resource: 'user', resourceId: id, details: { isActive }, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  async remove(@Param('id') id: string, @Req() req: any) {
    const result = await this.svc.remove(id);
    await this.audit.log({ userId: req.user?.id, action: 'delete', resource: 'user', resourceId: id, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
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
      userId: req.user?.id,
      action: 'batch',
      resource: 'user',
      details: { batchAction: body.action, ids: body.ids, value: body.value, result },
      ip: getClientIp(req),
      userAgent: req.headers?.['user-agent'],
    }).catch(() => {});
    return result;
  }
}
