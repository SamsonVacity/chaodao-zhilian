import { fetchProxy } from '../common/outbound-proxy';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { AbilitiesService } from '../abilities/abilities.service';
import { WebhooksService, WebhookEvent } from '../webhooks/webhooks.service';
import { getDefaultBaseUrl, normalizeBaseUrl } from '../common/providers';
import { ChannelMetricsService } from '../common/channel-metrics.service';

/**
 * 熔断器状态枚举
 */
enum CircuitState {
  CLOSED = 'CLOSED',     // 正常：渠道正常工作
  OPEN = 'OPEN',         // 熔断：渠道被排除出候选池
  HALF_OPEN = 'HALF_OPEN', // 半开：允许一次探测请求
}

/**
 * 每个渠道的熔断器上下文
 */
interface CircuitContext {
  state: CircuitState;
  failCount: number;
  cooldownMs: number;           // 当前冷却时间（指数退避）
  lastStateChangeTime: number;  // 上次状态变更时间戳
  originalWeight: number;       // 被降权前的原始权重（用于恢复）
  halfOpenProbeAllowed: boolean; // 半开状态是否允许探测
}

@Injectable()
export class MonitorService {
  private readonly logger = new Logger(MonitorService.name);
  private readonly FAILURE_THRESHOLD = 5;
  private readonly MIN_COOLDOWN_MS = 60_000;    // 最小冷却 60 秒
  private readonly MAX_COOLDOWN_MS = 5 * 60_000; // 最大冷却 5 分钟
  private readonly WEIGHT_RECOVERY_STEP = 1;     // 每次成功恢复 1 级权重

