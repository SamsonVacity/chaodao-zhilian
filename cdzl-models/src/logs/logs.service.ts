import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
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
  tag?: string;
}

export interface LogQuery {
  type?: string;
  tokenId?: number;
  model?: string;
  tag?: string;   // 来源标签：精确匹配
  tagPrefix?: string;   // 来源标签：前缀匹配（如 drama:）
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
    // 列表分页默认 20，上限放宽到 10000 以支持使用日志导出全量（原上限 100 会静默截断导出）
    const pageSize = Math.min(Math.max(query.pageSize || 20, 1), 10000);
    const qb = this.logRepo.createQueryBuilder('log');

    if (query.type) qb.andWhere('log.type = :type', { type: query.type });
    if (query.tokenId) qb.andWhere('log.tokenId = :tokenId', { tokenId: query.tokenId });
    if (query.model) qb.andWhere('log.model = :model', { model: query.model });
    if (query.tag) qb.andWhere('log.tag = :tag', { tag: query.tag });
    if (query.tagPrefix) qb.andWhere('log.tag LIKE :tagPrefix', { tagPrefix: `${query.tagPrefix}%` });
    if (query.status === 'success') qb.andWhere('log.success = true');
    else if (query.status === 'error') qb.andWhere('log.success = false');
    if (query.query) {
      qb.andWhere('(log.model LIKE :q OR log.tokenName LIKE :q OR log.tag LIKE :q OR log.errorMessage LIKE :q)', { q: `%${query.query}%` });
    }
    // endDate 为 YYYY-MM-DD 纯日期时补到当天 23:59:59.999，避免只查到当天 00:00:00 整而漏掉全天日志
    const endBoundary = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T23:59:59.999`) : new Date(s);
    if (query.startDate && query.endDate) {
      qb.andWhere('log.createdAt BETWEEN :start AND :end', { start: new Date(query.startDate), end: endBoundary(query.endDate) });
    } else if (query.startDate) {
      qb.andWhere('log.createdAt >= :start', { start: new Date(query.startDate) });
    } else if (query.endDate) {
      qb.andWhere('log.createdAt <= :end', { end: endBoundary(query.endDate) });
    }

    qb.orderBy('log.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async getUsageLogs(query: LogQuery) {
    // type 不传 = 全部类型（chat/image/embedding/audio…），图片调用也能在用量日志里看到
    return this.findAll({ ...query });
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

  /**
   * 按来源标签归账：某个应用（如短剧工坊 drama）的用量，按项目或按阶段汇总。
   *
   * 标签形如 <应用>:<项目>:<阶段>[:<分集>]。先在库里按标签聚合（标签基数有限，
   * 不会把明细日志拉到内存里），再按调用方要的维度合并：
   *   group=project → 每个项目一行（阶段、分集合并）
   *   group=stage   → 每个阶段一行（项目、分集合并）
   *   group=tag     → 每个标签一行（最细）
   * 没带标签的日志（调用方没给 X-CDZL-Tag）不在这里出现，它们仍留在明细里。
   */
  async getUsageByTag(query: { app?: string; project?: string; group?: string; startDate?: string; endDate?: string }) {
    const app = (query.app || '').trim();
    if (!app) return { group: query.group || 'project', total: 0, items: [] };
    const group = ['project', 'stage', 'tag'].includes(query.group || '') ? query.group : 'project';

    const qb = this.logRepo.createQueryBuilder('log')
      .select('log.tag', 'tag')
      .addSelect('COUNT(1)', 'requests')
      .addSelect('SUM(CASE WHEN log.success = true THEN 1 ELSE 0 END)', 'okRequests')
      .addSelect('SUM(log.promptTokens)', 'promptTokens')
      .addSelect('SUM(log.completionTokens)', 'completionTokens')
      .addSelect('SUM(log.totalTokens)', 'totalTokens')
      .addSelect('SUM(log.cost)', 'cost')
      .addSelect('MAX(log.createdAt)', 'lastUsed')
      .where('log.tag LIKE :prefix', { prefix: `${app}:%` })
      .groupBy('log.tag');
    if (query.project) {
      qb.andWhere('log.tag LIKE :project', { project: `${app}:${query.project}:%` });
    }
    if (query.startDate) qb.andWhere('log.createdAt >= :startDate', { startDate: new Date(query.startDate) });
    if (query.endDate) qb.andWhere('log.createdAt <= :endDate', { endDate: new Date(query.endDate) });
    const rows = await qb.getRawMany();

    const merged = new Map<string, {
      key: string; project: string; stage: string; episode: string;
      requests: number; okRequests: number; promptTokens: number; completionTokens: number;
      totalTokens: number; cost: number; lastUsed: Date | null;
    }>();
    for (const row of rows) {
      const parts = String(row.tag || '').split(':');
      const project = parts[1] || '';
      const stage = parts[2] || '';
      const episode = parts.slice(3).join(':');
      const key = group === 'project' ? project : group === 'stage' ? stage : String(row.tag || '');
      const item = merged.get(key) || {
        key, project: group === 'stage' ? '' : project,
        stage: group === 'project' ? '' : stage, episode: '',
        requests: 0, okRequests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, cost: 0, lastUsed: null,
      };
      if (group !== 'stage') item.project = project;
      if (group !== 'project') item.stage = stage;
      item.requests += parseInt(row.requests, 10) || 0;
      item.okRequests += parseInt(row.okRequests, 10) || 0;
      item.promptTokens += parseInt(row.promptTokens, 10) || 0;
      item.completionTokens += parseInt(row.completionTokens, 10) || 0;
      item.totalTokens += parseInt(row.totalTokens, 10) || 0;
      item.cost += parseFloat(row.cost) || 0;
      const used = row.lastUsed ? new Date(row.lastUsed) : null;
      if (used && (!item.lastUsed || used > item.lastUsed)) item.lastUsed = used;
      merged.set(key, item);
    }

    const items = [...merged.values()]
      .map((item) => ({
        project: item.project,
        stage: item.stage,
        requests: item.requests,
        okRequests: item.okRequests,
        errorRequests: item.requests - item.okRequests,
        promptTokens: item.promptTokens,
        completionTokens: item.completionTokens,
        totalTokens: item.totalTokens,
        cost: Math.round(item.cost * 10000) / 10000,
        lastUsed: item.lastUsed ? item.lastUsed.toISOString() : null,
      }))
      .sort((a, b) => b.totalTokens - a.totalTokens || b.requests - a.requests);
    return {
      group,
      total: items.length,
      requests: items.reduce((n, x) => n + x.requests, 0),
      totalTokens: items.reduce((n, x) => n + x.totalTokens, 0),
      cost: Math.round(items.reduce((n, x) => n + x.cost, 0) * 10000) / 10000,
      items,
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
   * 按账号归集模型用量（P4 统一资源中心）。
   *
   * 数据来自 resource_model_usage：上游报告值、本地估算值与未知值分开统计，
   * 参考成本只累计有费率的记录，未知成本单独计数，避免把"查不到"当成 0。
   * 用量表由网关自己的 model-usage.sql 建立；未建表时返回 available:false，
   * 让调用方明确区分"没有用量"和"账本尚未启用"。
   */
  async getResourceUsageByOwner(query: { owner?: string; startDate?: string; endDate?: string }) {
    const owner = (query.owner || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(owner)) {
      throw new BadRequestException('无效的账号编号');
    }
    const params: unknown[] = [owner];
    let where = 'owner_id = $1';
    const appendDate = (field: '>=' | '<=', value: string | undefined, label: string) => {
      if (!value) return;
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) throw new BadRequestException(`无效的${label}`);
      params.push(date);
      where += ` AND created_at ${field} $${params.length}`;
    };
    appendDate('>=', query.startDate, '开始时间');
    appendDate('<=', query.endDate, '结束时间');
    const empty = {
      available: false,
      totals: { requests:'0', succeeded:'0', tokenQuantity:'0', imageQuantity:'0',
        estimatedTokenQuantity:'0', unknownQuantityRequests:'0', ratedCost:'0',
        unknownCostRequests:'0', lastUsed:null as string | null },
      byModel: [], byApp: [], recent: [],
    };
    try {
      const [totals] = await this.logRepo.manager.query(`SELECT count(*)::text AS requests,
          count(*) FILTER (WHERE success)::text AS succeeded,
          COALESCE(sum(quantity) FILTER (WHERE unit='tokens'),0)::text AS "tokenQuantity",
          COALESCE(sum(quantity) FILTER (WHERE unit='images'),0)::text AS "imageQuantity",
          COALESCE(sum(quantity) FILTER (WHERE unit='tokens' AND source='estimated'),0)::text AS "estimatedTokenQuantity",
          count(*) FILTER (WHERE quantity IS NULL)::text AS "unknownQuantityRequests",
          COALESCE(sum(rated_cost),0)::text AS "ratedCost",
          count(*) FILTER (WHERE rated_cost IS NULL)::text AS "unknownCostRequests",
          max(created_at) AS "lastUsed"
        FROM resource_model_usage WHERE ${where}`, params);
      const groupBy = (dimensions: string) => `SELECT ${dimensions},
          count(*)::text AS requests,
          count(*) FILTER (WHERE success)::text AS succeeded,
          COALESCE(sum(quantity),0)::text AS quantity,
          COALESCE(sum(quantity) FILTER (WHERE source='estimated'),0)::text AS "estimatedQuantity",
          count(*) FILTER (WHERE quantity IS NULL)::text AS "unknownQuantityRequests",
          COALESCE(sum(rated_cost),0)::text AS "ratedCost",
          count(*) FILTER (WHERE rated_cost IS NULL)::text AS "unknownCostRequests",
          max(created_at) AS "lastUsed"
        FROM resource_model_usage WHERE ${where} GROUP BY ${dimensions}
        ORDER BY "lastUsed" DESC LIMIT 50`;
      const byModel = await this.logRepo.manager.query(groupBy('model, kind, unit'), params);
      const byApp = await this.logRepo.manager.query(groupBy('app'), params);
      const recent = await this.logRepo.manager.query(`SELECT event_id::text AS id, app, model, kind,
          success, unit, quantity::text AS quantity, source, rated_cost::text AS "ratedCost",
          task_ref AS "taskRef", context_tag AS "contextTag", created_at AS "createdAt"
        FROM resource_model_usage WHERE ${where}
        ORDER BY created_at DESC, event_id DESC LIMIT 50`, params);
      return { available: true, totals, byModel, byApp, recent };
    } catch (error: any) {
      if (error?.code === '42P01') return empty;
      if (error instanceof BadRequestException) throw error;
      this.logger.warn(`模型用量账本查询失败: ${error?.message || error}`);
      throw new ServiceUnavailableException('模型用量账本暂不可用');
    }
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
