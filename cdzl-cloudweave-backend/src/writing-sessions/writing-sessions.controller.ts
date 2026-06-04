import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { WritingSessionsService } from './writing-sessions.service';
import { ProjectAccessService } from '../common/project-access.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('写作统计')
@Controller('projects/:projectId/stats')
@ApiBearerAuth()
export class WritingSessionsController {
  constructor(
    private readonly wsService: WritingSessionsService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  @Get()
  @ApiOperation({ summary: '获取项目写作统计（今日/本周/总计/连续天数）' })
  @ApiResponse({ status: 200, description: '写作统计数据' })
  @ApiResponse({ status: 404, description: '项目不存在' })
  @ApiResponse({ status: 403, description: '无权访问' })
  async getStats(
    @CurrentUser('id') userId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ) {
    await this.projectAccess.requireOwnership(projectId, userId);
    return this.wsService.getStats(projectId);
  }
}
