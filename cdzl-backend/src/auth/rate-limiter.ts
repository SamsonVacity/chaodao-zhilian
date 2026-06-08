/**
 * 登录限流器 — 基于 IP 的内存限流
 * 5 次失败 → 锁定 15 分钟
 *
 * 使用模块级静态 Map 确保单例状态
 */
import { Injectable, Logger } from '@nestjs/common';

interface AttemptRecord {
  count: number;
  lockedUntil: number;
}

// 模块级静态存储，确保所有实例共享同一份数据
const _attempts = new Map<string, AttemptRecord>();
const MAX_ATTEMPTS = 5;
const LOCK_DURATION = 15 * 60 * 1000;

@Injectable()
export class LoginRateLimiter {
  private readonly logger = new Logger(LoginRateLimiter.name);

  /** 检查是否被锁定 */
  isLocked(ip: string): boolean {
    const record = _attempts.get(ip);
    if (!record) return false;
    if (Date.now() < record.lockedUntil) return true;
    _attempts.delete(ip);
    return false;
  }

  /** 记录一次失败尝试 */
  recordFailure(ip: string): void {
    const record = _attempts.get(ip) || { count: 0, lockedUntil: 0 };
    record.count++;
    if (record.count >= MAX_ATTEMPTS) {
      record.lockedUntil = Date.now() + LOCK_DURATION;
      this.logger.warn(`IP ${ip} 登录失败 ${record.count} 次，锁定 15 分钟`);
    }
    _attempts.set(ip, record);
  }

  /** 登录成功，重置计数 */
  recordSuccess(ip: string): void {
    _attempts.delete(ip);
  }

  /** 获取剩余锁定时间（秒） */
  getLockRemaining(ip: string): number {
    const record = _attempts.get(ip);
    if (!record || Date.now() >= record.lockedUntil) return 0;
    return Math.ceil((record.lockedUntil - Date.now()) / 1000);
  }

  /** 获取失败次数 */
  getFailureCount(ip: string): number {
    return _attempts.get(ip)?.count || 0;
  }
}
