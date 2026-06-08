/**
 * 登录限流器 — 数据库持久化
 * 5 次失败 → 锁定 15 分钟
 *
 * 使用 PostgreSQL 存储，容器重启不丢失状态
 */
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const MAX_ATTEMPTS = 5;
const LOCK_DURATION = 15 * 60 * 1000;

interface AttemptRecord {
  ip: string;
  count: number;
  lockedUntil: number;
  updatedAt: string;
}

@Injectable()
export class LoginRateLimiter {
  private readonly logger = new Logger(LoginRateLimiter.name);

  constructor(@InjectDataSource() private ds: DataSource) {}

  private async ensureTable() {
    await this.ds.query(`
      CREATE TABLE IF NOT EXISTS login_attempts (
        ip VARCHAR(45) PRIMARY KEY,
        count INT NOT NULL DEFAULT 0,
        locked_until BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
  }

  private async getRecord(ip: string): Promise<AttemptRecord | null> {
    await this.ensureTable();
    const rows = await this.ds.query(
      'SELECT ip, count, locked_until as "lockedUntil", updated_at as "updatedAt" FROM login_attempts WHERE ip = $1',
      [ip],
    );
    return rows[0] || null;
  }

  async isLocked(ip: string): Promise<boolean> {
    const record = await this.getRecord(ip);
    if (!record) return false;
    if (Number(record.lockedUntil) > Date.now()) return true;
    await this.ds.query('DELETE FROM login_attempts WHERE ip = $1', [ip]);
    return false;
  }

  async recordFailure(ip: string): Promise<void> {
    await this.ensureTable();
    const record = await this.getRecord(ip);
    const count = (record?.count || 0) + 1;
    const lockedUntil = count >= MAX_ATTEMPTS ? Date.now() + LOCK_DURATION : 0;

    await this.ds.query(
      `INSERT INTO login_attempts (ip, count, locked_until, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (ip) DO UPDATE SET count = $2, locked_until = $3, updated_at = NOW()`,
      [ip, count, lockedUntil],
    );

    if (count >= MAX_ATTEMPTS) {
      this.logger.warn(`IP ${ip} 登录失败 ${count} 次，锁定 15 分钟`);
    }
  }

  async recordSuccess(ip: string): Promise<void> {
    await this.ds.query('DELETE FROM login_attempts WHERE ip = $1', [ip]);
  }

  async getLockRemaining(ip: string): Promise<number> {
    const record = await this.getRecord(ip);
    if (!record || Number(record.lockedUntil) <= Date.now()) return 0;
    return Math.ceil((Number(record.lockedUntil) - Date.now()) / 1000);
  }

  async getFailureCount(ip: string): Promise<number> {
    const record = await this.getRecord(ip);
    return record?.count || 0;
  }
}
