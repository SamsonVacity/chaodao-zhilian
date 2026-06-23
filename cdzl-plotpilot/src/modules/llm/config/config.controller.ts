import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { LlmConfigService } from './config.service';

@Controller('llm-config')
export class LlmConfigController {
  constructor(private readonly configService: LlmConfigService) {}

  // ========== Config Meta ==========

  @Get('meta')
  async getAllMeta(@CurrentUser('id') uid: string) {
    return this.configService.getAllMeta(uid);
  }

  @Get('meta/map')
  async getAllMetaAsMap(@CurrentUser('id') uid: string) {
    return this.configService.getAllMetaAsMap(uid);
  }

  @Get('meta/prefix/:prefix')
  async getMetaByPrefix(@Param('prefix') prefix: string, @CurrentUser('id') uid: string) {
    return this.configService.getMetaByPrefix(uid, prefix);
  }

  @Get('meta/:key')
  async getMeta(@Param('key') key: string, @CurrentUser('id') uid: string) {
    return this.configService.getMeta(uid, key);
  }

  @Post('meta/:key')
  async setMeta(
    @Param('key') key: string,
    @Body() body: { value: string },
    @CurrentUser('id') uid: string,
  ) {
    return this.configService.setMeta(uid, key, body.value);
  }

  @Post('meta/batch')
  async setMetaBatch(@Body() body: Record<string, string>, @CurrentUser('id') uid: string) {
    return this.configService.setMetaBatch(uid, body);
  }

  @Delete('meta/:key')
  async deleteMeta(@Param('key') key: string, @CurrentUser('id') uid: string) {
    await this.configService.deleteMeta(uid, key);
    return { message: `Config meta key "${key}" deleted` };
  }

  // ========== Embedding Config ==========

  @Get('embedding')
  async getEmbeddingConfig(@CurrentUser('id') uid: string) {
    return this.configService.getEmbeddingConfig(uid);
  }

  @Put('embedding')
  async updateEmbeddingConfig(@Body() dto: any, @CurrentUser('id') uid: string) {
    return this.configService.updateEmbeddingConfig(uid, dto);
  }

  // ========== P1 补强 API ==========

  @Get('llm-call')
  async getLlmCallConfig(@CurrentUser('id') uid: string) {
    return this.configService.getLlmCallConfig(uid);
  }

  @Get('writing')
  async getWritingConfig(@CurrentUser('id') uid: string) {
    return this.configService.getWritingConfig(uid);
  }

  @Get('export')
  async exportConfig(@CurrentUser('id') uid: string) {
    return this.configService.exportConfig(uid);
  }

  @Post('import')
  async importConfig(@Body() config: any, @CurrentUser('id') uid: string) {
    return this.configService.importConfig(uid, config);
  }
}
