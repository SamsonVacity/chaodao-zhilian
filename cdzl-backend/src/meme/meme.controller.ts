import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Put,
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
import { PublicWorkshopPreview, WorkshopAccess } from '../permissions/workshop-access.guard';
import { CaptionDto, CreateGenerationDto } from './dto/create-generation.dto';
import { MemeService } from './meme.service';

@ApiTags('表情工坊')
@ApiBearerAuth()
@Controller('memes')
@WorkshopAccess('meme')
export class MemeController {
  constructor(private readonly svc: MemeService) {}

  @Get('templates')
  @ApiOperation({ summary: '模板列表（来自渲染引擎，已过滤白名单）' })
  templates() {
    return this.svc.getTemplates();
  }

  @Get('templates/:key/preview')
  @PublicWorkshopPreview()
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

  @Delete('assets/:id')
  @ApiOperation({ summary: '删除本人上传的私人素材并返还已结算存储空间' })
  deleteAsset(@Req() req: any, @Param('id') id: string) {
    return this.svc.deleteAsset(req.user.id,id);
  }

  @Post('generations')
  @HttpCode(202)
  @ApiOperation({ summary: '提交生成任务，异步返回任务 ID' })
  generate(@Req() req: any, @Body() body: CreateGenerationDto) {
    return this.svc.createGeneration(req.user.id, body);
  }

  @Get('preferences/loop')
  @Header('Cache-Control', 'private, no-store')
  loopPreference(@Req() req: { user?: { id: string } }) {
    return this.svc.loopPreference(req.user?.id ?? '');
  }

  @Put('preferences/loop')
  @Header('Cache-Control', 'private, no-store')
  saveLoopPreference(@Req() req: { user?: { id: string } }, @Body() body: { loopGif?: unknown }) {
    if (!body || typeof body.loopGif !== 'boolean' || Object.keys(body).length !== 1) {
      throw new BadRequestException('请指定动图循环开关');
    }
    return this.svc.loopPreference(req.user?.id ?? '', body.loopGif);
  }

  @Get('usage/storage')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '本人表情素材及成功作品的登记字节数' })
  storageUsage(@Req() req: { user?: { id: string } }) {
    return this.svc.storageUsage(req.user?.id ?? '');
  }

  @Get('usage/storage/orphans')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '只读列出本人目录中未登记的素材文件，不会自动删除' })
  storageOrphans(@Req() req: { user?: { id: string } }) {
    return this.svc.storageOrphans(req.user?.id ?? '');
  }

  @Get('usage/daily')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '本人今日表情任务用量与剩余额度' })
  usage(@Req() req: { user?: { id: string } }) {
    return this.svc.dailyUsage(req.user?.id ?? '');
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
  @ApiOperation({ summary: '读取本人上传的素材或生成成功的图片' })
  async asset(@Param('name') name: string, @Res() res: Response, @Req() req: { user?: { id: string } }) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const { buffer, contentType } = await this.svc.readOwnedFile(req.user?.id ?? '', name);
    res.setHeader('Content-Type', contentType);
    res.send(buffer);
  }

  @Post('caption')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'AI 生成配文（需要配置 MEME_AI_API_KEY）' })
  caption(@Body() body: CaptionDto, @Req() req: { user?: { id: string } }) {
    if (!body?.scene?.trim()) throw new BadRequestException('场景描述不能为空');
    return this.svc.makeCaption(req.user?.id ?? '', body.scene.trim(), body.count || 1, body.tone || '沙雕');
  }
}
