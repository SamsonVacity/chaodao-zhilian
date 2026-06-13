import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { UpsertPermissionDto, BatchUpsertPermissionDto } from './dto/upsert-permission.dto';

@ApiTags('权限管理')
@Controller('permissions')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get()
  @ApiOperation({ summary: '获取所有权限记录' })
  @ApiQuery({ name: 'userId', required: false, description: '按用户 ID 筛选' })
  @ApiQuery({ name: 'serviceId', required: false, description: '按服务 ID 筛选' })
  async findAll(
    @Req() req: any,
    @Query('userId') userId?: string,
    @Query('serviceId') serviceId?: string,
  ) {
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    // 普通用户只能看自己的权限
    if (!is_admin) {
      return this.permissionsService.findByUser(user?.id);
    }
    
    if (userId) {
      return this.permissionsService.findByUser(userId);
    }
    if (serviceId) {
      return this.permissionsService.findByService(serviceId);
    }
    return this.permissionsService.findAll();
  }

  @Get('check/:userId/:serviceId')
  @ApiOperation({ summary: '检查用户对服务的权限级别' })
  async check(
    @Req() req: any,
    @Param('userId') userId: string,
    @Param('serviceId') serviceId: string,
  ) {
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    // 普通用户只能检查自己的权限
    if (!is_admin && user?.id !== userId) {
      throw new ForbiddenException('无权查看其他用户权限');
    }
    
    const level = await this.permissionsService.getUserPermissionForService(userId, serviceId);
    return { userId, serviceId, level };
  }

  @Post()
  @ApiOperation({ summary: '创建或更新单条权限' })
  async upsert(@Req() req: any, @Body() dto: UpsertPermissionDto) {
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    // 普通用户只能修改自己的权限
    if (!is_admin && user?.id !== dto.userId) {
      throw new ForbiddenException('无权修改其他用户权限');
    }
    
    return this.permissionsService.upsert(dto.userId, dto.serviceId, dto.level);
  }

  @Post('batch')
  @ApiOperation({ summary: '批量更新用户权限' })
  async batchUpsert(@Req() req: any, @Body() dto: BatchUpsertPermissionDto) {
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    // 普通用户只能修改自己的权限
    if (!is_admin && user?.id !== dto.userId) {
      throw new ForbiddenException('无权修改其他用户权限');
    }
    
    return this.permissionsService.batchUpsert(dto.userId, dto.permissions);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除权限记录' })
  async remove(@Param('id') id: string) {
    await this.permissionsService.remove(id);
    return { message: '权限已删除' };
  }

  @Delete('revoke/:userId/:serviceId')
  @ApiOperation({ summary: '撤销用户对指定服务的权限' })
  async revoke(
    @Req() req: any,
    @Param('userId') userId: string,
    @Param('serviceId') serviceId: string,
  ) {
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    // 普通用户只能撤销自己的权限
    if (!is_admin && user?.id !== userId) {
      throw new ForbiddenException('无权撤销其他用户权限');
    }
    
    await this.permissionsService.removeByUserAndService(userId, serviceId);
    return { message: '权限已撤销' };
  }
}
