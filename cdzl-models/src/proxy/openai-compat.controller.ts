import { Controller, Post, Get, Req, Res } from '@nestjs/common';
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
 *   POST /v1/chat/completions  — 聊天补全
 *   GET  /v1/models             — 可用模型列表
 *
 * Base URL: https://www.cdzl.cloud
 */
@ApiTags('OpenAI 兼容')
@Controller('v1')
@Public()
export class OpenAiCompatController {
  constructor(private readonly proxyService: ProxyService) {}

  @Post('chat/completions')
  @ApiOperation({ summary: '聊天补全（OpenAI 标准路径）' })
  async chatCompletions(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.chatCompletions(req, res);
  }

  @Get('models')
  @ApiOperation({ summary: '模型列表（OpenAI 标准路径）' })
  async listModels(@Req() req: Request, @Res() res: Response) {
    return this.proxyService.modelsList(req, res);
  }
}
