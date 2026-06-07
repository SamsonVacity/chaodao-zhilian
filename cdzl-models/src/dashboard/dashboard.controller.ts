import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';

@ApiTags('数据看板')
@Controller('api/v1/models/dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('stats')
  @ApiOperation({ summary: '统计数据' })
  getStats() {
    return this.dashboardService.getStats();
  }

  @Get('trend')
  @ApiOperation({ summary: '趋势数据' })
  @ApiQuery({ name: 'days', required: false, description: '天数 (默认 7)' })
  getTrend(@Query('days') days?: number) {
    return this.dashboardService.getTrend(days || 7);
  }
}
