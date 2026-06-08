import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual, IsNull } from 'typeorm';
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
    const where: any = {};

    if (query.type) where.type = query.type;
    if (query.tokenId) where.tokenId = query.tokenId;
    if (query.model) where.model = query.model;
    if (query.startDate && query.endDate) {
      where.createdAt = Between(new Date(query.startDate), new Date(query.endDate));
    }

    const [data, total] = await this.logRepo.findAndCount({
      where,
      order: { id: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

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
      todayRequests: parseInt(todayResult?.count) || 0,
      todayTokens: parseInt(todayResult?.tokens) || 0,
      todayCost: parseFloat(todayResult?.cost) || 0,
      activeTokens: parseInt(activeTokens?.count) || 0,
      activeChannels: parseInt(activeChannels?.count) || 0,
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
}
