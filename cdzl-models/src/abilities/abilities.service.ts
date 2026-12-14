import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';
import { CustomModel, CustomModelStatus } from '../models/custom-model.entity';
import { RoutingStrategy } from '../tokens/token.entity';
import { CacheService } from '../cache/cache.service';
import { ChannelMetricsService } from '../common/channel-metrics.service';
import { MonitorService } from '../monitor/monitor.service';
import { RatesService } from '../rates/rates.service';

interface CandidateRow {
  channelId: number;
  channelWeight: number;
  responseTime: number;
  balance: number;
  rpmLimit: number;
  tpmLimit: number;
  // 滑动窗口注入字段（从 ChannelMetricsService 查询后填入）
  successRate?: number;
  avgLatency?: number;
  // 定价注入字段（从 RatesService 查询后填入）
  estimatedCostPerRequest?: number;
}

/** Auto 策略所需的请求上下文 */
export interface RoutingContext {
  estimatedTokens: number;
  isStream: boolean;
  largeRequestTokenThreshold?: number;  // 大请求阈值，默认 2000
  loadThreshold?: number;               // 负载阈值，默认 0.5
}

@Injectable()
export class AbilitiesService {
  private readonly logger = new Logger(AbilitiesService.name);

  constructor(
    @InjectRepository(Ability)
    private readonly abilityRepo: Repository<Ability>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(CustomModel)
    private readonly customModelRepo: Repository<CustomModel>,
    private readonly cacheService: CacheService,
    private readonly metricsService: ChannelMetricsService,
    @Inject(forwardRef(() => MonitorService))
    private readonly monitorService: MonitorService,
    private readonly ratesService: RatesService,
  ) {}

  /**
   * 获取一个满足条件的渠道
   *
   * 策略由调用方（Token）决定：
   * - weighted-random：按优先级分组 + 同优先级内加权随机（默认）
   * - least-busy：选当前并发请求最少的
   * - latency-based：选延迟最低的
   * - cost-based：选余额最高的（余额越高越便宜）
   * - auto：多维加权评分（并发+延迟+成功率+成本+权重，场景动态倍率）
   *
   * 所有策略都会先过滤掉 RPM/TPM 超限的渠道。
   */
  async getRandomSatisfiedChannel(
    group: string,
    model: string,
    routingStrategy: RoutingStrategy = RoutingStrategy.WEIGHTED_RANDOM,
    ignoreFirstPriority = false,
    context?: RoutingContext,
  ): Promise<Channel | null> {
    // 查询候选渠道，包含路由所需字段
    let qb = this.abilityRepo
      .createQueryBuilder('a')
      .innerJoin('channels', 'c', 'c.id = a.channelId AND c.status = 1')
      .addSelect('a.channelId', 'channelId')
      .addSelect('c.weight', 'channelWeight')
      .addSelect('c.responseTime', 'responseTime')
      .addSelect('c.balance', 'balance')
      .addSelect('c.rpmLimit', 'rpmLimit')
      .addSelect('c.tpmLimit', 'tpmLimit')
      .where('a.group = :group', { group })
      .andWhere('a.model = :model', { model })
      .andWhere('a.enabled = true');

    if (!ignoreFirstPriority) {
      const maxPq = this.abilityRepo
        .createQueryBuilder('a2')
        .select('MAX(a2.priority)', 'mp')
        .where('a2.group = :group', { group })
        .andWhere('a2.model = :model', { model })
        .andWhere('a2.enabled = true');

      qb = qb.andWhere(`a.priority = (${maxPq.getQuery()})`);
      qb.setParameters(maxPq.getParameters());
    }

    const rows: CandidateRow[] = await qb.getRawMany();
    if (!rows.length) return null;

    // 过滤 RPM/TPM 超限和熔断中的渠道
    const eligible = rows.filter((r) => {
      const id = r.channelId;
      if (this.monitorService.isCircuitOpen(id)) {
        this.logger.debug(`Channel #${id} circuit breaker OPEN, skipping`);
        return false;
      }
      if (this.metricsService.isRpmExceeded(id, Number(r.rpmLimit) || 0)) {
        this.logger.debug(`Channel #${id} RPM exceeded, skipping`);
        return false;
      }
      if (this.metricsService.isTpmExceeded(id, Number(r.tpmLimit) || 0)) {
        this.logger.debug(`Channel #${id} TPM exceeded, skipping`);
        return false;
      }
      return true;
    });

    if (!eligible.length) {
      this.logger.warn(`All channels RPM/TPM exceeded for ${group}/${model}`);
      return null;
    }

    // 注入滑动窗口指标 + 定价到候选行
    await this.enrichCandidateRows(eligible, model, group);

    // 统一按传入的 routingStrategy 在所有候选中选择
    const picked = this.pickByStrategy(routingStrategy, eligible, context);
    if (!picked) return null;

    return this.channelRepo.findOne({ where: { id: picked.channelId } });
  }

