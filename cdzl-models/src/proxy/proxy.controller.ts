import { Controller, All, Req, Res, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ProxyService } from './proxy.service';
import { Request, Response } from 'express';
import { Public } from '../common/guards/jwt-auth.guard';

@ApiTags('AI 代理转发')
@Controller('api/v1/models')
@Public()
export class ProxyController {
  constructor(private readonly proxyService: ProxyService) {}

  @All('chat/completions')
  @ApiOperation({ summary: '聊天补全（OpenAI 兼容）' })
  async chatCompletions(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.chatCompletions(req, res);
  }

  @Get('models')
  @ApiOperation({ summary: '模型列表（OpenAI 兼容）' })
  async modelsList(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.modelsList(req, res);
  }

  @All('embeddings')
  @ApiOperation({ summary: '向量嵌入（OpenAI 兼容）' })
  async embeddings(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.embeddings(req, res);
  }

  @All('images/generations')
  @ApiOperation({ summary: '图片生成（OpenAI 兼容）' })
  async imagesGenerations(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.imagesGenerations(req, res);
  }

  @All('images/edits')
  @ApiOperation({ summary: '图片编辑（multipart，OpenAI 兼容）' })
  async imagesEdits(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.imagesEdits(req, res);
  }

  @All('images/variations')
  @ApiOperation({ summary: '图片变体（multipart，OpenAI 兼容）' })
  async imagesVariations(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.imagesVariations(req, res);
  }

  @All('audio/transcriptions')
  @ApiOperation({ summary: '音频转录' })
  async audioTranscriptions(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.audioHandler(req, res, 'transcriptions');
  }

  @All('audio/translations')
  @ApiOperation({ summary: '音频翻译' })
  async audioTranslations(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.audioHandler(req, res, 'translations');
  }

  @All('audio/speech')
  @ApiOperation({ summary: '语音合成' })
  async audioSpeech(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.audioHandler(req, res, 'speech');
  }
}
