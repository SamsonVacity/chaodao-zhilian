import { Controller, Get, Post, Body, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBody } from '@nestjs/swagger';
import { SyncService } from './sync.service';

@ApiTags('模型同步')
@Controller('api/v1/models/sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post()
  @ApiOperation({ summary: '手动触发 Portkey 同步' })
  async triggerPortkeySync() {
    return this.syncService.syncPortkey();
  }

  @Post('litellm')
  @ApiOperation({ summary: '手动触发 LiteLLM 同步' })
  async triggerLiteLLMSync() {
    return this.syncService.syncFromLiteLLM();
  }

  @Post('openrouter')
  @ApiOperation({ summary: '手动触发 OpenRouter 同步' })
  async triggerOpenRouterSync() {
    return this.syncService.syncFromOpenRouter();
  }

  @Post('import')
  @ApiOperation({ summary: '手动导入模型（CSV 或 JSON）' })
  @ApiQuery({ name: 'format', enum: ['csv', 'json'], required: true })
  @ApiBody({ schema: { type: 'string', example: 'name,type,provider\nmy-model,chat,custom' } })
  async importModels(
    @Body() body: any,
    @Query('format') format: 'csv' | 'json' = 'json',
  ) {
    const data = typeof body === 'string' ? body : JSON.stringify(body);
    return this.syncService.importModels(data, format);
  }

  @Get('status')
  @ApiOperation({ summary: '查看同步状态' })
  getStatus() {
    return this.syncService.getStatus();
  }
}