  /**
   * Auto 策略专用：跨模型收集所有候选渠道，合并池后统一执行 Auto 选择
   * 返回最终选中的渠道和对应的模型名
   */
  async pickAutoChannelAcrossModels(
    group: string,
    models: string[],
    context: RoutingContext,
    excludeChannelIds?: Set<number>,
  ): Promise<{ channel: Channel | null; model: string } | null> {
    if (!models.length) return null;

    // 一次查询所有模型的 abilities
    const rows: (CandidateRow & { model: string })[] = await this.abilityRepo
      .createQueryBuilder('a')
      .innerJoin('channels', 'c', 'c.id = a.channelId AND c.status = 1')
      .addSelect('a.channelId', 'channelId')
      .addSelect('a.model', 'model')
      .addSelect('c.weight', 'channelWeight')
      .addSelect('c.responseTime', 'responseTime')
      .addSelect('c.balance', 'balance')
      .addSelect('c.rpmLimit', 'rpmLimit')
      .addSelect('c.tpmLimit', 'tpmLimit')
      .where('a.group = :group', { group })
      .andWhere('a.model IN (:...models)', { models })
      .andWhere('a.enabled = true')
      .getRawMany();

    if (!rows.length) {
      this.logger.warn(`Auto: no candidates for models [${models.join(', ')}] in group ${group}`);
      return null;
    }

    this.logger.debug(
      `Auto: ${rows.length} candidates across ${models.length} models for group ${group}`,
    );

    // RPM/TPM/熔断 过滤
    const eligible = rows.filter((r) => {
      const id = r.channelId;
      if (this.monitorService.isCircuitOpen(id)) {
        this.logger.debug(`Auto: Channel #${id} (${r.model}) circuit breaker OPEN, skipping`);
        return false;
      }
      if (this.metricsService.isRpmExceeded(id, Number(r.rpmLimit) || 0)) {
        this.logger.debug(`Auto: Channel #${id} (${r.model}) RPM exceeded, skipping`);
        return false;
      }
      if (this.metricsService.isTpmExceeded(id, Number(r.tpmLimit) || 0)) {
        this.logger.debug(`Auto: Channel #${id} (${r.model}) TPM exceeded, skipping`);
        return false;
      }
      return true;
    });

    // 排除已失败的渠道（重试时避免反复选同一个）
    if (excludeChannelIds && excludeChannelIds.size > 0) {
      const before = eligible.length;
      const filtered = eligible.filter((r) => !excludeChannelIds.has(r.channelId));
      this.logger.debug(
        `Auto: excluded ${before - filtered.length} already-tried channels (${[...excludeChannelIds].join(',')}), ${filtered.length} remaining`,
      );
      if (!filtered.length) {
        this.logger.warn(`Auto: all candidates excluded (tried: [${[...excludeChannelIds].join(',')}])`);
        return null;
      }
      // 重新赋给 eligible
      eligible.length = 0;
      eligible.push(...filtered);
    }

    if (!eligible.length) {
      this.logger.warn(`Auto: all channels RPM/TPM exceeded for models [${models.join(', ')}]`);
      return null;
    }

    // 注入滑动窗口指标 + 定价到候选行
    // 注意：跨模型候选池的定价使用第一个模型（近似估计）
    await this.enrichCandidateRows(eligible, eligible[0]?.model || '', group);

    // 跨模型候选池统一执行 Auto 选择
    const picked = this.pickAuto(eligible, context);
    if (!picked) return null;

    const channel = await this.channelRepo.findOne({ where: { id: picked.channelId } });
    const model = eligible.find((r) => r.channelId === picked.channelId)?.model || '';

    this.logger.log(
      `Auto selected: model=${model} → channel #${picked.channelId} (score=${picked.score.toFixed(4)})`,
    );
    return { channel, model };
  }

