/**
 * 用户管理控制器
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
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { User, UserRole } from './entities/user.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateUserDto, UpdateUserDto, QueryUsersDto } from './dto/create-user.dto';

@ApiTags('用户管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/users')
export class UsersController {
  constructor(private svc: UsersService) {}

  /** 用户列表：支持按角色、状态筛选，关键词搜索，分页返回 */
  @Get()
  @ApiOperation({ summary: '用户列表（分页、筛选、搜索）' })
  @ApiResponse({ status: 200, description: '返回用户列表及分页信息' })
  findAll(@Query() query: QueryUsersDto) { return this.svc.findAll(query); }

  /** 用户统计：返回总数、活跃数、按角色分组统计 */
  @Get('stats')
  @ApiOperation({ summary: '用户统计' })
  @ApiResponse({ status: 200, description: '返回用户总数、活跃数、按角色统计' })
  getStats() { return this.svc.getStats(); }

  /** 用户详情：根据 UUID 查询单个用户 */
  @Get(':id')
  @ApiOperation({ summary: '用户详情' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '用户详情' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  /** 创建用户：密码自动 bcrypt 加密 */
  @Post()
  @ApiOperation({ summary: '创建用户' })
  @ApiResponse({ status: 201, description: '创建成功' })
  @ApiResponse({ status: 409, description: '用户名或邮箱已存在' })
  create(@Body() body: CreateUserDto) { return this.svc.create(body); }

  /** 更新用户：支持修改昵称、头像、角色、状态等 */
  @Put(':id')
  @ApiOperation({ summary: '更新用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  update(@Param('id') id: string, @Body() body: UpdateUserDto) { return this.svc.update(id, body); }

  /** 修改用户角色 */
  @Patch(':id/role')
  @ApiOperation({ summary: '修改用户角色' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '角色修改成功' })
  updateRole(@Param('id') id: string, @Body('role') role: UserRole) { return this.svc.updateRole(id, role); }

  /** 启用/禁用用户 */
  @Patch(':id/status')
  @ApiOperation({ summary: '启用/禁用用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '状态修改成功' })
  updateStatus(@Param('id') id: string, @Body('isActive') isActive: boolean) { return this.svc.updateStatus(id, isActive); }

  /** 删除用户 */
  @Delete(':id')
  @ApiOperation({ summary: '删除用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}
