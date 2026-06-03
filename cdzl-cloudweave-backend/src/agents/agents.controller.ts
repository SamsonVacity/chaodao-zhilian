import {
  Controller, Get, Post, Put, Body, Param, Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { AgentsService } from './agents.service';
import { CreateAgentTaskDto, UpdateAgentTaskDto } from './dto/agent-task.dto';

@ApiTags('Agent 任务')
@Controller('projects/:projectId/agents/tasks')
@ApiBearerAuth()
export class AgentsController {
  constructor(private readonly service: AgentsService) {}

  @Get()
  @ApiOperation({ summary: '获取项目 Agent 任务列表' })
  @ApiResponse({ status: 200, description: '任务列表' })
  findAll(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.findAll(projectId, req.user.sub);
  }

  @Get(':taskId')
  @ApiOperation({ summary: '获取任务详情' })
  @ApiResponse({ status: 200, description: '任务详情' })
  @ApiResponse({ status: 404, description: '任务不存在' })
  findOne(@Param('projectId') projectId: string, @Param('taskId') taskId: string, @Req() req: any) {
    return this.service.findOne(projectId, taskId, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '创建 Agent 任务' })
  @ApiResponse({ status: 201, description: '创建成功' })
  create(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: CreateAgentTaskDto) {
    return this.service.create(projectId, req.user.sub, {
      agentRole: dto.agentType,
      input: dto.input || {},
    });
  }

  @Put(':taskId')
  @ApiOperation({ summary: '更新任务状态' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '任务不存在' })
  update(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Req() req: any,
    @Body() dto: UpdateAgentTaskDto,
  ) {
    return this.service.update(projectId, taskId, req.user.sub, dto);
  }
}
