import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExcludeEndpoint } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { ChannelMetricsService } from '../common/channel-metrics.service';

@ApiTags('Prometheus 指标')
@Controller()
export class PrometheusController {
  private readonly startTime = Date.now();

  constructor(
    @InjectRepository(Channel) private readonly channelRepo: Repository<Channel>,
    @InjectRepository(Token) private readonly tokenRepo: Repository<Token>,
    @InjectRepository(Log) private readonly logRepo: Repository<Log>,
    private readonly metricsService: ChannelMetricsService,
  ) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @ApiExcludeEndpoint()
  async getMetrics() {
    const lines: string[] = [];

    lines.push('# HELP cdzl_uptime_seconds 服务运行时间（秒）');
    lines.push('# TYPE cdzl_uptime_seconds gauge');
    lines.push(`cdzl_uptime_seconds ${Math.floor((Date.now() - this.startTime) / 1000)}`);

    lines.push('# HELP cdzl_channels_total 渠道总数');
    lines.push('# TYPE cdzl_channels_total gauge');
    const totalChannels = await this.channelRepo.count();
    lines.push(`cdzl_channels_total ${totalChannels}`);

    lines.push('# HELP cdzl_channels_active 活跃渠道数');
    lines.push('# TYPE cdzl_channels_active gauge');
    const activeChannels = await this.channelRepo.count({ where: { status: 1 } });
    lines.push(`cdzl_channels_active ${activeChannels}`);

    lines.push('# HELP cdzl_tokens_total 令牌总数');
    lines.push('# TYPE cdzl_tokens_total gauge');
    const totalTokens = await this.tokenRepo.count();
    lines.push(`cdzl_tokens_total ${totalTokens}`);

    lines.push('# HELP cdzl_tokens_active 活跃令牌数');
    lines.push('# TYPE cdzl_tokens_active gauge');
    const activeTokens = await this.tokenRepo.count({ where: { status: 1 } });
    lines.push(`cdzl_tokens_active ${activeTokens}`);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayLogs = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(*)', 'count')
      .addSelect('SUM(log.totalTokens)', 'tokens')
      .addSelect('SUM(log.cost)', 'cost')
      .addSelect('AVG(log.latencyMs)', 'latency')
      .where('log.createdAt >= :today', { today })
      .getRawOne();

    lines.push('# HELP cdzl_requests_today 今日请求数');
    lines.push('# TYPE cdzl_requests_today gauge');
    lines.push(`cdzl_requests_today ${parseInt(todayLogs?.count) || 0}`);

    lines.push('# HELP cdzl_tokens_today 今日 token 用量');
    lines.push('# TYPE cdzl_tokens_today gauge');
    lines.push(`cdzl_tokens_today ${parseInt(todayLogs?.tokens) || 0}`);

    lines.push('# HELP cdzl_cost_today_usd 今日费用 (USD)');
    lines.push('# TYPE cdzl_cost_today_usd gauge');
    lines.push(`cdzl_cost_today_usd ${parseFloat(todayLogs?.cost) || 0}`);

    lines.push('# HELP cdzl_avg_latency_ms 今日平均延迟 (ms)');
    lines.push('# TYPE cdzl_avg_latency_ms gauge');
    lines.push(`cdzl_avg_latency_ms ${Math.round(parseFloat(todayLogs?.latency) || 0)}`);

    const channelMetrics = this.metricsService.getAllMetrics();
    lines.push('# HELP cdzl_channel_concurrent_requests 渠道并发请求数');
    lines.push('# TYPE cdzl_channel_concurrent_requests gauge');
    lines.push('# HELP cdzl_channel_rpm 渠道每分钟请求数');
    lines.push('# TYPE cdzl_channel_rpm gauge');
    lines.push('# HELP cdzl_channel_tpm 渠道每分钟 token 数');
    lines.push('# TYPE cdzl_channel_tpm gauge');

    for (const [channelId, metrics] of Object.entries(channelMetrics)) {
      lines.push(`cdzl_channel_concurrent_requests{channel_id="${channelId}"} ${metrics.concurrency}`);
      lines.push(`cdzl_channel_rpm{channel_id="${channelId}"} ${metrics.rpm}`);
      lines.push(`cdzl_channel_tpm{channel_id="${channelId}"} ${metrics.tpm}`);
    }

    const totalLogs = await this.logRepo.count();
    lines.push('# HELP cdzl_requests_total 总请求数');
    lines.push('# TYPE cdzl_requests_total counter');
    lines.push(`cdzl_requests_total ${totalLogs}`);

    return lines.join('\n') + '\n';
  }
}
