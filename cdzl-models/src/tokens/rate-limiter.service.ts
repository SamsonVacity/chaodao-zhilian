import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

interface RateLimitEntry {
  rpmCount: number;
  tpmCount: number;
  windowStart: number;
}

/**
 * 令牌速率限制服务
 *
 * 使用内存滑动窗口算法实现 RPM/TPM 限制
 *
 * ⚠️ 生产多实例部署时需换 Redis：
 *   使用 Redis Sorted Set 或 INCR + TTL 实现分布式限流，
 *   避免多实例间速率计数器不同步。
 *   推荐方案: ioredis + RateLimiterRedis (rate-limiter-flexible)
 */
@Injectable()
export class RateLimiterService implements OnModuleInit {
  private readonly logger = new Logger(RateLimiterService.name);
  private readonly windowMs = 60000; // 1 分钟窗口
  private readonly limits = new Map<number, RateLimitEntry>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  onModuleInit() {
    // 每 3 分钟清理过期条目，防止内存泄漏
    this.cleanupTimer = setInterval(() => this.cleanup(), 180000);
    this.logger.log('RateLimiter 已启动，清理周期: 3 分钟');
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
  }

  /**
   * 检查令牌是否超出速率限制
   * @returns { allowed: boolean, reason?: string }
   */
  checkRateLimit(
    tokenId: number,
    rpmLimit: number,
    tpmLimit: number,
    tokenCount: number = 0,
  ): { allowed: boolean; reason?: string } {
    if (rpmLimit === 0 && tpmLimit === 0) {
      return { allowed: true };
    }

    const now = Date.now();
    let entry = this.limits.get(tokenId);

    // 初始化或重置窗口
    if (!entry || now - entry.windowStart >= this.windowMs) {
      entry = {
        rpmCount: 0,
        tpmCount: 0,
        windowStart: now,
      };
      this.limits.set(tokenId, entry);
    }

    // 检查 RPM
    if (rpmLimit > 0 && entry.rpmCount >= rpmLimit) {
      const resetIn = this.windowMs - (now - entry.windowStart);
      return {
        allowed: false,
        reason: `每分钟请求限制 ${rpmLimit} 次，${Math.ceil(resetIn / 1000)} 秒后重置`,
      };
    }

    // 检查 TPM
    if (tpmLimit > 0 && entry.tpmCount + tokenCount > tpmLimit) {
      const resetIn = this.windowMs - (now - entry.windowStart);
      return {
        allowed: false,
        reason: `每分钟 Token 限制 ${tpmLimit}，当前已用 ${entry.tpmCount}，${Math.ceil(resetIn / 1000)} 秒后重置`,
      };
    }

    return { allowed: true };
  }

  /**
   * 记录一次请求
   */
  recordRequest(tokenId: number, tokenCount: number = 0): void {
    const now = Date.now();
    let entry = this.limits.get(tokenId);

    if (!entry || now - entry.windowStart >= this.windowMs) {
      entry = {
        rpmCount: 0,
        tpmCount: 0,
        windowStart: now,
      };
      this.limits.set(tokenId, entry);
    }

    entry.rpmCount++;
    entry.tpmCount += tokenCount;
  }

  /**
   * 获取令牌当前速率使用情况
   */
  getRateUsage(tokenId: number): { rpm: number; tpm: number } {
    const entry = this.limits.get(tokenId);
    const now = Date.now();

    if (!entry || now - entry.windowStart >= this.windowMs) {
      return { rpm: 0, tpm: 0 };
    }

    return {
      rpm: entry.rpmCount,
      tpm: entry.tpmCount,
    };
  }

  /**
   * 清理过期条目（可定时调用）
   */
  cleanup(): void {
    const now = Date.now();
    for (const [tokenId, entry] of this.limits.entries()) {
      if (now - entry.windowStart >= this.windowMs * 2) {
        this.limits.delete(tokenId);
      }
    }
  }
}
