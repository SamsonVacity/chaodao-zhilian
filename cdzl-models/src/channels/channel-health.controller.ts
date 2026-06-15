import { Controller, Get, Post, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ChannelHealthService } from './channel-health.service';

@ApiTags('渠道健康历史')
@Controller('api/v1/models/channels/:channelId/health')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ChannelHealthController {
  constructor(private readonly healthService: ChannelHealthService) {}

  @Get()
  @ApiOperation({ summary: '获取渠道健康历史' })
  getHealthHistory(
    @Param('channelId') channelId: number,
    @Query('range') range?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.healthService.getHealthHistory(channelId, {
      range,
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 50,
    });
  }

  @Get('stats')
  @ApiOperation({ summary: '获取渠道健康统计' })
  getHealthStats(
    @Param('channelId') channelId: number,
    @Query('range') range?: string,
  ) {
    return this.healthService.getHealthStats(channelId, range || '7d');
  }

  @Get('overview')
  @ApiOperation({ summary: '获取所有渠道健康概览' })
  getChannelsHealthOverview(@Query('range') range?: string) {
    return this.healthService.getChannelsHealthOverview(range || '24h');
  }
}
