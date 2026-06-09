import { Controller, Get, Post } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SyncService } from './sync.service';

@ApiTags('模型同步')
@Controller('api/v1/models/sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post()
  @ApiOperation({ summary: '手动触发模型同步（从 Portkey-AI 拉取）' })
  async triggerSync() {
    return this.syncService.syncAll();
  }

  @Get('status')
  @ApiOperation({ summary: '查看同步状态' })
  getStatus() {
    return this.syncService.getStatus();
  }
}
