import { Controller, Get, Post } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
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
  @ApiOperation({ summary: '手动触发 LiteLLM 同步（补全国产模型等）' })
  async triggerLiteLLMSync() {
    return this.syncService.syncFromLiteLLM();
  }

  @Get('status')
  @ApiOperation({ summary: '查看同步状态' })
  getStatus() {
    return this.syncService.getStatus();
  }
}
