import {
  Controller, Get, Post, Put, Delete, Body, Param, Req,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { OutlinesService } from './outlines.service';
import { CreateOutlineDto } from './dto/create-outline.dto';
import { UpdateOutlineDto } from './dto/update-outline.dto';
import { GenerateOutlineDto } from './dto/generate-outline.dto';
import { BatchSaveOutlineDto } from './dto/batch-save-outline.dto';

@ApiTags('大纲管理')
@Controller('projects/:projectId/outlines')
@ApiBearerAuth()
export class OutlinesController {
  constructor(private readonly service: OutlinesService) {}

  @Get()
  @ApiOperation({ summary: '获取大纲树（嵌套结构）' })
  @ApiResponse({ status: 200, description: '返回嵌套大纲树' })
  findTree(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.findTree(projectId, req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取大纲节点详情' })
  @ApiResponse({ status: 200, description: '节点详情' })
  @ApiResponse({ status: 404, description: '节点不存在' })
  findOne(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    return this.service.findOne(projectId, id, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '添加大纲节点' })
  @ApiResponse({ status: 201, description: '创建成功' })
  create(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: CreateOutlineDto) {
    return this.service.create(projectId, req.user.sub, dto);
  }

  @Post('batch')
  @ApiOperation({ summary: '批量保存大纲（先删后插，返回完整树）' })
  @ApiResponse({ status: 201, description: '保存成功，返回大纲树' })
  async batchSave(
    @Param('projectId') projectId: string,
    @Req() req: any,
    @Body() dto: BatchSaveOutlineDto,
  ) {
    return this.service.batchSave(projectId, req.user.sub, dto.outlines);
  }

  @Post('generate')
  @ApiOperation({ summary: 'AI 生成大纲' })
  @ApiResponse({ status: 201, description: '生成成功' })
  @ApiResponse({ status: 400, description: 'AI 生成失败' })
  async generate(
    @Param('projectId') projectId: string,
    @Req() req: any,
    @Body() dto: GenerateOutlineDto,
  ) {
    return this.service.generateOutline(projectId, req.user.sub, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '编辑大纲节点' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '节点不存在' })
  update(
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: UpdateOutlineDto,
  ) {
    return this.service.update(projectId, id, req.user.sub, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除大纲节点（级联删除子节点）' })
  @ApiResponse({ status: 204, description: '删除成功' })
  @ApiResponse({ status: 404, description: '节点不存在' })
  async delete(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    await this.service.delete(projectId, id, req.user.sub);
  }
}
