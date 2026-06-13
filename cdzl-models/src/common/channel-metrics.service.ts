import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';

/**
 * 渠道运行时指标追踪
 *
 * - 并发请求数（least-busy 策略用）
 * - RPM（每分钟请求数）
 * - TPM（每分钟 token 数）
 *
 * 持久化：每 60 秒将指标写入 Redis，重启后恢复
 */
@Injectable()
export class ChannelMetricsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChannelMetricsService.name);
  private readonly PERSIST_KEY = 'cdzl:metrics:channels';
  private readonly WINDOW_MS = 60_000;
  private persistTimer: ReturnType<typeof setInterval> | null = null;

  private concurrency = new Map<number, number>();
  private rpmWindows = new Map<number, { count: number; windowStart: number }>();
  private tpmWindows = new Map<number, { tokens: number; windowStart: number }>();

  constructor(
    private readonly cacheService: CacheService,
  ) {}

  async onModuleInit() {
    await this.restoreFromCache();
    this.persistTimer = setInterval(() => this.persistToCache(), 60_000);
  }

  onModuleDestroy() {
    if (this.persistTimer) clearInterval(this.persistTimer);
    this.persistToCache();
  }

  private async persistToCache(): Promise<void> {
    try {
      const data = {
        concurrency: Object.fromEntries(this.concurrency),
        rpm: Object.fromEntries(this.rpmWindows),
        tpm: Object.fromEntries(this.tpmWindows),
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
        for (const [k, v] of Object.entries(data.tpm)) {
          this.tpmWindows.set(Number(k), v as any);
        }
      }
      this.logger.log('已从缓存恢复渠道指标');
    } catch { /* ignore */ }
  }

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

  getAllMetrics(): Record<number, { concurrency: number; rpm: number; tpm: number }> {
    const result: Record<number, { concurrency: number; rpm: number; tpm: number }> = {};
    const allIds = new Set([
      ...this.concurrency.keys(),
      ...this.rpmWindows.keys(),
      ...this.tpmWindows.keys(),
    ]);
    for (const id of allIds) {
      result[id] = {
        concurrency: this.getConcurrency(id),
        rpm: this.getRpm(id),
        tpm: this.getTpm(id),
      };
    }
    return result;
  }
}
