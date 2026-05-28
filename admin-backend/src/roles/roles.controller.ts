/**
 * 角色管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/roles      — 角色列表
 *   GET    /admin/roles/:id  — 角色详情
 *   POST   /admin/roles      — 创建角色
 *   PUT    /admin/roles/:id  — 更新角色
 *   DELETE /admin/roles/:id  — 删除角色
 */
import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';

@ApiTags('角色管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/roles')
export class RolesController {
  constructor(private svc: RolesService) {}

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
  create(@Body() body: CreateRoleDto) { return this.svc.create(body); }

  @Put(':id')
  @ApiOperation({ summary: '更新角色' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  update(@Param('id') id: string, @Body() body: UpdateRoleDto) { return this.svc.update(id, body); }

  @Delete(':id')
  @ApiOperation({ summary: '删除角色' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}