  /**
   * 在一组候选渠道中，按指定策略选出一个
   * 返回 { channelId, score }，score 用于跨策略组的加权随机
   */
  private pickByStrategy(
    strategy: RoutingStrategy,
    candidates: CandidateRow[],
    context?: RoutingContext,
  ): { channelId: number; score: number } | null {
    if (!candidates.length) return null;

    switch (strategy) {
      case RoutingStrategy.LEAST_BUSY:
        return this.pickLeastBusy(candidates);
      case RoutingStrategy.LATENCY_BASED:
        return this.pickLatencyBased(candidates);
      case RoutingStrategy.COST_BASED:
        return this.pickCostBased(candidates);
      case RoutingStrategy.AUTO:
        return this.pickAuto(candidates, context || { estimatedTokens: 0, isStream: false });
      case RoutingStrategy.WEIGHTED_RANDOM:
      default:
        return this.pickWeightedRandom(candidates);
    }
  }

  /** 加权随机（现有逻辑） */
  private pickWeightedRandom(
    candidates: CandidateRow[],
  ): { channelId: number; score: number } {
    const weighted = candidates.map((c) => ({
      channelId: c.channelId,
      weight: Math.max(1, Number(c.channelWeight) || 0),
    }));

    const totalWeight = weighted.reduce((sum, w) => sum + w.weight, 0);
    let rand = Math.random() * totalWeight;
    for (const w of weighted) {
      rand -= w.weight;
      if (rand <= 0) return { channelId: w.channelId, score: w.weight };
    }
    return { channelId: weighted[0].channelId, score: weighted[0].weight };
  }

