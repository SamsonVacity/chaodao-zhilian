import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from './channel.entity';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
  ) {}

  async findAll(): Promise<Channel[]> {
    return this.channelRepo.find({ order: { priority: 'ASC', id: 'DESC' } });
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
    return saved;
  }

  async update(id: number, dto: UpdateChannelDto): Promise<Channel> {
    const channel = await this.findOne(id);
    Object.assign(channel, dto);
    const saved = await this.channelRepo.save(channel);
    this.logger.log(`更新渠道: ${saved.name} (ID: ${saved.id})`);
    return saved;
  }

  async remove(id: number): Promise<void> {
    const channel = await this.findOne(id);
    await this.channelRepo.remove(channel);
    this.logger.log(`删除渠道: ${channel.name} (ID: ${id})`);
  }

  async testConnection(id: number): Promise<{ success: boolean; message: string; latency?: number }> {
    const channel = await this.findOne(id);
    const startTime = Date.now();

    try {
      // 实际调用 chat completion 验证 API Key
      const baseUrl = channel.baseUrl || this.getDefaultBaseUrl(channel.type);
      const testUrl = `${baseUrl}/v1/chat/completions`;

      // 用渠道配置的第一个模型测试，而非写死 gpt-4o-mini
      let models: string[] = [];
      try { models = JSON.parse(channel.models || '[]'); } catch { /* ignore */ }
      const testModel = models.length > 0 ? models[0] : 'gpt-4o-mini';

      const response = await fetch(testUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${channel.key}`,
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

  private getDefaultBaseUrl(type: string): string {
    const baseUrls: Record<string, string> = {
      openai: 'https://api.openai.com',
      anthropic: 'https://api.anthropic.com',
      google: 'https://generativelanguage.googleapis.com',
    };
    return baseUrls[type] || '';
  }
}
