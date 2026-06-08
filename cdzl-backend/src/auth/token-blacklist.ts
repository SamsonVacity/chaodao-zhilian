/**
 * Token 黑名单 — 登出时将 token 加入黑名单
 * 内存存储，定期清理过期 token
 */
import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class TokenBlacklist {
  private readonly logger = new Logger(TokenBlacklist.name);
  private readonly blacklist = new Set<string>();

  constructor() {
    // 每小时清理一次
    setInterval(() => this.cleanup(), 60 * 60 * 1000);
  }

  /** 将 token 加入黑名单 */
  add(token: string): void {
    this.blacklist.add(token);
  }

  /** 检查 token 是否在黑名单中 */
  isBlacklisted(token: string): boolean {
    return this.blacklist.has(token);
  }

  /** 清理过期 token（简单实现：限制大小） */
  private cleanup(): void {
    if (this.blacklist.size > 10000) {
      // 超过 10000 个，清掉一半（简单 LRU）
      const arr = Array.from(this.blacklist);
      this.blacklist.clear();
      arr.slice(Math.floor(arr.length / 2)).forEach(t => this.blacklist.add(t));
      this.logger.log(`Token 黑名单清理，剩余 ${this.blacklist.size} 个`);
    }
  }
}
