/**
 * 管理后台 - 用户管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/users            — 用户列表（分页、筛选、搜索）
 *   GET    /admin/users/stats      — 用户统计
 *   GET    /admin/users/:id        — 用户详情
 *   POST   /admin/users            — 创建用户
 *   PUT    /admin/users/:id        — 更新用户
 *   PATCH  /admin/users/:id/role   — 修改用户角色
 *   PATCH  /admin/users/:id/status — 启用/禁用用户
 *   DELETE /admin/users/:id        — 删除用户
 */
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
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
  constructor(private svc: UsersService, private audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: '用户列表（分页、筛选、搜索）' })
  @ApiResponse({ status: 200, description: '返回用户列表及分页信息' })
  findAll(@Query() query: QueryUsersDto) { return this.svc.findAll(query); }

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
  @ApiOperation({ summary: '修改用户角色' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '角色修改成功' })
  async updateRole(@Param('id') id: string, @Body('role') role: UserRole, @Req() req: any) {
    const result = await this.svc.updateRole(id, role);
    await this.audit.log({ userId: req.user?.id, action: 'updateRole', resource: 'user', resourceId: id, details: { newRole: role }, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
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
}
