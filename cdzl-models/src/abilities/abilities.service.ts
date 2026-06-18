import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';
import { RoutingStrategy } from '../tokens/token.entity';
import { CacheService } from '../cache/cache.service';
import { ChannelMetricsService } from '../common/channel-metrics.service';

interface CandidateRow {
  channelId: number;
  channelWeight: number;
  responseTime: number;
  balance: number;
  rpmLimit: number;
  tpmLimit: number;
}

@Injectable()
export class AbilitiesService {
  private readonly logger = new Logger(AbilitiesService.name);

  constructor(
    @InjectRepository(Ability)
    private readonly abilityRepo: Repository<Ability>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly cacheService: CacheService,
    private readonly metricsService: ChannelMetricsService,
  ) {}

  /**
   * 获取一个满足条件的渠道
   *
   * 策略由调用方（Token）决定：
   * - weighted-random：按优先级分组 + 同优先级内加权随机（默认）
   * - least-busy：选当前并发请求最少的
   * - latency-based：选延迟最低的
   * - cost-based：选余额最高的（余额越高越便宜）
   * - auto：多维综合评分（延迟 35% + 成本 25% + 并发 25% + 权重 15%）
   *
   * 所有策略都会先过滤掉 RPM/TPM 超限的渠道。
   */
  async getRandomSatisfiedChannel(
    group: string,
    model: string,
    routingStrategy: RoutingStrategy = RoutingStrategy.WEIGHTED_RANDOM,
    ignoreFirstPriority = false,
  ): Promise<Channel | null> {
    // 查询候选渠道，包含路由所需字段
    let qb = this.abilityRepo
      .createQueryBuilder('a')
      .innerJoin('channels', 'c', 'c.id = a.channelId AND c.status = 1')
      .addSelect('a.channelId', 'a_channelId')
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

    // 过滤 RPM/TPM 超限的渠道
    const eligible = rows.filter((r) => {
      const id = r.channelId;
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

    // 统一按传入的 routingStrategy 在所有候选中选择
    const picked = this.pickByStrategy(routingStrategy, eligible);
    if (!picked) return null;

    return this.channelRepo.findOne({ where: { id: picked.channelId } });
  }

  /**
   * 在一组候选渠道中，按指定策略选出一个
   * 返回 { channelId, score }，score 用于跨策略组的加权随机
   */
  private pickByStrategy(
    strategy: RoutingStrategy,
    candidates: CandidateRow[],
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
        return this.pickAuto(candidates);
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

  /** 最低延迟 */
  private pickLatencyBased(
    candidates: CandidateRow[],
  ): { channelId: number; score: number } {
    let best = candidates[0];
    let bestLatency = Number(best.responseTime) || 999999;

    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i];
      const latency = Number(c.responseTime) || 999999;
      if (latency < bestLatency) {
        best = c;
        bestLatency = latency;
      }
    }

    // score = 反延迟（越低分越高），+1 防除零
    return { channelId: best.channelId, score: 1 / (bestLatency + 1) };
  }

  /** 最低成本（余额越高 = 越便宜） */
  private pickCostBased(
    candidates: CandidateRow[],
  ): { channelId: number; score: number } {
    let best = candidates[0];
    let bestBalance = Number(best.balance) || 0;

    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i];
      const balance = Number(c.balance) || 0;
      if (balance > bestBalance) {
        best = c;
        bestBalance = balance;
      }
    }

    return { channelId: best.channelId, score: bestBalance + 1 };
  }

  /** 智能自动：多维综合评分 */
  private pickAuto(
    candidates: CandidateRow[],
  ): { channelId: number; score: number } {
    // 收集各维度原始值
    const latencies = candidates.map((c) => Number(c.responseTime) || 999999);
    const balances = candidates.map((c) => Number(c.balance) || 0);
    const concurrencies = candidates.map((c) =>
      this.metricsService.getConcurrency(c.channelId),
    );
    const weights = candidates.map((c) => Math.max(1, Number(c.channelWeight) || 1));

    const maxBalance = Math.max(...balances, 1);
    const maxConcurrency = Math.max(...concurrencies, 1);
    const maxWeight = Math.max(...weights, 1);

    let best = candidates[0];
    let bestScore = -Infinity;

    for (let i = 0; i < candidates.length; i++) {
      // 各维度归一化到 [0, 1]（越高越好）
      const latencyScore = 1 / (latencies[i] + 1);     // 延迟越低分越高
      const costScore = balances[i] / maxBalance;       // 余额越高分越高
      const busyScore = 1 - concurrencies[i] / (maxConcurrency + 1); // 并发越少分越高
      const weightScore = weights[i] / maxWeight;       // 权重越高分越高

      // 加权综合分
      const composite =
        latencyScore * 0.35 +
        costScore * 0.25 +
        busyScore * 0.25 +
        weightScore * 0.15;

      if (composite > bestScore) {
        bestScore = composite;
        best = candidates[i];
      }
    }

    // score 取加权权重（用于跨策略组，虽然目前 Auto 独占一轮）
    const bestWeight =
      weights[candidates.indexOf(best)] || Number(best.channelWeight) || 1;
    return { channelId: best.channelId, score: bestWeight };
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

  async rebuildAbilities(channel: Channel): Promise<void> {
    await this.abilityRepo.delete({ channelId: channel.id });
    if (channel.status !== 1) return;

    const models = (channel.models || '')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    const groups = (channel.group || 'default')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
    if (models.length === 0) return;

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
  }

  async removeAbilities(channelId: number): Promise<void> {
    await this.abilityRepo.delete({ channelId });
  }

  async updateAbilityStatus(channelId: number, enabled: boolean): Promise<void> {
    await this.abilityRepo.update({ channelId }, { enabled });
  }
}
