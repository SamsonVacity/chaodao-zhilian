/**
 * 管理后台 - 服务管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/services                    — 服务列表
 *   GET    /admin/services/starfield/visible   — 星辰展示服务（公开）
 *   GET    /admin/services/:id                — 服务详情
 *   POST   /admin/services                    — 注册服务
 *   PUT    /admin/services/:id                — 更新服务
 *   PATCH  /admin/services/:id/status         — 更新服务状态
 *   DELETE /admin/services/:id                — 删除服务
 */
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';
import { AuditService } from '../audit/audit.service';
import { getClientIp } from '../common/utils/ip.util';
import { CreateServiceDto, UpdateServiceDto, UpdateServiceStatusDto } from './dto/service.dto';

@ApiTags('管理后台 - 服务管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/services')
export class AdminServicesController {
  constructor(private svc: ServicesService, private audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: '服务列表' })
  @ApiResponse({ status: 200, description: '返回所有注册服务' })
  findAll() { return this.svc.findAll(); }

  @Get('starfield/visible')
  @Public()
  @ApiOperation({ summary: '获取星辰页面展示的服务列表（无需认证）' })
  @ApiResponse({ status: 200, description: '返回 showOnStar=true 的服务列表' })
  findVisibleForStarfield() { return this.svc.findVisibleForStarfield(); }

  @Get(':id')
  @ApiOperation({ summary: '服务详情' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '服务详情' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  @Post()
  @ApiOperation({ summary: '注册服务' })
  @ApiResponse({ status: 201, description: '注册成功' })
  async create(@Body() body: CreateServiceDto, @Req() req: any) {
    const result = await this.svc.create(body as any);
    await this.audit.log({ userId: req.user?.id, action: 'create', resource: 'service', resourceId: result.id, details: { name: body.name, displayName: body.displayName }, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
    return result;
  }

  @Put(':id')
  @ApiOperation({ summary: '更新服务' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  async update(@Param('id') id: string, @Body() body: UpdateServiceDto, @Req() req: any) {
    const result = await this.svc.update(id, body as any);
    await this.audit.log({ userId: req.user?.id, action: 'update', resource: 'service', resourceId: id, details: body, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
    return result;
  }

  @Patch(':id/status')
  @ApiOperation({ summary: '更新服务状态' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '状态更新成功' })
  async updateStatus(@Param('id') id: string, @Body() body: UpdateServiceStatusDto, @Req() req: any) {
    const result = await this.svc.updateStatus(id, body.status);
    await this.audit.log({ userId: req.user?.id, action: 'updateStatus', resource: 'service', resourceId: id, details: { status: body.status }, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除服务' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  async remove(@Param('id') id: string, @Req() req: any) {
    const result = await this.svc.remove(id);
    await this.audit.log({ userId: req.user?.id, action: 'delete', resource: 'service', resourceId: id, ip: getClientIp(req), userAgent: req.headers?.['user-agent'] }).catch(() => {});
    return result;
  }
}
