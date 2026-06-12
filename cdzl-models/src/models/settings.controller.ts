import { Controller, Get, Put, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

@ApiTags('系统设置')
@Controller('api/v1/models/settings')
export class SettingsController {
  private settings = {
    balanceStrategy: 'random', // random | weighted | latency
  };

  @Get()
  @ApiOperation({ summary: '获取系统设置' })
  getSettings() {
    return this.settings;
  }

  @Put()
  @ApiOperation({ summary: '更新系统设置' })
  updateSettings(@Body() body: any) {
    if (body.balanceStrategy) {
      this.settings.balanceStrategy = body.balanceStrategy;
    }
    return this.settings;
  }
}
