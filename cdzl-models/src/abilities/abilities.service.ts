import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';

@Injectable()
export class AbilitiesService {
  private readonly logger = new Logger(AbilitiesService.name);

  constructor(
    @InjectRepository(Ability)
    private readonly abilityRepo: Repository<Ability>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
  ) {}

  /**
   * 获取一个随机满足条件的渠道
   * 优先级策略：取最高优先级组内的随机一条
   */
  async getRandomSatisfiedChannel(
    group: string,
    model: string,
    ignoreFirstPriority = false,
  ): Promise<Channel | null> {
    let qb = this.abilityRepo
      .createQueryBuilder('a')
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

    const row = await qb.orderBy('RANDOM()').limit(1).getOne();
    if (!row) return null;

    return this.channelRepo.findOne({ where: { id: row.channelId } });
  }

  async getGroupModels(group: string): Promise<string[]> {
    const rows = await this.abilityRepo
      .createQueryBuilder('a')
      .select('DISTINCT a.model', 'model')
      .where('a.group = :group', { group })
      .andWhere('a.enabled = true')
      .orderBy('a.model', 'ASC')
      .getRawMany();
    return rows.map((r: any) => r.model);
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
  }

  async removeAbilities(channelId: number): Promise<void> {
    await this.abilityRepo.delete({ channelId });
  }

  async updateAbilityStatus(channelId: number, enabled: boolean): Promise<void> {
    await this.abilityRepo.update({ channelId }, { enabled });
  }
}
