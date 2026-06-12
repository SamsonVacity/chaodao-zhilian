import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';
import { CacheService } from '../cache/cache.service';

@Injectable()
export class AbilitiesService {
  private readonly logger = new Logger(AbilitiesService.name);

  constructor(
    @InjectRepository(Ability)
    private readonly abilityRepo: Repository<Ability>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * 获取一个满足条件的渠道
   * 策略：
   * 1. 按优先级分组（最高优先级组优先）
   * 2. 同优先级内按渠道权重加权随机
   */
  async getRandomSatisfiedChannel(
    group: string,
    model: string,
    ignoreFirstPriority = false,
  ): Promise<Channel | null> {
    // 查询可用的 ability 记录，join channel 获取权重
    let qb = this.abilityRepo
      .createQueryBuilder('a')
      .innerJoin('channels', 'c', 'c.id = a.channelId AND c.status = 1')
      .addSelect('a.channelId', 'a_channelId')
      .addSelect('c.weight', 'channelWeight')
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

    const rows = await qb.getRawMany();
    if (!rows.length) return null;

    // 加权随机选择（权重 +1 防止全零）
    const weighted = rows.map((r: any) => ({
      channelId: r.a_channelId || r.channelId,
      weight: Math.max(1, Number(r.channelWeight) || 0),
    }));

    const totalWeight = weighted.reduce((sum, w) => sum + w.weight, 0);
    let rand = Math.random() * totalWeight;
    for (const w of weighted) {
      rand -= w.weight;
      if (rand <= 0) {
        return this.channelRepo.findOne({ where: { id: w.channelId } });
      }
    }

    // 兜底：返回第一个
    return this.channelRepo.findOne({ where: { id: weighted[0].channelId } });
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
