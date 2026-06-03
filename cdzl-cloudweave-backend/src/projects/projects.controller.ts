import {
  Controller, Get, Post, Put, Delete, Body, Param, Query, Req,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { AgentModelConfigDto } from './dto/agent-config.dto';

@ApiTags('小说项目')
@Controller('projects')
@ApiBearerAuth()
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: '获取当前用户的项目列表' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: '页码（默认1）' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: '每页数量（默认20）' })
  @ApiResponse({ status: 200, description: '返回分页项目列表' })
  findAll(
    @Req() req: any,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.service.findAll(req.user.sub, page || 1, limit || 20);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取项目详情' })
  @ApiResponse({ status: 200, description: '项目详情' })
  @ApiResponse({ status: 404, description: '项目不存在' })
  @ApiResponse({ status: 403, description: '无权访问' })
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.service.findOne(id, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '创建小说项目' })
  @ApiResponse({ status: 201, description: '创建成功' })
  create(@Req() req: any, @Body() dto: CreateProjectDto) {
    return this.service.create(req.user.sub, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新项目' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '项目不存在' })
  update(@Param('id') id: string, @Req() req: any, @Body() dto: UpdateProjectDto) {
    return this.service.update(id, req.user.sub, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除项目（级联删除所有关联数据）' })
  @ApiResponse({ status: 204, description: '删除成功' })
  @ApiResponse({ status: 404, description: '项目不存在' })
  async delete(@Param('id') id: string, @Req() req: any) {
    await this.service.delete(id, req.user.sub);
  }

  @Get(':id/agent-config')
  @ApiOperation({ summary: '获取项目 Agent 模型配置' })
  @ApiResponse({ status: 200, description: 'Agent 模型配置（未配置时返回默认值）' })
  @ApiResponse({ status: 404, description: '项目不存在' })
  getAgentConfig(@Param('id') id: string, @Req() req: any) {
    return this.service.getAgentConfig(id, req.user.sub);
  }

  @Put(':id/agent-config')
  @ApiOperation({ summary: '保存项目 Agent 模型配置' })
  @ApiResponse({ status: 200, description: '保存成功' })
  @ApiResponse({ status: 404, description: '项目不存在' })
  saveAgentConfig(@Param('id') id: string, @Req() req: any, @Body() dto: AgentModelConfigDto) {
    return this.service.saveAgentConfig(id, req.user.sub, dto);
  }
}
