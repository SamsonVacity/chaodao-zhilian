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

  /** channelId → { count: 最近1分钟请求数, windowStart: 窗口开始时间戳 } */
  private rpmWindows = new Map<number, { count: number; windowStart: number }>();

  /** channelId → { tokens: 最近1分钟token数, windowStart: 窗口开始时间戳 } */
  private tpmWindows = new Map<number, { tokens: number; windowStart: number }>();

  private readonly WINDOW_MS = 60_000; // 1分钟窗口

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
  //  RPM 追踪（滑动窗口计数器）
  // ═══════════════════════════════════════════════════════════════

  /** 记录一次请求 */
  recordRequest(channelId: number): void {
    const now = Date.now();
    const window = this.rpmWindows.get(channelId);
    
    if (!window || now - window.windowStart >= this.WINDOW_MS) {
      // 窗口过期或不存在，重置
      this.rpmWindows.set(channelId, { count: 1, windowStart: now });
    } else {
      // 窗口内，累加计数
      window.count++;
    }
  }

  /** 获取当前 RPM（最近 60 秒请求数） */
  getRpm(channelId: number): number {
    const window = this.rpmWindows.get(channelId);
    if (!window) return 0;
    
    const now = Date.now();
    if (now - window.windowStart >= this.WINDOW_MS) {
      // 窗口已过期
      this.rpmWindows.delete(channelId);
      return 0;
    }
    
    return window.count;
  }

  /** 检查是否超过 RPM 限制（limit <= 0 表示不限） */
  isRpmExceeded(channelId: number, limit: number): boolean {
    if (limit <= 0) return false;
    return this.getRpm(channelId) >= limit;
  }

  // ═══════════════════════════════════════════════════════════════
  //  TPM 追踪（滑动窗口计数器）
  // ═══════════════════════════════════════════════════════════════

  /** 记录 token 使用量 */
  recordTokens(channelId: number, tokens: number): void {
    if (tokens <= 0) return;
    const now = Date.now();
    const window = this.tpmWindows.get(channelId);
    
    if (!window || now - window.windowStart >= this.WINDOW_MS) {
      // 窗口过期或不存在，重置
      this.tpmWindows.set(channelId, { tokens, windowStart: now });
    } else {
      // 窗口内，累加
      window.tokens += tokens;
    }
  }

  /** 获取当前 TPM（最近 60 秒 token 数） */
  getTpm(channelId: number): number {
    const window = this.tpmWindows.get(channelId);
    if (!window) return 0;
    
    const now = Date.now();
    if (now - window.windowStart >= this.WINDOW_MS) {
      // 窗口已过期
      this.tpmWindows.delete(channelId);
      return 0;
    }
    
    return window.tokens;
  }

  /** 检查是否超过 TPM 限制（limit <= 0 表示不限） */
  isTpmExceeded(channelId: number, limit: number): boolean {
    if (limit <= 0) return false;
    return this.getTpm(channelId) >= limit;
  }
}
