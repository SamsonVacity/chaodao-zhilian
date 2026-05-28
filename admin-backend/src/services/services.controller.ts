/**
 * 服务管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/services              — 服务列表
 *   GET    /admin/services/:id          — 服务详情
 *   POST   /admin/services              — 注册服务
 *   PUT    /admin/services/:id          — 更新服务
 *   PATCH  /admin/services/:id/status   — 更新服务状态
 *   DELETE /admin/services/:id          — 删除服务
 */
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateServiceDto, UpdateServiceDto, UpdateServiceStatusDto } from './dto/service.dto';

@ApiTags('服务管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/services')
export class ServicesController {
  constructor(private svc: ServicesService) {}

  @Get()
  @ApiOperation({ summary: '服务列表' })
  @ApiResponse({ status: 200, description: '返回所有注册服务' })
  findAll() { return this.svc.findAll(); }

  @Get(':id')
  @ApiOperation({ summary: '服务详情' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '服务详情' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  @Post()
  @ApiOperation({ summary: '注册服务' })
  @ApiResponse({ status: 201, description: '注册成功' })
  create(@Body() body: CreateServiceDto) { return this.svc.create(body); }

  @Put(':id')
  @ApiOperation({ summary: '更新服务' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  update(@Param('id') id: string, @Body() body: UpdateServiceDto) { return this.svc.update(id, body); }

  @Patch(':id/status')
  @ApiOperation({ summary: '更新服务状态' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '状态更新成功' })
  updateStatus(@Param('id') id: string, @Body() body: UpdateServiceStatusDto) { return this.svc.updateStatus(id, body.status); }

  @Delete(':id')
  @ApiOperation({ summary: '删除服务' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}
