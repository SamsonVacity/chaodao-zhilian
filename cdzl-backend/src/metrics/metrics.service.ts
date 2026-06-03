import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { ServerMetric } from './entities/server-metric.entity';

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  constructor(
    @InjectRepository(ServerMetric)
    private metricsRepository: Repository<ServerMetric>,
  ) {}

  async record(data: Partial<ServerMetric>): Promise<ServerMetric> {
    const metric = this.metricsRepository.create(data);
    return this.metricsRepository.save(metric);
  }

  async getLatest(serverId: string): Promise<ServerMetric | null> {
    return this.metricsRepository.findOne({
      where: { serverId },
      order: { recordedAt: 'DESC' },
    });
  }

  async getHistory(
    serverId: string,
    startTime?: Date,
    endTime?: Date,
    limit = 100,
  ): Promise<ServerMetric[]> {
    const where: any = { serverId };

    if (startTime && endTime) {
      where.recordedAt = Between(startTime, endTime);
    } else if (startTime) {
      where.recordedAt = MoreThanOrEqual(startTime);
    } else if (endTime) {
      where.recordedAt = LessThanOrEqual(endTime);
    }

    return this.metricsRepository.find({
      where,
      order: { recordedAt: 'DESC' },
      take: limit,
    });
  }

  async getServersList(): Promise<string[]> {
    const result = await this.metricsRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.serverId', 'serverId')
      .getRawMany();

    return result.map((r) => r.serverId);
  }

  async cleanup(before: Date): Promise<number> {
    const result = await this.metricsRepository.delete({
      recordedAt: LessThanOrEqual(before),
    });
    return result.affected || 0;
  }

  async getStats(serverId: string, period: '1h' | '24h' | '7d' = '24h') {
    const now = new Date();
    let startTime: Date;

    switch (period) {
      case '1h':
        startTime = new Date(now.getTime() - 60 * 60 * 1000);
        break;
      case '7d':
        startTime = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      default:
        startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }

    const metrics = await this.getHistory(serverId, startTime, now, 1000);

    if (metrics.length === 0) {
      return null;
    }

    const latest = metrics[0];

    return {
      serverId,
      period,
      current: {
        cpuUsage: latest.cpuUsage,
        memoryUsagePercent: latest.memoryUsagePercent,
        diskUsagePercent: latest.diskUsagePercent,
        uptime: latest.uptime,
      },
      average: {
        cpuUsage: this.average(metrics.map((m) => m.cpuUsage)),
        memoryUsagePercent: this.average(metrics.map((m) => m.memoryUsagePercent)),
      },
      max: {
        cpuUsage: Math.max(...metrics.map((m) => m.cpuUsage ?? 0)),
        memoryUsagePercent: Math.max(...metrics.map((m) => m.memoryUsagePercent ?? 0)),
      },
      dataPoints: metrics.length,
      timeRange: {
        start: startTime,
        end: now,
      },
    };
  }

  private average(values: (number | undefined | null)[]): number {
    const valid = values.filter((v): v is number => v != null);
    if (valid.length === 0) return 0;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  }
}