  /** 最少并发 */
  private pickLeastBusy(
    candidates: CandidateRow[],
  ): { channelId: number; score: number } {
    let best = candidates[0];
    let bestConcurrency = this.metricsService.getConcurrency(best.channelId);

    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i];
      const concurrency = this.metricsService.getConcurrency(c.channelId);
      if (concurrency < bestConcurrency) {
        best = c;
        bestConcurrency = concurrency;
      }
    }

    // score = 反并发（越少分越高），+1 防除零
    return { channelId: best.channelId, score: 1 / (bestConcurrency + 1) };
  }

  /** 最低延迟（使用滑动窗口均值替代 channel.responseTime 单值） */
  private pickLatencyBased(
    candidates: CandidateRow[],
  ): { channelId: number; score: number } {
    let best = candidates[0];
    // 优先使用滑动窗口均值，fallback 到 responseTime 单值（冷启动）
    let bestLatency = best.avgLatency || Number(best.responseTime) || 999999;

    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i];
      const latency = c.avgLatency || Number(c.responseTime) || 999999;
      if (latency < bestLatency) {
        best = c;
        bestLatency = latency;
      }
    }

    // score = 反延迟（越低分越高），+1 防除零
    return { channelId: best.channelId, score: 1 / (bestLatency + 1) };
  }

  /**
   * 最低成本（基于 rates 定价 + 余额计算"可服务次数"）
   *
   * 有定价数据时：可服务次数 = balance / 预估单次成本
   * 无定价数据时：fallback 到余额模式（余额越高 = 越便宜）
   */
  private pickCostBased(
    candidates: CandidateRow[],
  ): { channelId: number; score: number } {
    let best = candidates[0];
    let bestScore = this.computeCostScore(best);

    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i];
      const score = this.computeCostScore(c);
      if (score > bestScore) {
        best = c;
        bestScore = score;
      }
    }

    return { channelId: best.channelId, score: bestScore };
  }

  /**
   * 计算候选渠道的成本评分
   * - 有 estimatedCostPerRequest: 可服务次数 = balance / cost
   * - 无 estimatedCostPerRequest: 余额越大评分越高（fallback）
   */
  private computeCostScore(c: CandidateRow): number {
    const balance = Number(c.balance) || 0;
    const cost = c.estimatedCostPerRequest;

    if (cost && cost > 0) {
      // 可服务次数 = 余额 / 预估单次成本（越多越好）
      return balance / cost;
    }

    // fallback: 余额越大评分越高
    return balance + 1;
  }

  /**
   * 智能自动：多维加权评分（替代原有的互斥场景委托）
   *
   * 为每个候选渠道计算综合评分，不再单一委托给某个策略。
   * 评分维度：并发负载 / 延迟 / 成功率 / 成本 / 权重
   * 场景权重根据请求特征动态调整：
   *   - 大请求 → 成本维度 ×2
   *   - 流式请求 → 延迟维度 ×2
   *   - 高负载 → 并发维度 ×2
   *   - 默认 → 各维度均衡
   */
  private pickAuto(
    candidates: CandidateRow[],
    ctx: RoutingContext,
  ): { channelId: number; score: number } | null {
    if (!candidates.length) return null;
    if (candidates.length === 1) return { channelId: candidates[0].channelId, score: 1 };

    const threshold = ctx.largeRequestTokenThreshold ?? 2000;
    const loadThreshold = ctx.loadThreshold ?? 0.5;

    // 1. 收集每个候选的实时指标
    const scored = candidates.map((c) => ({
      channelId: c.channelId,
      concurrency: this.metricsService.getConcurrency(c.channelId),
      avgLatency: c.avgLatency || Number(c.responseTime) || 0,
      successRate: c.successRate ?? 1,  // 冷启动默认 100%
      balance: Number(c.balance) || 0,
      weight: Number(c.channelWeight) || 0,
    }));

    // 2. 跨候选池归一化（min-max → 0-1，越高越好）
    const maxConcurrency = Math.max(...scored.map((s) => s.concurrency), 1);
    const maxLatency = Math.max(...scored.map((s) => s.avgLatency), 1);
    const maxBalance = Math.max(...scored.map((s) => s.balance), 0) + 1;
    const maxWeight = Math.max(...scored.map((s) => s.weight), 1);

    const normalized = scored.map((s) => ({
      channelId: s.channelId,
      leastBusyScore: 1 - s.concurrency / (maxConcurrency + 1),  // 并发越低分越高
      latencyScore: 1 - s.avgLatency / (maxLatency + 1),          // 延迟越低分越高
      successScore: s.successRate,                                 // 成功率越高分越高
      costScore: s.balance / maxBalance,                           // 余额越高分越高
      weightScore: s.weight / (maxWeight + 1),                     // 权重越高分越高
    }));

    // 3. 判断场景特征
    const isLargeRequest = ctx.estimatedTokens > threshold;
    const isStream = ctx.isStream;
    const totalConcurrency = scored.reduce((a, s) => a + s.concurrency, 0);
    const avgConcurrency = totalConcurrency / scored.length;
    const loadRatio = avgConcurrency / (maxConcurrency + 1);
    const isHighLoad = loadRatio > loadThreshold;

    // 4. 基础权重 + 场景倍率
    // 基础: leastBusy=0.25, latency=0.25, success=0.25, cost=0.10, weight=0.15
    let wLeastBusy = 0.25;
    let wLatency = 0.25;
    let wSuccess = 0.25;
    let wCost = 0.10;
    let wWeight = 0.15;

    if (isLargeRequest) {
      wCost *= 2;
      wWeight *= 0.5; // 大请求时权重维度降低
    }
    if (isStream) {
      wLatency *= 2;
      wSuccess *= 0.5; // 流式请求成功率维度降低（流式更容易部分失败）
    }
    if (isHighLoad) {
      wLeastBusy *= 2;
      wLatency *= 0.5; // 高负载时优先分散压力
    }

    // 5. 计算综合评分
    const results = normalized.map((n) => ({
      channelId: n.channelId,
      composite:
        n.leastBusyScore * wLeastBusy +
        n.latencyScore * wLatency +
        n.successScore * wSuccess +
        n.costScore * wCost +
        n.weightScore * wWeight,
    }));

    // 6. 选最高评分
    results.sort((a, b) => b.composite - a.composite);
    const best = results[0];

    this.logger.debug(
      `Auto: picked #${best.channelId} (score=${best.composite.toFixed(4)}) ` +
        `ctx: large=${isLargeRequest} stream=${isStream} load=${(loadRatio * 100).toFixed(0)}%`,
    );

    return { channelId: best.channelId, score: best.composite };
  }

  /**
   * 注入滑动窗口指标 + 定价数据到候选行
   * - successRate / avgLatency: 从 ChannelMetricsService 查询
   * - estimatedCostPerRequest: 从 RatesService 查询
   */
  private async enrichCandidateRows(
    candidates: CandidateRow[],
    model: string,
    group: string,
  ): Promise<void> {
    // 批量注入滑动窗口指标
    for (const c of candidates) {
      const avgLatency = this.metricsService.getAvgLatency(c.channelId);
      const successRate = this.metricsService.getSuccessRate(c.channelId);
      if (avgLatency > 0) c.avgLatency = avgLatency;
      if (successRate < 1) c.successRate = successRate;
    }

    // 批量注入定价数据（并发查询避免阻塞）
    const costPromises = candidates.map((c) =>
      this.ratesService.estimateRequestCost(model, c.channelId, group, undefined),
    );
    const costs = await Promise.all(costPromises);

    for (let i = 0; i < candidates.length; i++) {
      const costVal = costs[i];
      if (costVal !== null && costVal > 0) {
        candidates[i].estimatedCostPerRequest = costVal;
      }
    }
  }

  async getGroupModels(group: string): Promise<string[]> {
    const cacheKey = `models:${group}`;
    const cached = await this.cacheService.get<string[]>(cacheKey);
    if (cached) return cached;

    const rows = await this.abilityRepo
      .createQueryBuilder('a')
      .select('DISTINCT a.model', 'model')
      .where('a.group = :group', { group })
      .andWhere('a.enabled = true')
      .orderBy('a.model', 'ASC')
      .getRawMany();
    const models = rows.map((r: any) => r.model);

    await this.cacheService.set(cacheKey, models, 60);
    return models;
  }

  /**
   * 模型白名单模式（环境变量 MODEL_WHITELIST_MODE）
   *
   * - off   ：不检查，任何写在渠道里的模型名都能路由（历史行为）
   * - warn  ：照常生成 ability，但把未登记的模型名返回给调用方，由前端提示（默认）
   * - strict：未登记或已禁用的模型直接从 ability 中剔除，等于路由白名单
   */
  getWhitelistMode(): 'off' | 'warn' | 'strict' {
    const raw = (process.env.MODEL_WHITELIST_MODE || 'warn').trim().toLowerCase();
    if (raw === 'off' || raw === 'strict') return raw;
    return 'warn';
  }

  /**
   * 已登记且启用的模型名集合（custom_models.status=1）
   * 缓存 60 秒；custom_models 有任何增删改时用 invalidateWhitelist() 主动失效。
   */
  async getWhitelist(force = false): Promise<Set<string>> {
    const cacheKey = 'models:whitelist';
    if (!force) {
      const cached = await this.cacheService.get<string[]>(cacheKey);
      if (Array.isArray(cached)) return new Set(cached);
    }

    const rows = await this.customModelRepo.find({
      where: { status: CustomModelStatus.ENABLED },
      select: ['name'],
    });
    const names = rows.map((r) => r.name).filter(Boolean);

    await this.cacheService.set(cacheKey, names, 60);
    return new Set(names);
  }

  /** 模型列表变更后主动失效白名单缓存 */
  async invalidateWhitelist(): Promise<void> {
    await this.cacheService.del('models:whitelist');
  }

  /**
   * 按白名单切分模型名
   * @returns allowed 可用模型；blocked 未登记/已禁用的模型
   */
  async splitByWhitelist(models: string[]): Promise<{ allowed: string[]; blocked: string[] }> {
    const mode = this.getWhitelistMode();
    if (mode === 'off') return { allowed: models, blocked: [] };

    const whitelist = await this.getWhitelist();
    const allowed: string[] = [];
    const blocked: string[] = [];
    for (const m of models) {
      if (whitelist.has(m)) allowed.push(m);
      else blocked.push(m);
    }
    return { allowed, blocked };
  }

  /**
   * 重建某渠道的 ability
   * @returns 被白名单拦下的模型名（未登记/已禁用）；mode=off 时恒为空数组
   */
  async rebuildAbilities(channel: Channel): Promise<string[]> {
    await this.abilityRepo.delete({ channelId: channel.id });
    if (channel.status !== 1) return [];

    // channel.models 可能为 JSON 数组 (["a","b"]) 或逗号分隔字符串 (a,b)
    let models = this.parseModelList(channel.models || '');
    const groups = (channel.group || 'default')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
    if (models.length === 0) return [];

    // 白名单：只有 custom_models 里登记且启用的模型才允许参与路由
    const mode = this.getWhitelistMode();
    const { allowed, blocked } = await this.splitByWhitelist(models);
    if (blocked.length > 0) {
      this.logger.warn(
        `[白名单/${mode}] channel #${channel.id} (${channel.name}) 有 ${blocked.length} 个模型未登记或已禁用: ${blocked.join(', ')}`,
      );
    }
    if (mode === 'strict') {
      models = allowed;
      if (models.length === 0) {
        this.logger.warn(`[白名单/strict] channel #${channel.id} 全部模型被拦截，未生成 ability`);
        for (const group of groups) {
          await this.cacheService.del(`models:${group}`);
        }
        return blocked;
      }
    }

    const abilities = models.flatMap((model) =>
      groups.map((group) => ({
        group,
        model,
        channelId: channel.id,
        enabled: true,
        priority: channel.priority || 0,
      })),
    );

    await this.abilityRepo.save(abilities);
    this.logger.log(
      `重建 Ability: channel #${channel.id} → ${abilities.length} 条 (${models.length} 模型 × ${groups.length} 分组)`,
    );

    // 清除相关缓存
    for (const group of groups) {
      await this.cacheService.del(`models:${group}`);
    }

    return blocked;
  }

  async removeAbilities(channelId: number): Promise<void> {
    await this.abilityRepo.delete({ channelId });
  }

  async updateAbilityStatus(channelId: number, enabled: boolean): Promise<void> {
    await this.abilityRepo.update({ channelId }, { enabled });
  }

  /**
   * 解析模型列表：支持 JSON 数组字符串 和 逗号分隔字符串
   * 例如: '["a","b"]' → ["a","b"]  或  "a,b" → ["a","b"]
   */
  private parseModelList(raw: string): string[] {
    const trimmed = raw.trim();
    if (!trimmed) return [];

    // 尝试 JSON 解析（处理 JSON 数组、单引号数组等格式）
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((m: any) => String(m).trim()).filter(Boolean);
        }
      } catch {
        // JSON 解析失败，尝试处理单引号变体 ['a','b']
        try {
          const fixed = trimmed.replace(/'/g, '"');
          const parsed = JSON.parse(fixed);
          if (Array.isArray(parsed)) {
            return parsed.map((m: any) => String(m).trim()).filter(Boolean);
          }
        } catch {
          // 两边都失败，fallback 到逗号分隔
        }
      }
    }

    // fallback: 逗号分隔
    return trimmed.split(',').map((m) => m.trim()).filter(Boolean);
  }
}
