import {
  Controller, Get, Post, Put, Delete, Body, Param, Req,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ChaptersService } from './chapters.service';
import { CreateChapterDto } from './dto/create-chapter.dto';
import { UpdateChapterDto } from './dto/update-chapter.dto';
import { GenerateChapterDto } from './dto/generate-chapter.dto';
import { PolishChapterDto } from './dto/polish-chapter.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('章节管理')
@Controller('projects/:projectId/chapters')
@ApiBearerAuth()
export class ChaptersController {
  constructor(private readonly service: ChaptersService) {}

  @Get()
  @ApiOperation({ summary: '获取项目章节列表（按章节号排序）' })
  @ApiResponse({ status: 200, description: '章节列表' })
  findAll(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.findAll(projectId, req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取章节详情（含内容）' })
  @ApiResponse({ status: 200, description: '章节详情' })
  @ApiResponse({ status: 404, description: '章节不存在' })
  findOne(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    return this.service.findOne(projectId, id, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: '创建章节' })
  @ApiResponse({ status: 201, description: '创建成功' })
  @ApiResponse({ status: 409, description: '章节序号已存在' })
  create(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: CreateChapterDto) {
    return this.service.create(projectId, req.user.sub, dto);
  }

  @Post(':id/generate')
  @ApiOperation({ summary: 'AI 生成章节正文' })
  @ApiResponse({ status: 201, description: '生成成功' })
  @ApiResponse({ status: 400, description: 'AI 生成失败' })
  @ApiResponse({ status: 404, description: '章节不存在' })
  async generate(
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: GenerateChapterDto,
  ) {
    return this.service.generateChapter(projectId, id, req.user.sub, dto);
  }

  @Post(':id/polish')
  @ApiOperation({ summary: 'AI 润色/重写章节' })
  @ApiResponse({ status: 200, description: '润色成功' })
  @ApiResponse({ status: 400, description: 'AI 润色失败' })
  @ApiResponse({ status: 404, description: '章节不存在' })
  async polish(
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: PolishChapterDto,
  ) {
    return this.service.polishChapter(projectId, id, req.user.sub, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '编辑章节' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '章节不存在' })
  update(
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: UpdateChapterDto,
  ) {
    return this.service.update(projectId, id, req.user.sub, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除章节' })
  @ApiResponse({ status: 204, description: '删除成功' })
  @ApiResponse({ status: 404, description: '章节不存在' })
  async delete(@Param('projectId') projectId: string, @Param('id') id: string, @Req() req: any) {
    await this.service.delete(projectId, id, req.user.sub);
  }

  @Post(':id/regenerate')
  @ApiOperation({ summary: '单章 AI 重生成（保存历史版本）' })
  @ApiResponse({ status: 200, description: '重生成成功' })
  async regenerate(
    @CurrentUser('id') userId: string,
    @Param('projectId') projectId: string,
    @Param('id') chapterId: string,
    @Body() body: { model?: string; wordsPerChapter?: number },
  ) {
    return this.chaptersService.regenerateChapter(projectId, chapterId, userId, body);
  }

  @Get(':id/history')
  @ApiOperation({ summary: '获取章节历史版本列表' })
  @ApiResponse({ status: 200, description: '历史版本列表' })
  async getHistory(
    @CurrentUser('id') userId: string,
    @Param('projectId') projectId: string,
    @Param('id') chapterId: string,
  ) {
    return this.chaptersService.getHistory(projectId, chapterId, userId);
  }

  @Post(':id/restore/:versionIndex')
  @ApiOperation({ summary: '还原到指定历史版本' })
  @ApiResponse({ status: 200, description: '还原成功' })
  async restoreVersion(
    @CurrentUser('id') userId: string,
    @Param('projectId') projectId: string,
    @Param('id') chapterId: string,
    @Param('versionIndex') versionIndex: number,
  ) {
    return this.chaptersService.restoreVersion(projectId, chapterId, userId, versionIndex);
  }

}