  /** 熔断器上下文（替代原来的 failCounters） */
  private circuits = new Map<number, CircuitContext>();

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @Inject(forwardRef(() => AbilitiesService))
    private readonly abilitiesService: AbilitiesService,
    private readonly webhooksService: WebhooksService,
    private readonly metricsService: ChannelMetricsService,
  ) {}

  // ─── 熔断器核心方法 ────────────────────────────────────

  /**
   * 记录渠道失败
   * - 429（限流）不触发熔断（保持原有逻辑）
   * - 连续失败 >= 5 次 → OPEN 状态，冷却时间 60s 起步
   */
  async recordFailure(channelId: number): Promise<void> {
    const circuit = this.getOrCreateCircuit(channelId);
    circuit.failCount++;

    if (circuit.state === CircuitState.HALF_OPEN) {
      // 半开状态探测失败 → 重新 OPEN，冷却翻倍
      circuit.cooldownMs = Math.min(circuit.cooldownMs * 2, this.MAX_COOLDOWN_MS);
      circuit.state = CircuitState.OPEN;
      circuit.lastStateChangeTime = Date.now();
      circuit.halfOpenProbeAllowed = false;
      this.logger.warn(
        `渠道 #${channelId} 半开探测失败，重新熔断，冷却 ${circuit.cooldownMs / 1000}s`,
      );

      // 禁用渠道（保持原有行为）
      await this.channelRepo.update(channelId, { status: ChannelStatus.AUTO_DISABLED });
      await this.abilitiesService.updateAbilityStatus(channelId, false);

      const channel = await this.channelRepo.findOne({ where: { id: channelId } });
      this.webhooksService.trigger(WebhookEvent.CHANNEL_DISABLED, {
        channelId, channelName: channel?.name, failCount: circuit.failCount,
      });
      return;
    }

    if (circuit.failCount >= this.FAILURE_THRESHOLD && circuit.state === CircuitState.CLOSED) {
      // 从 CLOSED → OPEN
      circuit.state = CircuitState.OPEN;
      circuit.cooldownMs = this.MIN_COOLDOWN_MS;
      circuit.lastStateChangeTime = Date.now();
      circuit.halfOpenProbeAllowed = false;

      // 保存原始权重（用于后续恢复）
      const channel = await this.channelRepo.findOne({ where: { id: channelId } });
      if (channel) {
        circuit.originalWeight = channel.weight || 0;
      }

      this.logger.warn(
        `渠道 #${channelId} 连续失败 ${circuit.failCount} 次，熔断开启，冷却 ${circuit.cooldownMs / 1000}s`,
      );

      // 禁用渠道
      await this.channelRepo.update(channelId, { status: ChannelStatus.AUTO_DISABLED });
      await this.abilitiesService.updateAbilityStatus(channelId, false);

      if (channel) {
        this.webhooksService.trigger(WebhookEvent.CHANNEL_DISABLED, {
          channelId, channelName: channel.name, failCount: circuit.failCount,
        });
      }
    }
  }

  /**
   * 记录渠道成功
   * - CLOSED → 清零 failCount
   * - HALF_OPEN → CLOSED，恢复权重
   */
  recordSuccess(channelId: number): void {
    const circuit = this.circuits.get(channelId);

    if (!circuit || circuit.state === CircuitState.CLOSED) {
      // CLOSED 状态或无记录：清零 failCount
      if (circuit) circuit.failCount = 0;
      return;
    }

    if (circuit.state === CircuitState.HALF_OPEN) {
      // 半开探测成功 → CLOSED，逐步恢复权重
      circuit.state = CircuitState.CLOSED;
      circuit.failCount = 0;
      circuit.lastStateChangeTime = Date.now();

      this.logger.log(`渠道 #${channelId} 半开探测成功，熔断关闭`);

      // 恢复权重（异步执行，不阻塞主流程）
      this.recoverWeight(channelId, circuit).catch(() => { /* ignore */ });
    }
  }

  /**
   * 判断渠道是否处于熔断状态（应排除出候选池）
   * AbilitiesService.getRandomSatisfiedChannel 的 eligible 过滤中调用
   *
   * - CLOSED → false（不排除）
   * - OPEN + 冷却未到期 → true（排除）
   * - OPEN + 冷却已到期 → HALF_OPEN，返回 false（允许探测）
   * - HALF_OPEN + 已允许探测 → false
   * - HALF_OPEN + 已不允许探测 → true（本次探测已用完）
   */
  isCircuitOpen(channelId: number): boolean {
    const circuit = this.circuits.get(channelId);
    if (!circuit) return false; // 无记录 = 正常

    if (circuit.state === CircuitState.CLOSED) return false;

    if (circuit.state === CircuitState.OPEN) {
      const elapsed = Date.now() - circuit.lastStateChangeTime;
      if (elapsed >= circuit.cooldownMs) {
        // 冷却到期 → 转为 HALF_OPEN
        circuit.state = CircuitState.HALF_OPEN;
        circuit.lastStateChangeTime = Date.now();
        circuit.halfOpenProbeAllowed = true;
        this.logger.log(
          `渠道 #${channelId} 冷却到期，转为半开状态（允许探测）`,
        );
        return false; // 允许探测请求
      }
      return true; // 冷却未到期，继续排除
    }

    if (circuit.state === CircuitState.HALF_OPEN) {
      if (circuit.halfOpenProbeAllowed) {
        // 允许一次探测，立即标记为不允许（防止并发请求同时探测）
        circuit.halfOpenProbeAllowed = false;
        return false;
      }
      return true; // 探测已用完，继续排除
    }

    return false;
  }

  // ─── 原有方法（保持不变）────────────────────────────────

  shouldDisableChannel(statusCode: number, errorMessage?: string): boolean {
    if (statusCode === 401 || statusCode === 403) return true;
    if (statusCode === 429) return false;
    if (statusCode >= 500) return true;
    if (errorMessage?.includes('insufficient_quota')) return true;
    if (errorMessage?.includes('account_deactivated')) return true;
    return false;
  }

  // ─── 定时任务 ──────────────────────────────────────────

  @Cron('*/10 * * * *')
  async tryRecoverChannels(): Promise<void> {
    const disabled = await this.channelRepo.find({
      where: { status: ChannelStatus.AUTO_DISABLED },
    });

    if (disabled.length === 0) return;

    for (const channel of disabled) {
      // 检查熔断器状态：如果仍在 OPEN 冷却期，跳过
      const circuit = this.circuits.get(channel.id);
      if (circuit && circuit.state === CircuitState.OPEN) {
        const elapsed = Date.now() - circuit.lastStateChangeTime;
        if (elapsed < circuit.cooldownMs) {
          this.logger.debug(`渠道 #${channel.id} 冷却未到期（剩余 ${((circuit.cooldownMs - elapsed) / 1000).toFixed(0)}s），跳过探测`);
          continue;
        }
      }

      try {
        const baseUrl = normalizeBaseUrl(channel.baseUrl || getDefaultBaseUrl(channel.type));
        const models = (channel.models || '')
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean);
        const testModel = models[0] || 'gpt-4o-mini';

        const startTime = Date.now();
        const resp = await fetchProxy(`${baseUrl}/v1/chat/completions`, {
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

          // 熔断器恢复
          if (circuit) {
            circuit.state = CircuitState.CLOSED;
            circuit.failCount = 0;
            circuit.lastStateChangeTime = Date.now();
            // 恢复权重
            await this.recoverWeight(channel.id, circuit);
          }

          this.webhooksService.trigger(WebhookEvent.CHANNEL_RECOVERED, {
            channelId: channel.id, channelName: channel.name, latency,
          });
        } else {
          // 探测失败 → 冷却时间翻倍
          if (circuit) {
            circuit.cooldownMs = Math.min(circuit.cooldownMs * 2, this.MAX_COOLDOWN_MS);
            circuit.lastStateChangeTime = Date.now();
            circuit.state = CircuitState.OPEN;
            circuit.halfOpenProbeAllowed = false;
            this.logger.warn(
              `渠道 #${channel.id} 定时探测失败，冷却延长至 ${circuit.cooldownMs / 1000}s`,
            );
          }
        }
      } catch {
        // 探测请求本身失败（超时等），同样延长冷却
        if (circuit) {
          circuit.cooldownMs = Math.min(circuit.cooldownMs * 2, this.MAX_COOLDOWN_MS);
          circuit.lastStateChangeTime = Date.now();
          circuit.state = CircuitState.OPEN;
          circuit.halfOpenProbeAllowed = false;
        }
      }
    }
  }

  /**
   * 延迟检查 + 权重恢复
   * 原逻辑：高延迟降权但无恢复机制
   * 新逻辑：降权后低延迟时逐步恢复
   */
  @Cron('*/5 * * * *')
  async checkChannelLatency(): Promise<void> {
    const channels = await this.channelRepo.find({
      where: { status: ChannelStatus.ENABLED },
    });

    const HIGH_LATENCY_THRESHOLD = 10000;
    const LATENCY_PENALTY_WEIGHT = 1;
    const RECOVERY_THRESHOLD = 5000; // 延迟低于 5s 时可恢复权重

    for (const channel of channels) {
      // 使用滑动窗口平均延迟替代单值 responseTime
      const avgLatency = this.metricsService.getAvgLatency(channel.id);
      // fallback 到 channel.responseTime（冷启动无滑动数据时）
      const effectiveLatency = avgLatency > 0 ? avgLatency : channel.responseTime;

      const circuit = this.circuits.get(channel.id);

      if (effectiveLatency > HIGH_LATENCY_THRESHOLD) {
        // 高延迟：降权
        const newWeight = Math.max(0, (channel.weight || 0) - LATENCY_PENALTY_WEIGHT);
        if (newWeight !== channel.weight) {
          this.logger.warn(
            `渠道 #${channel.id} 延迟 ${effectiveLatency}ms，降权 ${channel.weight} → ${newWeight}`,
          );
          await this.channelRepo.update(channel.id, { weight: newWeight });
          // 记录原始权重（用于恢复）
          if (circuit) {
            circuit.originalWeight = Math.max(circuit.originalWeight, channel.weight);
          }
        }
      } else if (effectiveLatency < RECOVERY_THRESHOLD && circuit && circuit.originalWeight > channel.weight) {
        // 低延迟 + 有降权记录：恢复权重
        const recoveredWeight = Math.min(
          channel.weight + this.WEIGHT_RECOVERY_STEP,
          circuit.originalWeight,
        );
        if (recoveredWeight !== channel.weight) {
          this.logger.log(
            `渠道 #${channel.id} 延迟恢复 ${effectiveLatency}ms，权重 ${channel.weight} → ${recoveredWeight}`,
          );
          await this.channelRepo.update(channel.id, { weight: recoveredWeight });
        }
      }
    }
  }

  // ─── 内部辅助 ──────────────────────────────────────────

  private getOrCreateCircuit(channelId: number): CircuitContext {
    let circuit = this.circuits.get(channelId);
    if (!circuit) {
      circuit = {
        state: CircuitState.CLOSED,
        failCount: 0,
        cooldownMs: this.MIN_COOLDOWN_MS,
        lastStateChangeTime: Date.now(),
        originalWeight: 0,
        halfOpenProbeAllowed: false,
      };
      this.circuits.set(channelId, circuit);
    }
    return circuit;
  }

  /**
   * 恢复渠道权重到原始值（逐步恢复，每次 +1）
   */
  private async recoverWeight(channelId: number, circuit: CircuitContext): Promise<void> {
    if (circuit.originalWeight <= 0) return;

    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) return;

    const currentWeight = channel.weight || 0;
    if (currentWeight < circuit.originalWeight) {
      const newWeight = Math.min(currentWeight + this.WEIGHT_RECOVERY_STEP, circuit.originalWeight);
      await this.channelRepo.update(channelId, { weight: newWeight });
      this.logger.log(
        `渠道 #${channelId} 权重恢复 ${currentWeight} → ${newWeight}（目标 ${circuit.originalWeight}）`,
      );
      if (newWeight === circuit.originalWeight) {
        // 已恢复到原始权重，清除记录
        circuit.originalWeight = 0;
      }
    }
  }
}
