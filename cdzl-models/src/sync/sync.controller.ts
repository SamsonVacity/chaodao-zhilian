import { Controller, Get, Post, Body, Query, UseGuards, ForbiddenException, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBody, ApiBearerAuth } from '@nestjs/swagger';
import { SyncService } from './sync.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('模型同步')
@Controller('api/v1/models/sync')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  private requireAdmin(req: any) {
    const user = req.user;
    if (!user || (user.role !== 'admin' && user.role !== 'maintainer')) {
      throw new ForbiddenException('仅管理员可执行此操作');
    }
  }

  @Post()
  @ApiOperation({ summary: '手动触发 Portkey 同步' })
  async triggerPortkeySync(@Req() req: any) {
    this.requireAdmin(req);
    return this.syncService.syncPortkey();
  }

  @Post('litellm')
  @ApiOperation({ summary: '手动触发 LiteLLM 同步' })
  async triggerLiteLLMSync(@Req() req: any) {
    this.requireAdmin(req);
    return this.syncService.syncFromLiteLLM();
  }

  @Post('openrouter')
  @ApiOperation({ summary: '手动触发 OpenRouter 同步' })
  async triggerOpenRouterSync(@Req() req: any) {
    this.requireAdmin(req);
    return this.syncService.syncFromOpenRouter();
  }

  @Post('import')
  @ApiOperation({ summary: '手动导入模型（CSV 或 JSON）' })
  @ApiQuery({ name: 'format', enum: ['csv', 'json'], required: true })
  @ApiBody({ schema: { type: 'string', example: 'name,type,provider\nmy-model,chat,custom' } })
  async importModels(
    @Req() req: any,
    @Body() body: any,
    @Query('format') format: 'csv' | 'json' = 'json',
  ) {
    this.requireAdmin(req);
    const data = typeof body === 'string' ? body : JSON.stringify(body);
    return this.syncService.importModels(data, format);
  }

  @Get('status')
  @ApiOperation({ summary: '查看同步状态' })
  getStatus(@Req() req: any) {
    this.requireAdmin(req);
    return this.syncService.getStatus();
  }
}
