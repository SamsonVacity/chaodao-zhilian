import { Controller, All, Req, Res, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ProxyService } from './proxy.service';
import { Request, Response } from 'express';

@ApiTags('AI 代理转发')
@Controller('proxy/v1')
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
}
