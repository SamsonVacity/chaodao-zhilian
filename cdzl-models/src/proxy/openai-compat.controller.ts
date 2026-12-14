import { Controller, Post, Get, All, Req, Res, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ProxyService } from './proxy.service';
import { Request, Response } from 'express';
import { Public } from '../common/guards/jwt-auth.guard';

/**
 * OpenAI 兼容控制器
 *
 * 为标准 OpenAI 客户端（OpenClaw、OpenAI SDK、LangChain 等）提供
 * 开箱即用的端点，不需要额外配置路径前缀。
 *
 * 端点:
 *   POST /v1/chat/completions     — 聊天补全
 *   POST /v1/embeddings           — 向量嵌入
 *   POST /v1/images/generations   — 图片生成
 *   POST /v1/images/edits         — 图片编辑（multipart）
 *   POST /v1/images/variations    — 图片变体（multipart）
 *   POST /v1/audio/transcriptions — 音频转录（multipart）
 *   POST /v1/audio/translations   — 音频翻译（multipart）
 *   POST /v1/audio/speech         — 语音合成
 *   GET  /v1/models               — 可用模型列表
 *
 * Base URL: https://www.cdzl.cloud
 */
@ApiTags('OpenAI 兼容')
@Controller('v1')
@Public()
export class OpenAiCompatController {
  constructor(private readonly proxyService: ProxyService) {}

  @Post('chat/completions')
  // Nest 的 @Post 默认 201，但 OpenAI 兼容客户端按 200 判成功，
  // 部分 SDK（含严格校验 state 的封装）会把 201 当异常，这里强制 200。
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '聊天补全（OpenAI 标准路径）' })
  async chatCompletions(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.chatCompletions(req, res);
  }

  @All('embeddings')
  @ApiOperation({ summary: '向量嵌入（OpenAI 标准路径）' })
  async embeddings(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.embeddings(req, res);
  }

  @All('images/generations')
  @ApiOperation({ summary: '图片生成（OpenAI 标准路径）' })
  async imagesGenerations(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.imagesGenerations(req, res);
  }

  @All('images/edits')
  @ApiOperation({ summary: '图片编辑（OpenAI 标准路径，multipart）' })
  async imagesEdits(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.imagesEdits(req, res);
  }

  @All('images/variations')
  @ApiOperation({ summary: '图片变体（OpenAI 标准路径，multipart）' })
  async imagesVariations(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.imagesVariations(req, res);
  }

  @All('audio/transcriptions')
  @ApiOperation({ summary: '音频转录（OpenAI 标准路径）' })
  async audioTranscriptions(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.audioHandler(req, res, 'transcriptions');
  }

  @All('audio/translations')
  @ApiOperation({ summary: '音频翻译（OpenAI 标准路径）' })
  async audioTranslations(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.audioHandler(req, res, 'translations');
  }

  @All('audio/speech')
  @ApiOperation({ summary: '语音合成（OpenAI 标准路径）' })
  async audioSpeech(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.audioHandler(req, res, 'speech');
  }

  @Get('models')
  @ApiOperation({ summary: '模型列表（OpenAI 标准路径）' })
  async listModels(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.modelsList(req, res);
  }
}
