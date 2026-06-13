import { Injectable } from '@nestjs/common';

/**
 * 渠道运行时指标追踪（纯内存，无持久化）
 *
 * - 并发请求数（least-busy 策略用）
 * - RPM（每分钟请求数）
 * - TPM（每分钟 token 数）
 */
@Injectable()
export class ChannelMetricsService {
  /** channelId → 当前并发请求数 */
  private concurrency = new Map<number, number>();

  /** channelId → [{ ts, count }] 最近 1 分钟的请求时间戳+计数 */
  private rpmWindows = new Map<number, { ts: number; count: number }[]>();

  /** channelId → [{ ts, tokens }] 最近 1 分钟的 token 时间戳+数量 */
  private tpmWindows = new Map<number, { ts: number; tokens: number }[]>();

  // ═══════════════════════════════════════════════════════════════
  //  并发追踪
  // ═══════════════════════════════════════════════════════════════

  /** 请求开始，并发 +1 */
  incrementConcurrency(channelId: number): void {
    this.concurrency.set(channelId, (this.concurrency.get(channelId) || 0) + 1);
  }

  /** 请求结束，并发 -1 */
  decrementConcurrency(channelId: number): void {
    const cur = this.concurrency.get(channelId) || 0;
    if (cur <= 1) {
      this.concurrency.delete(channelId);
    } else {
      this.concurrency.set(channelId, cur - 1);
    }
  }

  /** 获取当前并发数 */
  getConcurrency(channelId: number): number {
    return this.concurrency.get(channelId) || 0;
  }

  // ═══════════════════════════════════════════════════════════════
  //  RPM 追踪
  // ═══════════════════════════════════════════════════════════════

  /** 记录一次请求 */
  recordRequest(channelId: number): void {
    const now = Date.now();
    let window = this.rpmWindows.get(channelId);
    if (!window) {
      window = [];
      this.rpmWindows.set(channelId, window);
    }
    window.push({ ts: now, count: 1 });
    this.cleanupRpmWindow(channelId);
  }

  /** 获取当前 RPM（最近 60 秒请求数） */
  getRpm(channelId: number): number {
    this.cleanupRpmWindow(channelId);
    const window = this.rpmWindows.get(channelId);
    if (!window || window.length === 0) return 0;
    return window.reduce((sum, e) => sum + e.count, 0);
  }

  /** 检查是否超过 RPM 限制（limit <= 0 表示不限） */
  isRpmExceeded(channelId: number, limit: number): boolean {
    if (limit <= 0) return false;
    return this.getRpm(channelId) >= limit;
  }

  // ═══════════════════════════════════════════════════════════════
  //  TPM 追踪
  // ═══════════════════════════════════════════════════════════════

  /** 记录 token 使用量 */
  recordTokens(channelId: number, tokens: number): void {
    if (tokens <= 0) return;
    const now = Date.now();
    let window = this.tpmWindows.get(channelId);
    if (!window) {
      window = [];
      this.tpmWindows.set(channelId, window);
    }
    window.push({ ts: now, tokens });
    this.cleanupTpmWindow(channelId);
  }

  /** 获取当前 TPM（最近 60 秒 token 数） */
  getTpm(channelId: number): number {
    this.cleanupTpmWindow(channelId);
    const window = this.tpmWindows.get(channelId);
    if (!window || window.length === 0) return 0;
    return window.reduce((sum, e) => sum + e.tokens, 0);
  }

  /** 检查是否超过 TPM 限制（limit <= 0 表示不限） */
  isTpmExceeded(channelId: number, limit: number): boolean {
    if (limit <= 0) return false;
    return this.getTpm(channelId) >= limit;
  }

  // ═══════════════════════════════════════════════════════════════
  //  清理
  // ═══════════════════════════════════════════════════════════════

  private cleanupRpmWindow(channelId: number): void {
    const window = this.rpmWindows.get(channelId);
    if (!window) return;
    const cutoff = Date.now() - 60_000;
    while (window.length > 0 && window[0].ts < cutoff) {
      window.shift();
    }
  }

  private cleanupTpmWindow(channelId: number): void {
    const window = this.tpmWindows.get(channelId);
    if (!window) return;
    const cutoff = Date.now() - 60_000;
    while (window.length > 0 && window[0].ts < cutoff) {
      window.shift();
    }
  }
}
