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

    return rows.map((r: any) => ({
      date: r.date,
      requests: Number(r.requests) || 0,
      tokens: Number(r.tokens) || 0,
      cost: Math.round((Number(r.cost) || 0) * 10000) / 10000,
    }));
  }
}
