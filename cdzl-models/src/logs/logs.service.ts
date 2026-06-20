import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual, IsNull } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { Log } from './log.entity';

export interface CreateLogDto {
  tokenId?: number;
  tokenName?: string;
  model?: string;
  type: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  cost?: number;
  latencyMs?: number;
  statusCode?: number;
  success?: boolean;
  errorMessage?: string;
  userIp?: string;
}

export interface LogQuery {
  type?: string;
  tokenId?: number;
  model?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
  query?: string;   // 搜索关键词（模型名/令牌名）
  status?: string;   // 状态筛选：success / error
}

@Injectable()
export class LogsService {
  private readonly logger = new Logger(LogsService.name);

  constructor(
    @InjectRepository(Log)
    private readonly logRepo: Repository<Log>,
  ) {}

  async create(dto: CreateLogDto): Promise<Log> {
    const log = this.logRepo.create({
      ...dto,
      totalTokens: dto.totalTokens ?? (dto.promptTokens ?? 0) + (dto.completionTokens ?? 0),
    });
    return this.logRepo.save(log);
  }

  async findAll(query: LogQuery): Promise<{ data: Log[]; total: number; page: number; pageSize: number }> {
    const page = query.page || 1;
    const pageSize = Math.min(query.pageSize || 20, 100);
    const qb = this.logRepo.createQueryBuilder('log');

    if (query.type) qb.andWhere('log.type = :type', { type: query.type });
    if (query.tokenId) qb.andWhere('log.tokenId = :tokenId', { tokenId: query.tokenId });
    if (query.model) qb.andWhere('log.model = :model', { model: query.model });
    if (query.status === 'success') qb.andWhere('log.success = true');
    else if (query.status === 'error') qb.andWhere('log.success = false');
    if (query.query) {
      qb.andWhere('(log.model LIKE :q OR log.tokenName LIKE :q OR log.errorMessage LIKE :q)', { q: `%${query.query}%` });
    }
    if (query.startDate && query.endDate) {
      qb.andWhere('log.createdAt BETWEEN :start AND :end', { start: new Date(query.startDate), end: new Date(query.endDate) });
    }

    qb.orderBy('log.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async getUsageLogs(query: LogQuery) {
    return this.findAll({ ...query, type: query.type || 'chat' });
  }

  async getUsageStats() {
    const totalRequests = await this.logRepo.count();
    const totalTokensResult = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.totalTokens)', 'total')
      .getRawOne();
    const totalCostResult = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.cost)', 'total')
      .getRawOne();
    const avgLatencyResult = await this.logRepo
      .createQueryBuilder('log')
      .select('AVG(log.latencyMs)', 'avg')
      .where('log.success = true')
      .getRawOne();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayResult = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(1)', 'count')
      .addSelect('SUM(log.totalTokens)', 'tokens')
      .addSelect('SUM(log.cost)', 'cost')
      .where('log.createdAt >= :today', { today })
      .getRawOne();
    const activeTokens = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(DISTINCT log.tokenId)', 'count')
      .getRawOne();
    const activeChannels = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(DISTINCT log.tokenId)', 'count')
      .getRawOne();
    return {
      totalRequests,
      totalTokens: parseInt(totalTokensResult?.total) || 0,
      totalCost: parseFloat(totalCostResult?.total) || 0,
      avgLatency: Math.round(parseFloat(avgLatencyResult?.avg) || 0),
      todayRequests: parseInt(todayResult?.count) || 0,
      todayTokens: parseInt(todayResult?.tokens) || 0,
      todayCost: parseFloat(todayResult?.cost) || 0,
      activeTokens: parseInt(activeTokens?.count) || 0,
      activeChannels: parseInt(activeChannels?.count) || 0,
    };
  }

  /** 按 tokenId 列表聚合用量统计 */
  async getUsageStatsByTokenIds(tokenIds: number[]) {
    if (!tokenIds.length) {
      return { totalTokens: 0, totalCost: 0, todayTokens: 0, monthTokens: 0 };
    }

    const totalResult = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.totalTokens)', 'totalTokens')
      .addSelect('SUM(log.cost)', 'totalCost')
      .where('log.tokenId IN (:...tokenIds)', { tokenIds })
      .getRawOne();

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayResult = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.totalTokens)', 'todayTokens')
      .where('log.tokenId IN (:...tokenIds)', { tokenIds })
      .andWhere('log.createdAt >= :today', { today })
      .getRawOne();

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const monthResult = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.totalTokens)', 'monthTokens')
      .where('log.tokenId IN (:...tokenIds)', { tokenIds })
      .andWhere('log.createdAt >= :monthStart', { monthStart })
      .getRawOne();

    return {
      totalTokens: parseInt(totalResult?.totalTokens) || 0,
      totalCost: parseFloat(totalResult?.totalCost) || 0,
      todayTokens: parseInt(todayResult?.todayTokens) || 0,
      monthTokens: parseInt(monthResult?.monthTokens) || 0,
    };
  }

  async getDrawLogs(query: LogQuery) {
    return this.findAll({ ...query, type: 'image' });
  }

  async getDrawStats() {
    const totalImages = await this.logRepo.count({ where: { type: 'image' } });
    const costResult = await this.logRepo
      .createQueryBuilder('log')
      .select('SUM(log.cost)', 'total')
      .where('log.type = :type', { type: 'image' })
      .getRawOne();
    const latencyResult = await this.logRepo
      .createQueryBuilder('log')
      .select('AVG(log.latencyMs)', 'avg')
      .where('log.type = :type', { type: 'image' })
      .andWhere('log.success = :success', { success: true })
      .getRawOne();
    const successResult = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(CASE WHEN log.success = true THEN 1 END)', 'success')
      .addSelect('COUNT(1)', 'total')
      .where('log.type = :type', { type: 'image' })
      .getRawOne();
    return {
      totalImages,
      totalCost: parseFloat(costResult?.total) || 0,
      avgTime: latencyResult?.avg ? (parseFloat(latencyResult.avg) / 1000).toFixed(1) : '0',
      successRate: successResult?.total > 0 ? Math.round((parseInt(successResult.success) / parseInt(successResult.total)) * 100) : 0,
    };
  }

  async getTaskLogs(query: LogQuery) {
    return this.findAll({ ...query, type: 'task' });
  }

  async getTaskStats() {
    const totalTasks = await this.logRepo.count({ where: { type: 'task' } });
    const pendingTasks = await this.logRepo.count({ where: { type: 'task', success: IsNull() } });
    const processingTasks = 0;
    const successResult = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(CASE WHEN log.success = true THEN 1 END)', 'success')
      .addSelect('COUNT(1)', 'total')
      .where('log.type = :type', { type: 'task' })
      .getRawOne();
    return {
      totalTasks,
      pendingTasks,
      processingTasks,
      successRate: successResult?.total > 0 ? Math.round((parseInt(successResult.success) / parseInt(successResult.total)) * 100) : 0,
    };
  }

  /** 获取按日期聚合的用量历史 */
  async getUsageHistory(range: string = '7d', tokenId?: number) {
    const days = range === '90d' ? 90 : range === '30d' ? 30 : 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    const qb = this.logRepo.createQueryBuilder('log')
      .select("TO_CHAR(log.createdAt, 'YYYY-MM-DD')", 'date')
      .addSelect('SUM(log.promptTokens)', 'inputTokens')
      .addSelect('SUM(log.completionTokens)', 'outputTokens')
      .addSelect('SUM(log.totalTokens)', 'totalTokens')
      .addSelect('SUM(log.cost)', 'cost')
      .addSelect('COUNT(1)', 'requests')
      .where('log.createdAt >= :startDate', { startDate })
      .andWhere('log.type = :type', { type: 'chat' })
      .groupBy("TO_CHAR(log.createdAt, 'YYYY-MM-DD')")
      .orderBy('date', 'ASC');

    if (tokenId) {
      qb.andWhere('log.tokenId = :tokenId', { tokenId });
    }

    const result = await qb.getRawMany();
    return result.map(row => ({
      date: row.date,
      inputTokens: parseInt(row.inputTokens) || 0,
      outputTokens: parseInt(row.outputTokens) || 0,
      totalTokens: parseInt(row.totalTokens) || 0,
      cost: parseFloat(row.cost) || 0,
      requests: parseInt(row.requests) || 0,
    }));
  }

  /**
   * 自动清理旧日志（保留天数可通过 LOG_RETENTION_DAYS 配置，默认 90 天）
   * 每天凌晨 3:00 执行
   */
  @Cron('0 3 * * *')
  async cleanupOldLogs() {
    const retentionDays = parseInt(process.env.LOG_RETENTION_DAYS || '90', 10);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    const result = await this.logRepo
      .createQueryBuilder()
      .delete()
      .where('createdAt < :cutoff', { cutoff: cutoffDate })
      .execute();

    if (result.affected && result.affected > 0) {
      this.logger.log(`日志清理完成: 删除 ${result.affected} 条 ${retentionDays} 天前的日志`);
    }
  }
}
