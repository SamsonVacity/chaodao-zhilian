import {
  Controller, Get, Post, Body, Param, UseGuards, Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { PipelineService } from './pipeline.service';
import { StartPipelineDto } from './dto/start-pipeline.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('流水线引擎')
@Controller('projects/:projectId/pipeline')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PipelineController {
  constructor(private readonly service: PipelineService) {}

  @Post('start')
  @ApiOperation({ summary: '启动流水线（7阶段：构思→人物→大纲→初稿→修订→润色→汇编）' })
  @ApiResponse({ status: 201, description: '流水线已启动' })
  @ApiResponse({ status: 400, description: '流水线正在运行中' })
  async start(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: StartPipelineDto) {
    return this.service.start(projectId, req.user.sub, dto);
  }

  @Get('status')
  @ApiOperation({ summary: '获取流水线状态' })
  @ApiResponse({ status: 200, description: '流水线状态' })
  async getStatus(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.getStatus(projectId, req.user.sub);
  }

  @Post('pause')
  @ApiOperation({ summary: '暂停流水线' })
  @ApiResponse({ status: 200, description: '已暂停' })
  @ApiResponse({ status: 400, description: '流水线未在运行中' })
  async pause(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.pause(projectId, req.user.sub);
  }

  @Post('resume')
  @ApiOperation({ summary: '恢复流水线' })
  @ApiResponse({ status: 200, description: '已恢复' })
  @ApiResponse({ status: 400, description: '流水线未处于暂停状态' })
  async resume(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.resume(projectId, req.user.sub);
  }
}
