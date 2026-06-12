import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from './channel.entity';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';
import { AbilitiesService } from '../abilities/abilities.service';
import { getDefaultBaseUrl } from '../common/providers';

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly abilitiesService: AbilitiesService,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number; query?: string }): Promise<{ data: Channel[]; total: number }> {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 100);
    const qb = this.channelRepo.createQueryBuilder('ch');
    if (params?.query) {
      qb.andWhere('ch.name LIKE :q', { q: `%${params.query}%` });
    }
    qb.orderBy('ch.priority', 'DESC').addOrderBy('ch.id', 'DESC');
    qb.skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total };
  }

  async findOne(id: number): Promise<Channel> {
    const channel = await this.channelRepo.findOne({ where: { id } });
    if (!channel) throw new NotFoundException(`渠道 #${id} 不存在`);
    return channel;
  }

  async create(dto: CreateChannelDto): Promise<Channel> {
    const channel = this.channelRepo.create(dto);
    const saved = await this.channelRepo.save(channel);
    this.logger.log(`创建渠道: ${saved.name} (ID: ${saved.id})`);

    // 自动重建 Ability
    await this.abilitiesService.rebuildAbilities(saved);

    return saved;
  }

  async update(id: number, dto: UpdateChannelDto): Promise<Channel> {
    const channel = await this.findOne(id);
    Object.assign(channel, dto);
    const saved = await this.channelRepo.save(channel);
    this.logger.log(`更新渠道: ${saved.name} (ID: ${saved.id})`);

    // 自动重建 Ability
    await this.abilitiesService.rebuildAbilities(saved);

    return saved;
  }

  async remove(id: number): Promise<void> {
    const channel = await this.findOne(id);
    await this.channelRepo.remove(channel);
    this.logger.log(`删除渠道: ${channel.name} (ID: ${id})`);

    // 清理 Ability
    await this.abilitiesService.removeAbilities(id);
  }

  async testConnection(id: number): Promise<{ success: boolean; message: string; latency?: number }> {
    const channel = await this.findOne(id);
    const startTime = Date.now();

    try {
      const baseUrl = channel.baseUrl || getDefaultBaseUrl(channel.type);
      const testUrl = `${baseUrl}/v1/chat/completions`;

      let models: string[] = [];
      try { models = JSON.parse(channel.models || '[]'); } catch { /* ignore */ }
      const testModel = models.length > 0 ? models[0] : 'gpt-4o-mini';

      const response = await fetch(testUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${channel.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: testModel,
          messages: [{ role: 'user', content: 'hi' }],
          max_tokens: 1,
        }),
        signal: AbortSignal.timeout(15000),
      });

      const latency = Date.now() - startTime;

      if (response.ok) {
        channel.testResult = JSON.stringify({ success: true, latency, testedAt: new Date().toISOString() });
        channel.testTime = Math.floor(Date.now() / 1000);
        channel.responseTime = latency;
        await this.channelRepo.save(channel);
        return { success: true, message: `连接成功 (${latency}ms)`, latency };
      } else {
        const errorText = await response.text();
        channel.testResult = JSON.stringify({ success: false, error: errorText, testedAt: new Date().toISOString() });
        await this.channelRepo.save(channel);
        return { success: false, message: `HTTP ${response.status}: ${errorText}` };
      }
    } catch (error) {
      const latency = Date.now() - startTime;
      const errMsg = error instanceof Error ? error.message : '未知错误';
      channel.testResult = JSON.stringify({ success: false, error: errMsg, testedAt: new Date().toISOString() });
      await this.channelRepo.save(channel);
      return { success: false, message: `连接失败: ${errMsg} (${latency}ms)` };
    }
  }

  async testAll(): Promise<any> {
    const { data: channels } = await this.findAll();
    const results: any[] = [];
    for (const ch of channels) {
      try {
        const result = await this.testConnection(ch.id);
        results.push({ id: ch.id, name: ch.name, ...result });
      } catch (e: any) {
        results.push({ id: ch.id, name: ch.name, success: false, message: e.message });
      }
    }
    return results;
  }
}
