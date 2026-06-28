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

/** Auto 策略所需的请求上下文 */
export interface RoutingContext {
  estimatedTokens: number;
  isStream: boolean;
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
   * - auto：动态场景判断 → 大请求走成本、流式走延迟、高峰期走最少并发、常规走加权随机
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

    // RPM/TPM 过滤
    const eligible = rows.filter((r) => {
      const id = r.channelId;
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

  /** 智能自动：分析请求特征 → 动态选择最合适的策略 */
  private pickAuto(
    candidates: CandidateRow[],
    ctx: RoutingContext,
  ): { channelId: number; score: number } | null {
    const { estimatedTokens, isStream } = ctx;

    // 获取当前候选渠道的并发情况
    const concurrencies = candidates.map((c) =>
      this.metricsService.getConcurrency(c.channelId),
    );
    const maxConcurrency = Math.max(...concurrencies, 1);
    const sumConcurrency = concurrencies.reduce((a, b) => a + b, 0);
    const loadRatio = sumConcurrency / (candidates.length * maxConcurrency + 1);

    // 场景判断 → 动态委托给对应策略
    if (estimatedTokens > 2000) {
      this.logger.debug(
        `Auto: 大请求 (${estimatedTokens} tokens) → cost-based`,
      );
      return this.pickCostBased(candidates);
    }

    if (isStream) {
      this.logger.debug('Auto: 流式请求 → latency-based');
      return this.pickLatencyBased(candidates);
    }

    if (loadRatio > 0.6) {
      this.logger.debug(
        `Auto: 高峰期 (负载 ${(loadRatio * 100).toFixed(0)}%) → least-busy`,
      );
      return this.pickLeastBusy(candidates);
    }

    this.logger.debug(
      `Auto: 常规请求 (负载 ${(loadRatio * 100).toFixed(0)}%) → weighted-random`,
    );
    return this.pickWeightedRandom(candidates);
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

    // channel.models 可能为 JSON 数组 (["a","b"]) 或逗号分隔字符串 (a,b)
    const models = this.parseModelList(channel.models || '');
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
