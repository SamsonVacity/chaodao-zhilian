import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { ChannelHealthLog } from './channel-health.entity';

@Injectable()
export class ChannelHealthService {
  private readonly logger = new Logger(ChannelHealthService.name);

  constructor(
    @InjectRepository(ChannelHealthLog)
    private readonly healthRepo: Repository<ChannelHealthLog>,
  ) {}

  /**
   * 记录健康检查结果
   */
  async recordHealthCheck(data: {
    channelId: number;
    channelName: string;
    status: string;
    responseTime?: number;
    success?: boolean;
    errorMessage?: string;
    checkType?: string;
  }): Promise<ChannelHealthLog> {
    const log = this.healthRepo.create({
      channelId: data.channelId,
      channelName: data.channelName,
      status: data.status,
      responseTime: data.responseTime,
      success: data.success,
      errorMessage: data.errorMessage,
      checkType: data.checkType || 'manual',
    });
    return this.healthRepo.save(log);
  }

  /**
   * 获取渠道健康历史
   */
  async getHealthHistory(
    channelId: number,
    params?: {
      range?: string;
      page?: number;
      pageSize?: number;
    },
  ): Promise<{ data: ChannelHealthLog[]; total: number }> {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 50, 200);
    const range = params?.range || '7d';

    const qb = this.healthRepo.createQueryBuilder('log')
      .where('log.channelId = :channelId', { channelId });

    // 时间范围过滤
    if (range !== 'all') {
      const days = range === '90d' ? 90 : range === '30d' ? 30 : 7;
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      qb.andWhere('log.createdAt >= :startDate', { startDate });
    }

    qb.orderBy('log.createdAt', 'DESC');
    qb.skip((page - 1) * pageSize).take(pageSize);

    const [data, total] = await qb.getManyAndCount();
    return { data, total };
  }

  /**
   * 获取渠道健康统计
   */
  async getHealthStats(channelId: number, range: string = '7d') {
    const days = range === '90d' ? 90 : range === '30d' ? 30 : 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const stats = await this.healthRepo
      .createQueryBuilder('log')
      .select([
        'COUNT(CASE WHEN log.status = \'good\' THEN 1 END) as "goodCount"',
        'COUNT(CASE WHEN log.status = \'warning\' THEN 1 END) as "warningCount"',
        'COUNT(CASE WHEN log.status = \'bad\' THEN 1 END) as "badCount"',
        'COUNT(1) as "totalChecks"',
        'AVG(log.responseTime) as "avgResponseTime"',
      ])
      .where('log.channelId = :channelId', { channelId })
      .andWhere('log.createdAt >= :startDate', { startDate })
      .getRawOne();

    const availability = stats?.totalChecks > 0
      ? Math.round(((stats.goodCount + stats.warningCount) / stats.totalChecks) * 100)
      : 100;

    return {
      goodCount: parseInt(stats?.goodCount) || 0,
      warningCount: parseInt(stats?.warningCount) || 0,
      badCount: parseInt(stats?.badCount) || 0,
      totalChecks: parseInt(stats?.totalChecks) || 0,
      avgResponseTime: Math.round(parseFloat(stats?.avgResponseTime) || 0),
      availability,
    };
  }

  /**
   * 获取所有渠道的健康概览
   */
  async getChannelsHealthOverview(range: string = '24h') {
    const startDate = new Date();
    if (range === '24h') {
      startDate.setHours(startDate.getHours() - 24);
    } else if (range === '7d') {
      startDate.setDate(startDate.getDate() - 7);
    } else {
      startDate.setDate(startDate.getDate() - 30);
    }

    const result = await this.healthRepo
      .createQueryBuilder('log')
      .select('log.channelId', 'channelId')
      .addSelect('log.channelName', 'channelName')
      .addSelect([
        'COUNT(CASE WHEN log.status = \'good\' THEN 1 END) as "goodCount"',
        'COUNT(CASE WHEN log.status = \'warning\' THEN 1 END) as "warningCount"',
        'COUNT(CASE WHEN log.status = \'bad\' THEN 1 END) as "badCount"',
        'AVG(log.responseTime) as "avgResponseTime"',
      ])
      .where('log.createdAt >= :startDate', { startDate })
      .groupBy('log.channelId')
      .addGroupBy('log.channelName')
      .getRawMany();

    return result.map(row => ({
      channelId: row.channelId,
      channelName: row.channelName,
      goodCount: parseInt(row.goodCount) || 0,
      warningCount: parseInt(row.warningCount) || 0,
      badCount: parseInt(row.badCount) || 0,
      avgResponseTime: Math.round(parseFloat(row.avgResponseTime) || 0),
      availability: (parseInt(row.goodCount) + parseInt(row.warningCount)) /
        Math.max(1, parseInt(row.goodCount) + parseInt(row.warningCount) + parseInt(row.badCount)) * 100,
    }));
  }

  /**
   * 清理旧记录 (保留 90 天)
   */
  async cleanupOldRecords(daysToKeep: number = 90): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

    const result = await this.healthRepo
      .createQueryBuilder()
      .delete()
      .where('"createdAt" < :cutoff', { cutoff: cutoffDate })
      .execute();

    const affected = result.affected || 0;
    if (affected > 0) {
      this.logger.log(`清理 ${affected} 条过期健康记录`);
    }
    return affected;
  }
}
