import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { WritingSessionsService } from './writing-sessions.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('api/v1/projects/:projectId/stats')
export class WritingSessionsController {
  constructor(private readonly wsService: WritingSessionsService) {}

  @Get()
  @ApiOperation({ summary: '获取项目写作统计（今日/本周/总计/连续天数）' })
  @ApiResponse({ status: 200, description: '写作统计数据' })
  async getStats(
    @CurrentUser('id') userId: string,
    @Param('projectId') projectId: string,
  ) {
    return this.wsService.getStats(projectId);
  }
}
