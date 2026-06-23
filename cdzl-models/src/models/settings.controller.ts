import { Controller, Get, Put, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Roles, Public } from '../common/guards/jwt-auth.guard';

@ApiTags('系统设置')
@Controller('api/v1/models/settings')
@ApiBearerAuth()
export class SettingsController {
  private settings = {
    balanceStrategy: 'random', // random | weighted | latency
  };

  @Get()
  @Public()
  @ApiOperation({ summary: '获取系统设置' })
  getSettings() {
    return this.settings;
  }

  @Put()
  @Roles('admin')
  @ApiOperation({ summary: '更新系统设置' })
  updateSettings(@Body() body: any) {
    if (body.balanceStrategy) {
      this.settings.balanceStrategy = body.balanceStrategy;
    }
    return this.settings;
  }
}
