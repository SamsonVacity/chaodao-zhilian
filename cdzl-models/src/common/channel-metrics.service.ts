import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { ChannelHealthService } from '../channels/channel-health.service';

/**
 * 单次请求结果记录（滑动窗口数据点）
 */
interface OutcomeRecord {
  timestamp: number;
  latency?: number;   // ms，流式/未知时不填
  success?: boolean;  // true/false，未知时不填
}

/**
 * 渠道运行时指标追踪
 *
 * - 并发请求数（least-busy 策略用）
 * - RPM（每分钟请求数）
 * - TPM（每分钟 token 数）
 * - 滑动窗口成功率（auto 策略用）
 * - 滑动窗口平均延迟（latency-based/auto 策略用）
 * - 滑动窗口请求量（负载判断用）
 *
 * 持久化：每 60 秒将指标写入 Redis，重启后恢复
 * 冷启动：从 ChannelHealthLog 恢复最近 5 分钟数据
 */
@Injectable()
export class ChannelMetricsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChannelMetricsService.name);
  private readonly PERSIST_KEY = 'cdzl:metrics:channels';
  private readonly WINDOW_MS = 60_000;
  private readonly OUTCOME_WINDOW_MS = 5 * 60_000; // 5 分钟
  private persistTimer: ReturnType<typeof setInterval> | null = null;

  private concurrency = new Map<number, number>();
  private rpmWindows = new Map<number, { count: number; windowStart: number }>();
  private tpmWindows = new Map<number, { tokens: number; windowStart: number }>();

  // 滑动窗口：每次请求完成时追加一条 OutcomeRecord
  private outcomeWindows = new Map<number, OutcomeRecord[]>();

  constructor(
    private readonly cacheService: CacheService,
    private readonly channelHealthService: ChannelHealthService,
  ) {}

  async onModuleInit() {
    await this.restoreFromCache();
    await this.coldStartFromHealthLogs();
    this.persistTimer = setInterval(() => {
      this.cleanupOutcomeWindows();
      this.persistToCache();
    }, 60_000);
  }

  onModuleDestroy() {
    if (this.persistTimer) clearInterval(this.persistTimer);
    this.persistToCache();
  }

  // ─── 滑动窗口：记录与查询 ────────────────────────────

  /**
   * 记录一次请求的结果（成功/失败 + 延迟）
   * proxy.service.ts 每次请求完成时调用
   */
  recordOutcome(channelId: number, success: boolean, latencyMs?: number): void {
    const records = this.getOrCreateOutcomeWindow(channelId);
    records.push({ timestamp: Date.now(), latency: latencyMs, success });
  }

  /**
   * 仅记录延迟（健康检查等场景）
   */
  recordLatency(channelId: number, latencyMs: number): void {
    const records = this.getOrCreateOutcomeWindow(channelId);
    records.push({ timestamp: Date.now(), latency: latencyMs });
  }

  /**
   * 滑动窗口平均延迟（替代 channel.responseTime 单值）
   * 只统计有 latency 值的记录
   */
  getAvgLatency(channelId: number): number {
    const records = this.outcomeWindows.get(channelId);
    if (!records) return 0;

    const now = Date.now();
    const withLatency = records.filter(
      (r) => r.latency !== undefined && now - r.timestamp < this.OUTCOME_WINDOW_MS,
    );
    if (withLatency.length === 0) return 0;

    const sum = withLatency.reduce((acc, r) => acc + (r.latency || 0), 0);
    return Math.round(sum / withLatency.length);
  }

  /**
   * 滑动窗口成功率
   * 只统计有 success 值的记录
   */
  getSuccessRate(channelId: number): number {
    const records = this.outcomeWindows.get(channelId);
    if (!records) return 1; // 无数据时默认 100%，避免冷启动惩罚

    const now = Date.now();
    const withSuccess = records.filter(
      (r) => r.success !== undefined && now - r.timestamp < this.OUTCOME_WINDOW_MS,
    );
    if (withSuccess.length === 0) return 1; // 无统计数据，保守为 100%

    const successCount = withSuccess.filter((r) => r.success === true).length;
    return successCount / withSuccess.length;
  }

  /**
   * 滑动窗口请求量（5 分钟内总请求数）
   */
  getRequestVolume(channelId: number): number {
    const records = this.outcomeWindows.get(channelId);
    if (!records) return 0;

    const now = Date.now();
    return records.filter((r) => now - r.timestamp < this.OUTCOME_WINDOW_MS).length;
  }

  // ─── 原有并发/RPM/TPM 方法（保持不变）────────────────

  incrementConcurrency(channelId: number): void {
    this.concurrency.set(channelId, (this.concurrency.get(channelId) || 0) + 1);
  }

  decrementConcurrency(channelId: number): void {
    const cur = this.concurrency.get(channelId) || 0;
    if (cur <= 1) {
      this.concurrency.delete(channelId);
    } else {
      this.concurrency.set(channelId, cur - 1);
    }
  }

  getConcurrency(channelId: number): number {
    return this.concurrency.get(channelId) || 0;
  }

  recordRequest(channelId: number): void {
    const now = Date.now();
    const window = this.rpmWindows.get(channelId);

    if (!window || now - window.windowStart >= this.WINDOW_MS) {
      this.rpmWindows.set(channelId, { count: 1, windowStart: now });
    } else {
      window.count++;
    }
  }

  getRpm(channelId: number): number {
    const window = this.rpmWindows.get(channelId);
    if (!window) return 0;
    const now = Date.now();
    if (now - window.windowStart >= this.WINDOW_MS) {
      this.rpmWindows.delete(channelId);
      return 0;
    }
    return window.count;
  }

  isRpmExceeded(channelId: number, limit: number): boolean {
    if (limit <= 0) return false;
    return this.getRpm(channelId) >= limit;
  }

  recordTokens(channelId: number, tokens: number): void {
    if (tokens <= 0) return;
    const now = Date.now();
    const window = this.tpmWindows.get(channelId);

    if (!window || now - window.windowStart >= this.WINDOW_MS) {
      this.tpmWindows.set(channelId, { tokens, windowStart: now });
    } else {
      window.tokens += tokens;
    }
  }

  getTpm(channelId: number): number {
    const window = this.tpmWindows.get(channelId);
    if (!window) return 0;
    const now = Date.now();
    if (now - window.windowStart >= this.WINDOW_MS) {
      this.tpmWindows.delete(channelId);
      return 0;
    }
    return window.tokens;
  }

  isTpmExceeded(channelId: number, limit: number): boolean {
    if (limit <= 0) return false;
    return this.getTpm(channelId) >= limit;
  }

  getAllMetrics(): Record<number, {
    concurrency: number; rpm: number; tpm: number;
    avgLatency: number; successRate: number; requestVolume: number;
  }> {
    const result: Record<number, {
      concurrency: number; rpm: number; tpm: number;
      avgLatency: number; successRate: number; requestVolume: number;
    }> = {};
    const allIds = new Set([
      ...this.concurrency.keys(),
      ...this.rpmWindows.keys(),
      ...this.tpmWindows.keys(),
      ...this.outcomeWindows.keys(),
    ]);
    for (const id of allIds) {
      result[id] = {
        concurrency: this.getConcurrency(id),
        rpm: this.getRpm(id),
        tpm: this.getTpm(id),
        avgLatency: this.getAvgLatency(id),
        successRate: this.getSuccessRate(id),
        requestVolume: this.getRequestVolume(id),
      };
    }
    return result;
  }

  // ─── 内部辅助方法 ─────────────────────────────────────

  private getOrCreateOutcomeWindow(channelId: number): OutcomeRecord[] {
    let records = this.outcomeWindows.get(channelId);
    if (!records) {
      records = [];
      this.outcomeWindows.set(channelId, records);
    }
    return records;
  }

  /**
   * 清理超过 5 分钟的 OutcomeRecord，防止内存膨胀
   */
  private cleanupOutcomeWindows(): void {
    const now = Date.now();
    for (const [channelId, records] of this.outcomeWindows) {
      const filtered = records.filter(
        (r) => now - r.timestamp < this.OUTCOME_WINDOW_MS,
      );
      if (filtered.length === 0) {
        this.outcomeWindows.delete(channelId);
      } else if (filtered.length !== records.length) {
        this.outcomeWindows.set(channelId, filtered);
      }
    }
  }

  /**
   * 冷启动：从 ChannelHealthLog 恢复最近 5 分钟数据
   * 避免重启后滑动窗口空白导致策略误判
   */
  private async coldStartFromHealthLogs(): Promise<void> {
    try {
      // 查询最近 5 分钟的所有健康日志
      const fiveMinAgo = new Date(Date.now() - this.OUTCOME_WINDOW_MS);
      const result = await this.channelHealthService.getHealthHistory(0, {
        range: 'all',
        page: 1,
        pageSize: 500,
      });

      // 只取最近 5 分钟的记录
      const recentLogs = (result.data || []).filter(
        (log) => log.checkedAt && new Date(log.checkedAt).getTime() >= fiveMinAgo.getTime(),
      );

      if (recentLogs.length === 0) {
        this.logger.debug('冷启动：无最近 5 分钟的健康日志，跳过');
        return;
      }

      // 将健康日志转换为 OutcomeRecord
      for (const log of recentLogs) {
        const timestamp = new Date(log.checkedAt).getTime();
        const records = this.getOrCreateOutcomeWindow(log.channelId);
        records.push({
          timestamp,
          latency: log.responseTime ?? undefined,
          success: log.success ?? undefined,
        });
      }

      this.logger.log(
        `冷启动：从健康日志恢复 ${recentLogs.length} 条记录，覆盖 ${this.outcomeWindows.size} 个渠道`,
      );
    } catch (err) {
      this.logger.warn('冷启动：从健康日志恢复失败，使用空白窗口');
    }
  }

  private async persistToCache(): Promise<void> {
    try {
      // 将 outcomeWindows 序列化为可存储格式
      const outcomeData: Record<number, OutcomeRecord[]> = {};
      for (const [channelId, records] of this.outcomeWindows) {
        // 只持久化最近 5 分钟的记录（与窗口 TTL 一致）
        const now = Date.now();
        const recent = records.filter(
          (r) => now - r.timestamp < this.OUTCOME_WINDOW_MS,
        );
        if (recent.length > 0) {
          outcomeData[channelId] = recent;
        }
      }

      const data = {
        concurrency: Object.fromEntries(this.concurrency),
        rpm: Object.fromEntries(this.rpmWindows),
        tpm: Object.fromEntries(this.tpmWindows),
        outcomeWindows: outcomeData,
        updatedAt: Date.now(),
      };
      await this.cacheService.set(this.PERSIST_KEY, data, 300);
    } catch { /* ignore */ }
  }

  private async restoreFromCache(): Promise<void> {
    try {
      const data = await this.cacheService.get<any>(this.PERSIST_KEY);
      if (!data) return;

      const age = Date.now() - (data.updatedAt || 0);
      if (age > this.WINDOW_MS * 2) {
        this.logger.debug('缓存指标已过期，跳过恢复');
        return;
      }

      if (data.concurrency) {
        for (const [k, v] of Object.entries(data.concurrency)) {
          this.concurrency.set(Number(k), Number(v));
        }
      }
      if (data.rpm) {
        for (const [k, v] of Object.entries(data.rpm)) {
          this.rpmWindows.set(Number(k), v as any);
        }
      }
      if (data.tpm) {
        for (const [k, v] of Object.entries(data.tpmWindows)) {
          this.tpmWindows.set(Number(k), v as any);
        }
      }
      // 恢复 outcomeWindows
      if (data.outcomeWindows) {
        const now = Date.now();
        for (const [k, records] of Object.entries(data.outcomeWindows)) {
          const channelId = Number(k);
          const arr = (records as OutcomeRecord[]).filter(
            (r) => now - r.timestamp < this.OUTCOME_WINDOW_MS,
          );
          if (arr.length > 0) {
            this.outcomeWindows.set(channelId, arr);
          }
        }
      }
      this.logger.log('已从缓存恢复渠道指标（含滑动窗口）');
    } catch { /* ignore */ }
  }
}
