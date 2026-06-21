import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { LlmConfigService } from './config.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';

@Controller('llm-config')
@UseGuards(JwtAuthGuard)
export class LlmConfigController {
  constructor(private readonly configService: LlmConfigService) {}

  // ========== Config Meta ==========

  @Get('meta')
  async getAllMeta() {
    return this.configService.getAllMeta();
  }

  @Get('meta/:key')
  async getMeta(@Param('key') key: string) {
    return this.configService.getMeta(key);
  }

  @Post('meta/:key')
  async setMeta(
    @Param('key') key: string,
    @Body() body: { value: string },
  ) {
    return this.configService.setMeta(key, body.value);
  }

  @Delete('meta/:key')
  async deleteMeta(@Param('key') key: string) {
    await this.configService.deleteMeta(key);
    return { message: `Config meta key "${key}" deleted` };
  }

  // ========== Embedding Config ==========

  @Get('embedding')
  async getEmbeddingConfig() {
    return this.configService.getEmbeddingConfig();
  }

  @Put('embedding')
  async updateEmbeddingConfig(@Body() dto: any) {
    return this.configService.updateEmbeddingConfig(dto);
  }
}
