import { Controller, Get, Post, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpsertPermissionDto, BatchUpsertPermissionDto, QueryPermissionDto } from './dto/permission.dto';

@ApiTags('权限管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/permissions')
export class PermissionsController {
  constructor(private svc: PermissionsService) {}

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
  upsert(@Body() body: UpsertPermissionDto) { return this.svc.upsert(body.userId, body.serviceId, body.level, body.grantedBy); }

  @Post('batch')
  @ApiOperation({ summary: '批量设置权限' })
  @ApiResponse({ status: 201, description: '批量设置成功' })
  batch(@Body() body: BatchUpsertPermissionDto) { return this.svc.batchUpsert(body.items, body.grantedBy); }

  @Delete(':id')
  @ApiOperation({ summary: '删除权限' })
  @ApiParam({ name: 'id', description: '权限 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }

  @Delete('revoke/:userId/:serviceId')
  @ApiOperation({ summary: '撤销权限' })
  @ApiParam({ name: 'userId', description: '用户 UUID' })
  @ApiParam({ name: 'serviceId', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '撤销成功' })
  revoke(@Param('userId') uid: string, @Param('serviceId') sid: string) { return this.svc.revoke(uid, sid); }
}
