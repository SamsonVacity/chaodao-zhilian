import { Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard, Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('数据看板')
@Controller('api/v1/models/dashboard')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('stats')
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '统计数据' })
  getStats() {
    return this.dashboardService.getStats();
  }

  @Get('ranking')
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '模型调用排行' })
  @ApiQuery({ name: 'limit', required: false, description: '返回数量 (默认 10)' })
  getModelRanking(@Query('limit') limit?: number) {
    return this.dashboardService.getModelRanking(limit || 10);
  }

  @Get('trend')
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '趋势数据' })
  @ApiQuery({ name: 'period', required: false, description: '周期（如 7d, 30d）' })
  @ApiQuery({ name: 'days', required: false, description: '天数 (默认 7)' })
  getTrend(@Query('period') period?: string, @Query('days') days?: number) {
    let d = days || 7;
    if (period) {
      const match = period.match(/^(\d+)d?$/);
      if (match) d = parseInt(match[1]);
    }
    return this.dashboardService.getTrend(d);
  }
}
