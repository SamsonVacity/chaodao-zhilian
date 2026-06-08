import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { LogsService, LogQuery } from './logs.service';

@ApiTags('日志管理')
@Controller('api/v1/models/logs')
export class LogsController {
  constructor(private readonly logsService: LogsService) {}

  @Get('usage')
  @ApiOperation({ summary: '使用日志' })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'tokenId', required: false })
  @ApiQuery({ name: 'model', required: false })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  getUsageLogs(@Query() query: LogQuery) {
    return this.logsService.getUsageLogs(query);
  }

  @Get('usage/stats')
  @ApiOperation({ summary: '使用日志统计' })
  getUsageStats() {
    return this.logsService.getUsageStats();
  }

  @Get('draw')
  @ApiOperation({ summary: '绘图日志' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  getDrawLogs(@Query() query: LogQuery) {
    return this.logsService.getDrawLogs(query);
  }

  @Get('draw/stats')
  @ApiOperation({ summary: '绘图日志统计' })
  getDrawStats() {
    return this.logsService.getDrawStats();
  }

  @Get('task')
  @ApiOperation({ summary: '任务日志' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  getTaskLogs(@Query() query: LogQuery) {
    return this.logsService.getTaskLogs(query);
  }

  @Get('task/stats')
  @ApiOperation({ summary: '任务日志统计' })
  getTaskStats() {
    return this.logsService.getTaskStats();
  }
}
