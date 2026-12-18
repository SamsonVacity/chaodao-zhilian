/**
 * 角色管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/roles      — 角色列表
 *   GET    /admin/roles/:id  — 角色详情
 *   POST   /admin/roles      — 创建角色
 *   PUT    /admin/roles/:id  — 更新角色
 *   DELETE /admin/roles/:id  — 删除角色
 *
 * 角色决定权限边界，任何改动都按高危操作记录，并保留权限列表的前后对比。
 */
import { Controller, Get, Post, Put, Delete, Param, Body, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';
import { AuditService } from '../audit/audit.service';
import { pick, diffObject } from '../audit/audit-rules';
import { Roles } from '../common/guards/jwt-auth.guard';

/** 角色审计快照字段：permissions 是最关键的，权限扩容等于提权 */
const ROLE_SNAPSHOT_FIELDS = ['name', 'displayName', 'description', 'permissions', 'sortOrder', 'isActive'];

@ApiTags('角色管理')
@ApiBearerAuth()
@Controller('admin/roles')
@Roles('admin')
export class RolesController {
  constructor(private svc: RolesService, private audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: '角色列表' })
  @ApiResponse({ status: 200, description: '返回所有角色' })
  findAll() { return this.svc.findAll(); }

  @Get(':id')
  @ApiOperation({ summary: '角色详情' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '角色详情' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  @Post()
  @ApiOperation({ summary: '创建角色' })
  @ApiResponse({ status: 201, description: '创建成功' })
  async create(@Body() body: CreateRoleDto, @Req() req: any) {
    const result = await this.svc.create(body);
    await this.audit.log({
      action: 'create',
      resource: 'role',
      resourceId: result.id,
      targetName: result.displayName || result.name,
      severity: 'high',
      after: pick(result, ROLE_SNAPSHOT_FIELDS),
    }).catch(() => {});
    return result;
  }

  @Put(':id')
  @ApiOperation({ summary: '更新角色' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  async update(@Param('id') id: string, @Body() body: UpdateRoleDto, @Req() req: any) {
    const before = await this.svc.findOne(id).catch(() => null);
    const result = await this.svc.update(id, body);
    const beforeSnap = pick(before, ROLE_SNAPSHOT_FIELDS);
    const afterSnap = pick(result, ROLE_SNAPSHOT_FIELDS);
    const changed = diffObject(beforeSnap, afterSnap);
    await this.audit.log({
      action: 'update',
      resource: 'role',
      resourceId: id,
      targetName: before?.displayName || before?.name || id,
      // 动了 permissions 就是权限变更，风险更高
      severity: changed.permissions ? 'critical' : 'high',
      before: beforeSnap,
      after: afterSnap,
      details: { changed },
    }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除角色' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  async remove(@Param('id') id: string, @Req() req: any) {
    const before = await this.svc.findOne(id).catch(() => null);
    const result = await this.svc.remove(id);
    await this.audit.log({
      action: 'delete',
      resource: 'role',
      resourceId: id,
      targetName: before?.displayName || before?.name || id,
      severity: 'critical',
      before: pick(before, ROLE_SNAPSHOT_FIELDS),
    }).catch(() => {});
    return result;
  }
}
