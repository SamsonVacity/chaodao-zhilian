import { Controller, Get, Post, Body, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBody, ApiBearerAuth } from '@nestjs/swagger';
import { SyncService } from './sync.service';
import { JwtAuthGuard, Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('模型同步')
@Controller('api/v1/models/sync')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post()
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '手动触发 Portkey 同步' })
  async triggerPortkeySync() {
    return this.syncService.syncPortkey();
  }

  @Post('litellm')
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '手动触发 LiteLLM 同步' })
  async triggerLiteLLMSync() {
    return this.syncService.syncFromLiteLLM();
  }

  @Post('openrouter')
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '手动触发 OpenRouter 同步' })
  async triggerOpenRouterSync() {
    return this.syncService.syncFromOpenRouter();
  }

  @Post('import')
  @Roles('admin', 'maintainer')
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
  @Roles('admin', 'maintainer')
  @ApiOperation({ summary: '查看同步状态' })
  getStatus() {
    return this.syncService.getStatus();
  }
}
