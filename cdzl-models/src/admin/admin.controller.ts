import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { JwtAuthGuard, Roles, Public } from '../common/guards/jwt-auth.guard';

@ApiTags('管理 API')
@Controller('api/v1/models/admin')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('health')
  @Public()
  @ApiOperation({ summary: '健康检查' })
  health() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Get('stats')
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '系统统计概览' })
  getStats() {
    return this.adminService.getStats();
  }

  @Get('logs')
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '请求日志' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'tokenId', required: false })
  @ApiQuery({ name: 'model', required: false })
  getLogs(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('tokenId') tokenId?: string,
    @Query('model') model?: string,
  ) {
    return this.adminService.getLogs({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 50,
      tokenId: tokenId ? parseInt(tokenId) : undefined,
      model,
    });
  }
}
