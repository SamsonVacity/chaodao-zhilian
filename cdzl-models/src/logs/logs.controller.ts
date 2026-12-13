import { Controller, Get, Query, Post } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { LogsService, LogQuery } from './logs.service';
import { LogsBufferService } from './logs-buffer.service';
import { Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('日志管理')
@Controller('api/v1/models/logs')
@ApiBearerAuth()
@Roles('admin', 'maintainer')
export class LogsController {
  constructor(
    private readonly logsService: LogsService,
    private readonly logsBufferService: LogsBufferService,
  ) {}

  @Get('buffer/stats')
  @ApiOperation({ summary: '日志缓冲区状态' })
  getBufferStats() {
    return { bufferSize: this.logsBufferService.getBufferSize() };
  }

  @Post('buffer/flush')
  @ApiOperation({ summary: '手动刷新日志缓冲区' })
  async flushBuffer() {
    await this.logsBufferService.flush();
    return { success: true, message: '缓冲区已刷新' };
  }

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

  @Get('usage/by-tag')
  @ApiOperation({ summary: '按来源标签归账用量（如 drama 按项目/阶段汇总）' })
  @ApiQuery({ name: 'app', required: true, description: '应用前缀，如 drama' })
  @ApiQuery({ name: 'group', required: false, description: 'project（默认）/ stage / tag' })
  @ApiQuery({ name: 'project', required: false, description: '只看某个项目' })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  getUsageByTag(@Query() query: { app?: string; project?: string; group?: string; startDate?: string; endDate?: string }) {
    return this.logsService.getUsageByTag(query);
  }

  @Get('usage/stats')
  @ApiOperation({ summary: '使用日志统计' })
  getUsageStats() {
    return this.logsService.getUsageStats();
  }

  @Get('usage/stats-by-tokens')
  @ApiOperation({ summary: '按 tokenId 列表聚合用量统计' })
  @ApiQuery({ name: 'tokenIds', required: true, description: '逗号分隔的 tokenId 列表' })
  getUsageStatsByTokens(@Query('tokenIds') tokenIdsStr: string) {
    const tokenIds = tokenIdsStr.split(',').map((s) => parseInt(s.trim())).filter((n) => !isNaN(n));
    return this.logsService.getUsageStatsByTokenIds(tokenIds);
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
