import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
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
    @Query('userId') userId?: string,
    @Query('serviceId') serviceId?: string,
  ) {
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
    @Param('userId') userId: string,
    @Param('serviceId') serviceId: string,
  ) {
    const level = await this.permissionsService.getUserPermissionForService(userId, serviceId);
    return { userId, serviceId, level };
  }

  @Post()
  @ApiOperation({ summary: '创建或更新单条权限' })
  async upsert(@Body() dto: UpsertPermissionDto) {
    return this.permissionsService.upsert(dto.userId, dto.serviceId, dto.level);
  }

  @Post('batch')
  @ApiOperation({ summary: '批量更新用户权限' })
  async batchUpsert(@Body() dto: BatchUpsertPermissionDto) {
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
    @Param('userId') userId: string,
    @Param('serviceId') serviceId: string,
  ) {
    await this.permissionsService.removeByUserAndService(userId, serviceId);
    return { message: '权限已撤销' };
  }
}
