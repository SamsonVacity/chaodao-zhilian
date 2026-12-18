import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { CaptionDto, CreateGenerationDto } from './dto/create-generation.dto';
import { MemeService } from './meme.service';

@ApiTags('表情工坊')
@ApiBearerAuth()
@Controller('memes')
export class MemeController {
  constructor(private readonly svc: MemeService) {}

  @Get('templates')
  @ApiOperation({ summary: '模板列表（来自渲染引擎，已过滤白名单）' })
  templates() {
    return this.svc.getTemplates();
  }

  @Get('templates/:key/preview')
  @Public()
  @ApiOperation({ summary: '模板预览图（公开，供 img 标签直接使用）' })
  async preview(@Param('key') key: string, @Res() res: Response) {
    const { buffer, contentType } = await this.svc.getPreview(key);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.send(buffer);
  }

  @Post('assets')
  @ApiOperation({ summary: '上传源图，返回素材 ID' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  upload(@Req() req: any, @UploadedFile() file: any) {
    return this.svc.uploadAsset(req.user.id, file);
  }

  @Post('generations')
  @HttpCode(202)
  @ApiOperation({ summary: '提交生成任务，异步返回任务 ID' })
  generate(@Req() req: any, @Body() body: CreateGenerationDto) {
    return this.svc.createGeneration(req.user.id, body);
  }

  @Get('generations')
  @ApiOperation({ summary: '我的生成历史' })
  history(@Req() req: any, @Query('limit') limit?: string) {
    const n = Number(limit || 20);
    return this.svc.listGenerations(req.user.id, Number.isFinite(n) ? n : 20);
  }

  @Get('generations/:id')
  @ApiOperation({ summary: '查询单个生成任务状态' })
  status(@Req() req: any, @Param('id') id: string) {
    return this.svc.getGeneration(req.user.id, id);
  }

  @Get('assets/:name')
  @Public()
  @ApiOperation({ summary: '读取已生成图片（公开，文件名不可猜）' })
  async asset(@Param('name') name: string, @Res() res: Response) {
    const { buffer, contentType } = await this.svc.readStoredFile(name);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  }

  @Post('caption')
  @ApiOperation({ summary: 'AI 生成配文（需要配置 MEME_AI_API_KEY）' })
  caption(@Body() body: CaptionDto) {
    if (!body?.scene?.trim()) throw new BadRequestException('场景描述不能为空');
    return this.svc.makeCaption(body.scene.trim(), body.count || 1, body.tone || '沙雕');
  }
}
