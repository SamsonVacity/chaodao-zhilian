import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Log } from '../logs/log.entity';
import { Token } from '../tokens/token.entity';
import { Channel } from '../channels/channel.entity';
import { CustomModelService } from '../models/custom-model.service';

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    @InjectRepository(Log) private readonly logRepo: Repository<Log>,
    @InjectRepository(Token) private readonly tokenRepo: Repository<Token>,
    @InjectRepository(Channel) private readonly channelRepo: Repository<Channel>,
    private readonly customModelService: CustomModelService,
  ) {}

  async getStats() {
    const [
      totalRequests,
      totalTokens,
      totalCost,
      activeTokens,
      activeChannels,
      modelResult,
    ] = await Promise.all([
      this.logRepo.count(),
      this.logRepo
        .createQueryBuilder('log')
        .select('SUM(log.totalTokens)', 'sum')
        .getRawOne()
        .then((r: any) => Number(r?.sum) || 0),
      this.logRepo
        .createQueryBuilder('log')
        .select('SUM(log.cost)', 'sum')
        .getRawOne()
        .then((r: any) => Number(r?.sum) || 0),
      this.tokenRepo.count({ where: { status: 1 } }),
      this.channelRepo.count({ where: { status: 1 } }),
      this.customModelService.findAll({ pageSize: 1 }),
    ]);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayRequests = await this.logRepo
      .createQueryBuilder('log')
      .where('log.createdAt >= :today', { today })
      .getCount();
    const todayTokens = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.totalTokens)', 'sum')
      .where('log.createdAt >= :today', { today })
      .getRawOne()
      .then((r: any) => Number(r?.sum) || 0);
    const todayCost = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.cost)', 'sum')
      .where('log.createdAt >= :today', { today })
      .getRawOne()
      .then((r: any) => Number(r?.sum) || 0);

    return {
      totalRequests,
      totalTokens,
      totalCost: Math.round(totalCost * 10000) / 10000,
      todayRequests,
      todayTokens,
      todayCost: Math.round(todayCost * 10000) / 10000,
      activeTokens,
      activeChannels,
      totalModels: modelResult.total,
    };
  }

  /** 模型调用排行（按调用次数降序） */
  async getModelRanking(limit: number = 10) {
    const totalResult = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(1)', 'count')
      .getRawOne();
    const totalCalls = parseInt(totalResult?.count) || 1; // 避免除零

    const rows = await this.logRepo
      .createQueryBuilder('log')
      .select('log.model', 'model')
      .addSelect('COUNT(1)', 'calls')
      .addSelect('SUM(log.cost)', 'cost')
      .where('log.model IS NOT NULL')
      .groupBy('log.model')
      .orderBy('COUNT(1)', 'DESC')
      .limit(limit)
      .getRawMany();

    return rows.map((r: any, idx: number) => {
      const calls = parseInt(r.calls) || 0;
      return {
        rank: idx + 1,
        model: r.model,
        calls,
        cost: Math.round((parseFloat(r.cost) || 0) * 100) / 100,
        percentage: Math.round((calls / totalCalls) * 1000) / 10, // 保留一位小数
      };
    });
  }

  async getTrend(days: number = 7) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    const rows = await this.logRepo
      .createQueryBuilder('log')
      .select([
        "DATE(log.createdAt) as date",
        "COUNT(*) as requests",
        "SUM(log.totalTokens) as tokens",
        "SUM(log.cost) as cost",
      ])
      .where('log.createdAt >= :startDate', { startDate })
      .groupBy("DATE(log.createdAt)")
      .orderBy("DATE(log.createdAt)", "ASC")
      .getRawMany();

    // 没有调用的日期也要补 0，否则图表的 X 轴会缺天、看着像「没数据」
    const byDate = new Map<string, any>();
    for (const r of rows as any[]) {
      const key = typeof r.date === 'string' ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10);
      byDate.set(key, r);
    }

    const result: Array<{ date: string; requests: number; tokens: number; cost: number }> = [];
    const cursor = new Date(startDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    while (cursor <= today) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      const hit = byDate.get(key);
      result.push({
        date: key,
        requests: Number(hit?.requests) || 0,
        tokens: Number(hit?.tokens) || 0,
        cost: Math.round((Number(hit?.cost) || 0) * 10000) / 10000,
      });
      cursor.setDate(cursor.getDate() + 1);
    }

    return result;
  }
}
