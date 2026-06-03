import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { MetricsService } from './metrics.service';
import { RecordMetricDto } from './dto/record-metric.dto';
import { QueryMetricDto } from './dto/query-metric.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('服务器监控')
@Controller('metrics')
export class MetricsController {
  constructor(private metricsService: MetricsService) {}

  @Post('record')
  @Public()
  @ApiOperation({ summary: '上报服务器指标数据（由 agent 调用）' })
  async record(@Body() data: RecordMetricDto) {
    return this.metricsService.record(data);
  }

  @Get('servers')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取所有服务器列表' })
  async getServers() {
    return this.metricsService.getServersList();
  }

  @Get('latest/:serverId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取服务器最新指标' })
  async getLatest(@Param('serverId') serverId: string) {
    return this.metricsService.getLatest(serverId);
  }

  @Get('history/:serverId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取服务器历史指标' })
  async getHistory(
    @Param('serverId') serverId: string,
    @Query() query: QueryMetricDto,
  ) {
    return this.metricsService.getHistory(serverId, undefined, undefined, query.limit);
  }

  @Get('stats/:serverId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取服务器统计概览' })
  async getStats(
    @Param('serverId') serverId: string,
    @Query('period') period: '1h' | '24h' | '7d' = '24h',
  ) {
    return this.metricsService.getStats(serverId, period);
  }
}