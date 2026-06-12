import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Redis 缓存服务
 *
 * 环境变量：
 * - REDIS_HOST (默认 127.0.0.1)
 * - REDIS_PORT (默认 6379)
 * - REDIS_PASSWORD (可选)
 * - REDIS_DB (默认 0)
 *
 * 若 Redis 不可用，自动降级为内存缓存
 */
@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redis: Redis | null = null;
  private fallback = new Map<string, { value: string; expiresAt: number }>();
  private available = false;

  constructor() {
    const host = process.env.REDIS_HOST || '127.0.0.1';
    const port = parseInt(process.env.REDIS_PORT || '6379');
    const password = process.env.REDIS_PASSWORD || undefined;
    const db = parseInt(process.env.REDIS_DB || '0');

    try {
      this.redis = new Redis({
        host,
        port,
        password,
        db,
        maxRetriesPerRequest: 3,
        retryStrategy: (times: number) => {
          if (times > 3) {
            this.logger.warn('Redis 连接失败，降级为内存缓存');
            return null;
          }
          return Math.min(times * 500, 3000);
        },
        lazyConnect: true,
      });

      this.redis.on('connect', () => {
        this.available = true;
        this.logger.log(`Redis 已连接: ${host}:${port}`);
      });

      this.redis.on('error', (err) => {
        if (this.available) {
          this.logger.warn(`Redis 错误: ${err.message}，降级为内存缓存`);
          this.available = false;
        }
      });

      // 异步连接，不阻塞启动
      this.redis.connect().catch(() => {
        this.logger.warn('Redis 连接失败，使用内存缓存');
      });
    } catch {
      this.logger.warn('Redis 初始化失败，使用内存缓存');
    }
  }

  onModuleDestroy() {
    this.redis?.disconnect();
  }

  /** 获取缓存 */
  async get<T = any>(key: string): Promise<T | null> {
    try {
      if (this.available && this.redis) {
        const raw = await this.redis.get(key);
        return raw ? JSON.parse(raw) : null;
      }
    } catch { /* fallback */ }

    // 内存降级
    const entry = this.fallback.get(key);
    if (!entry) return null;
    if (entry.expiresAt > 0 && Date.now() > entry.expiresAt) {
      this.fallback.delete(key);
      return null;
    }
    return JSON.parse(entry.value);
  }

  /** 设置缓存 */
  async set(key: string, value: any, ttlSeconds = 60): Promise<void> {
    const serialized = JSON.stringify(value);
    try {
      if (this.available && this.redis) {
        if (ttlSeconds > 0) {
          await this.redis.setex(key, ttlSeconds, serialized);
        } else {
          await this.redis.set(key, serialized);
        }
        return;
      }
    } catch { /* fallback */ }

    // 内存降级
    this.fallback.set(key, {
      value: serialized,
      expiresAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : 0,
    });
  }

  /** 删除缓存 */
  async del(key: string): Promise<void> {
    try {
      if (this.available && this.redis) {
        await this.redis.del(key);
      }
    } catch { /* ignore */ }
    this.fallback.delete(key);
  }

  /** 按模式删除缓存 */
  async delPattern(pattern: string): Promise<void> {
    try {
      if (this.available && this.redis) {
        const keys = await this.redis.keys(pattern);
        if (keys.length > 0) {
          await this.redis.del(...keys);
        }
      }
    } catch { /* ignore */ }

    // 内存降级：简单前缀匹配
    const prefix = pattern.replace('*', '');
    for (const key of this.fallback.keys()) {
      if (key.startsWith(prefix)) {
        this.fallback.delete(key);
      }
    }
  }

  /** 分布式锁（简单实现） */
  async lock(key: string, ttlSeconds = 10): Promise<boolean> {
    try {
      if (this.available && this.redis) {
        const result = await this.redis.set(`lock:${key}`, '1', 'EX', ttlSeconds, 'NX');
        return result === 'OK';
      }
    } catch { /* fallback */ }

    // 内存降级：简单锁
    const lockKey = `lock:${key}`;
    const existing = this.fallback.get(lockKey);
    if (existing && existing.expiresAt > Date.now()) return false;
    this.fallback.set(lockKey, {
      value: '1',
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    return true;
  }

  /** 释放锁 */
  async unlock(key: string): Promise<void> {
    await this.del(`lock:${key}`);
  }
}
