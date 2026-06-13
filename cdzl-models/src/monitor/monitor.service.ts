import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { AbilitiesService } from '../abilities/abilities.service';
import { WebhooksService, WebhookEvent } from '../webhooks/webhooks.service';
import { getDefaultBaseUrl } from '../common/providers';

@Injectable()
export class MonitorService {
  private readonly logger = new Logger(MonitorService.name);
  private failCounters = new Map<number, number>();
  private readonly FAILURE_THRESHOLD = 5;

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly abilitiesService: AbilitiesService,
    private readonly webhooksService: WebhooksService,
  ) {}

  async recordFailure(channelId: number): Promise<void> {
    const count = (this.failCounters.get(channelId) || 0) + 1;
    this.failCounters.set(channelId, count);

    if (count >= this.FAILURE_THRESHOLD) {
      this.logger.warn(`渠道 #${channelId} 连续失败 ${count} 次，自动禁用`);
      await this.channelRepo.update(channelId, {
        status: ChannelStatus.AUTO_DISABLED,
      });
      await this.abilitiesService.updateAbilityStatus(channelId, false);

      const channel = await this.channelRepo.findOne({ where: { id: channelId } });
      this.webhooksService.trigger(WebhookEvent.CHANNEL_DISABLED, {
        channelId, channelName: channel?.name, failCount: count,
      });

      this.failCounters.delete(channelId);
    }
  }

  recordSuccess(channelId: number): void {
    if (this.failCounters.has(channelId)) {
      this.failCounters.delete(channelId);
    }
  }

  shouldDisableChannel(statusCode: number, errorMessage?: string): boolean {
    if (statusCode === 401 || statusCode === 403) return true;
    if (statusCode === 429) return false;
    if (statusCode >= 500) return true;
    if (errorMessage?.includes('insufficient_quota')) return true;
    if (errorMessage?.includes('account_deactivated')) return true;
    return false;
  }

  @Cron('*/10 * * * *')
  async tryRecoverChannels(): Promise<void> {
    const disabled = await this.channelRepo.find({
      where: { status: ChannelStatus.AUTO_DISABLED },
    });

    if (disabled.length === 0) return;

    for (const channel of disabled) {
      try {
        const baseUrl = channel.baseUrl || getDefaultBaseUrl(channel.type);
        const models = (channel.models || '')
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean);
        const testModel = models[0] || 'gpt-4o-mini';

        const startTime = Date.now();
        const resp = await fetch(`${baseUrl}/v1/chat/completions`, {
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

        if (resp.ok) {
          this.logger.log(`渠道 #${channel.id} 已恢复，延迟 ${latency}ms`);
          await this.channelRepo.update(channel.id, {
            status: ChannelStatus.ENABLED,
            responseTime: latency,
            testTime: Math.floor(Date.now() / 1000),
          });
          await this.abilitiesService.updateAbilityStatus(channel.id, true);

          this.webhooksService.trigger(WebhookEvent.CHANNEL_RECOVERED, {
            channelId: channel.id, channelName: channel.name, latency,
          });
        }
      } catch {
        // ignore
      }
    }
  }

  @Cron('*/5 * * * *')
  async checkChannelLatency(): Promise<void> {
    const channels = await this.channelRepo.find({
      where: { status: ChannelStatus.ENABLED },
    });

    const HIGH_LATENCY_THRESHOLD = 10000;
    const LATENCY_PENALTY_WEIGHT = 1;

    for (const channel of channels) {
      if (channel.responseTime > HIGH_LATENCY_THRESHOLD && channel.testTime) {
        const newWeight = Math.max(0, (channel.weight || 0) - LATENCY_PENALTY_WEIGHT);
        if (newWeight !== channel.weight) {
          this.logger.warn(
            `渠道 #${channel.id} 延迟 ${channel.responseTime}ms，降权 ${channel.weight} → ${newWeight}`,
          );
          await this.channelRepo.update(channel.id, { weight: newWeight });
        }
      }
    }
  }
}
