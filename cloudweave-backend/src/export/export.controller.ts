import {
  Controller, Get, Post, Body, Param, Res, UseGuards, Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { ExportService } from './export.service';
import { ExportDto } from './dto/export.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import * as fs from 'fs';

@ApiTags('导出管理')
@Controller('projects/:projectId/exports')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ExportController {
  constructor(private readonly service: ExportService) {}

  @Post()
  @ApiOperation({ summary: '导出小说（支持 TXT/EPUB/PDF）' })
  @ApiResponse({ status: 201, description: '导出成功' })
  @ApiResponse({ status: 404, description: '没有可导出的章节' })
  async export(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: ExportDto) {
    return this.service.export(projectId, req.user.sub, dto.format);
  }

  @Get()
  @ApiOperation({ summary: '获取导出历史' })
  @ApiResponse({ status: 200, description: '导出记录列表' })
  async getExports(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.getExports(projectId, req.user.sub);
  }

  @Get(':id/download')
  @ApiOperation({ summary: '下载导出文件' })
  @ApiResponse({ status: 200, description: '文件下载' })
  @ApiResponse({ status: 404, description: '文件不存在' })
  async download(
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const file = await this.service.getExportFile(projectId, id, req.user.sub);

    if (!fs.existsSync(file.filePath)) {
      return res.status(404).json({ message: '文件已过期' });
    }

    const ext = file.format === 'txt' ? '.txt' : file.format === 'epub' ? '.html' : '.html';
    const filename = `novel${ext}`;

    res.setHeader('Content-Type', file.format === 'txt' ? 'text/plain' : 'text/html');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    res.sendFile(file.filePath);
  }
}
