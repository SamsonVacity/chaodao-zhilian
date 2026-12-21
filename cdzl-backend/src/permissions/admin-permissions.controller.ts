/**
 * 管理后台 - 权限管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/permissions                           — 权限列表
 *   GET    /admin/permissions/check/:userId/:serviceId   — 检查用户权限
 *   POST   /admin/permissions                           — 设置权限
 *   POST   /admin/permissions/batch                     — 批量设置权限
 *   DELETE /admin/permissions/:id                       — 删除权限
 *   DELETE /admin/permissions/revoke/:userId/:serviceId  — 撤销权限
 *
 * 授权/撤权属于提权类操作，全部按高危记录，且保留授权级别的前后对比。
 */
import { Controller, Get, Post, Delete, Param, Body, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { UpsertPermissionDto, BatchUpsertPermissionDto, QueryPermissionDto } from './dto/permission.dto';
import { AuditService } from '../audit/audit.service';
import { Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('管理后台 - 权限管理')
@ApiBearerAuth()
@Controller('admin/permissions')
@Roles('admin')
export class AdminPermissionsController {
  constructor(private svc: PermissionsService, private audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: '权限列表' })
  @ApiResponse({ status: 200, description: '返回权限列表' })
  findAll(@Query() query: QueryPermissionDto) { return this.svc.findAll(query); }

  @Get('check/:userId/:serviceId')
  @ApiOperation({ summary: '检查用户权限' })
  @ApiParam({ name: 'userId', description: '用户 UUID' })
  @ApiParam({ name: 'serviceId', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '返回权限检查结果' })
  check(@Param('userId') uid: string, @Param('serviceId') sid: string) { return this.svc.check(uid, sid); }

  @Post()
  @ApiOperation({ summary: '设置权限' })
  @ApiResponse({ status: 201, description: '设置成功' })
  async upsert(@Body() body: UpsertPermissionDto, @Req() req: any) {
    const actor = typeof req?.user?.id === 'string' ? req.user.id : undefined;
    // 先查旧的授权级别，才能看出是「提权」还是「降权」
    const before = await this.svc.findOne(body.userId, body.serviceId).catch(() => null);
    const result = await this.svc.upsert(body.userId, body.serviceId, body.level, actor);
    await this.audit.log({
      action: before ? 'update' : 'create',
      resource: 'permission',
      resourceId: `${body.userId}:${body.serviceId}`,
      targetName: `用户 ${String(body.userId).slice(0, 8)} → 服务 ${String(body.serviceId).slice(0, 8)}`,
      severity: 'high',
      before: before ? { level: (before as any).level } : null,
      after: { level: body.level },
      details: { userId: body.userId, serviceId: body.serviceId, level: body.level, actor },
    }).catch(() => {});
    return result;
  }

  @Post('batch')
  @ApiOperation({ summary: '批量设置权限' })
  @ApiResponse({ status: 201, description: '批量设置成功' })
  async batch(@Body() body: BatchUpsertPermissionDto, @Req() req: any) {
    const actor = typeof req?.user?.id === 'string' ? req.user.id : undefined;
    const result = await this.svc.batchUpsertItems(body.items, actor);
    await this.audit.log({
      action: 'batch',
      resource: 'permission',
      severity: 'critical',
      targetName: `批量授权 ${body.items?.length || 0} 项`,
      details: { count: body.items?.length || 0, items: body.items, actor },
    }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除权限' })
  @ApiParam({ name: 'id', description: '权限 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  async remove(@Param('id') id: string, @Req() req: any) {
    const result = await this.svc.remove(id);
    await this.audit.log({
      action: 'delete',
      resource: 'permission',
      resourceId: id,
      severity: 'high',
    }).catch(() => {});
    return result;
  }

  @Delete('revoke/:userId/:serviceId')
  @ApiOperation({ summary: '撤销权限' })
  @ApiParam({ name: 'userId', description: '用户 UUID' })
  @ApiParam({ name: 'serviceId', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '撤销成功' })
  async revoke(@Param('userId') uid: string, @Param('serviceId') sid: string, @Req() req: any) {
    const before = await this.svc.findOne(uid, sid).catch(() => null);
    const result = await this.svc.revoke(uid, sid);
    await this.audit.log({
      action: 'revoke',
      resource: 'permission',
      resourceId: `${uid}:${sid}`,
      targetName: `撤销 用户 ${uid.slice(0, 8)} → 服务 ${sid.slice(0, 8)}`,
      severity: 'high',
      before: before ? { level: (before as any).level } : null,
      details: { userId: uid, serviceId: sid },
    }).catch(() => {});
    return result;
  }
}
