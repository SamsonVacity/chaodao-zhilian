import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { AbilitiesService } from '../abilities/abilities.service';

/**
 * 渠道自动监控服务
 *
 * - 失败计数：每次代理失败 → failCount++
 * - 自动禁用：failCount >= 阈值 → status=AUTO_DISABLED
 * - 自动恢复：定时检查，成功 → status=ENABLED
 */
@Injectable()
export class MonitorService {
  private readonly logger = new Logger(MonitorService.name);

  /** channelId → 连续失败次数 (内存中) */
  private failCounters = new Map<number, number>();

  /** 自动禁用阈值 */
  private readonly FAILURE_THRESHOLD = 5;

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly abilitiesService: AbilitiesService,
  ) {}

  /**
   * 记录渠道失败
   */
  async recordFailure(channelId: number): Promise<void> {
    const count = (this.failCounters.get(channelId) || 0) + 1;
    this.failCounters.set(channelId, count);

    if (count >= this.FAILURE_THRESHOLD) {
      this.logger.warn(
        `渠道 #${channelId} 连续失败 ${count} 次，自动禁用`,
      );
      await this.channelRepo.update(channelId, {
        status: ChannelStatus.AUTO_DISABLED,
      });
      await this.abilitiesService.updateAbilityStatus(channelId, false);
      this.failCounters.delete(channelId);
    }
  }

  /**
   * 记录渠道成功 — 重置失败计数
   */
  recordSuccess(channelId: number): void {
    if (this.failCounters.has(channelId)) {
      this.failCounters.delete(channelId);
    }
  }

  /**
   * 判断是否需要自动禁用（基于 HTTP 错误码和响应内容）
   */
  shouldDisableChannel(statusCode: number, errorMessage?: string): boolean {
    // OpenAI 官方建议自动禁用的错误类型
    if (statusCode === 401 || statusCode === 403) return true; // 鉴权失败
    if (statusCode === 429) return false; // 限流不自动禁用，可能只是暂时
    if (statusCode >= 500) return true; // 服务器错误
    if (errorMessage?.includes('insufficient_quota')) return true; // 额度不足
    if (errorMessage?.includes('account_deactivated')) return true; // 账号停用
    return false;
  }

  /**
   * 定时任务：尝试恢复被自动禁用的渠道（每 10 分钟）
   */
  @Cron('*/10 * * * *')
  async tryRecoverChannels(): Promise<void> {
    const disabled = await this.channelRepo.find({
      where: { status: ChannelStatus.AUTO_DISABLED },
    });

    if (disabled.length === 0) return;

    for (const channel of disabled) {
      try {
        const baseUrl =
          channel.baseUrl || this.getDefaultBaseUrl(channel.type);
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
        }
      } catch {
        // 忽略恢复失败，下次再试
      }
    }
  }

  /**
   * 定时任务：渠道延迟检测（每 5 分钟）
   * 对高延迟渠道自动降权
   */
  @Cron('*/5 * * * *')
  async checkChannelLatency(): Promise<void> {
    const channels = await this.channelRepo.find({
      where: { status: ChannelStatus.ENABLED },
    });

    const HIGH_LATENCY_THRESHOLD = 10000; // 10秒
    const LATENCY_PENALTY_WEIGHT = 1; // 降权值

    for (const channel of channels) {
      // 如果响应时间超过阈值且有测试时间记录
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

  private getDefaultBaseUrl(type: string): string {
    const urls: Record<string, string> = {
      openai: 'https://api.openai.com',
      anthropic: 'https://api.anthropic.com',
      deepseek: 'https://api.deepseek.com',
      google: 'https://generativelanguage.googleapis.com',
      baidu: 'https://aip.baidubce.com',
      zhipu: 'https://open.bigmodel.cn/api/paas/v4',
      qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      minimax: 'https://api.minimax.chat',
      moonshot: 'https://api.moonshot.cn',
      groq: 'https://api.groq.com/openai/v1',
      mistral: 'https://api.mistral.ai',
      cohere: 'https://api.cohere.ai',
      ollama: 'http://localhost:11434',
    };
    return urls[type] || '';
  }
}
