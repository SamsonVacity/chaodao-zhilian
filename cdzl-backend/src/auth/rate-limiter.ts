/**
 * 登录限流器 — 数据库持久化，双维度计数
 *
 * 键格式：
 *   u:<ip>|<username>   单账号 + IP，5 次失败锁 15 分钟
 *   i:<ip>              单 IP 跨账号累计，20 次失败锁 30 分钟（防用户名枚举）
 *
 * 【2026-11-29 安全加固】旧实现只按 IP 计数，而真实 IP 在当时恒为
 * 127.0.0.1 或可被 X-Forwarded-For 伪造，导致两个后果：
 *   a) 任何人换假 IP 即可无限爆破；
 *   b) 正常用户输错 5 次会把全站（含管理员）一起锁死 15 分钟。
 * 现在 IP 由网关 X-Client-IP 注入，并增加账号维度。
 */
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const MAX_ACCOUNT_ATTEMPTS = 5;
const ACCOUNT_LOCK_MS = 15 * 60 * 1000;
const MAX_IP_ATTEMPTS = 20;
const IP_LOCK_MS = 30 * 60 * 1000;
/** 超过 1 小时无新失败，计数自动清零，避免历史失败长期累积 */
const DECAY_MS = 60 * 60 * 1000;

interface AttemptRecord {
  ip: string;
  count: number;
  lockedUntil: number;
  updatedAt: string | Date;
}

@Injectable()
export class LoginRateLimiter {
  private readonly logger = new Logger(LoginRateLimiter.name);

  constructor(@InjectDataSource() private ds: DataSource) {}

  private async ensureTable() {
    await this.ds.query(`
      CREATE TABLE IF NOT EXISTS login_attempts (
        ip VARCHAR(120) PRIMARY KEY,
        count INT NOT NULL DEFAULT 0,
        locked_until BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    // 旧表列宽 45，装不下 u:<ip>|<username>
    await this.ds
      .query(`ALTER TABLE login_attempts ALTER COLUMN ip TYPE VARCHAR(120)`)
      .catch(() => {});
  }

  private accountKey(ip: string, username: string): string {
    const u = String(username || '').toLowerCase().slice(0, 48);
    return `u:${ip}|${u}`;
  }

  private ipKey(ip: string): string {
    return `i:${ip}`;
  }

  private async getRecord(key: string): Promise<AttemptRecord | null> {
    await this.ensureTable();
    const rows = await this.ds.query(
      'SELECT ip, count, locked_until as "lockedUntil", updated_at as "updatedAt" FROM login_attempts WHERE ip = $1',
      [key],
    );
    return rows[0] || null;
  }

  private isLockedRecord(record: AttemptRecord | null): boolean {
    return !!record && Number(record.lockedUntil) > Date.now();
  }

  private remainingRecord(record: AttemptRecord | null): number {
    if (!this.isLockedRecord(record)) return 0;
    return Math.ceil((Number(record!.lockedUntil) - Date.now()) / 1000);
  }

  async isLocked(ip: string, username = ''): Promise<boolean> {
    const [account, byIp] = await Promise.all([
      this.getRecord(this.accountKey(ip, username)),
      this.getRecord(this.ipKey(ip)),
    ]);
    return this.isLockedRecord(account) || this.isLockedRecord(byIp);
  }

  async getLockRemaining(ip: string, username = ''): Promise<number> {
    const [account, byIp] = await Promise.all([
      this.getRecord(this.accountKey(ip, username)),
      this.getRecord(this.ipKey(ip)),
    ]);
    return Math.max(this.remainingRecord(account), this.remainingRecord(byIp));
  }

  private async bump(
    key: string,
    threshold: number,
    lockMs: number,
    label: string,
  ): Promise<void> {
    await this.ensureTable();
    const record = await this.getRecord(key);

    let count = (record?.count || 0) + 1;
    const updatedAt = record?.updatedAt ? new Date(record.updatedAt).getTime() : 0;
    if (record && Date.now() - updatedAt > DECAY_MS) count = 1;

    const lockedUntil = count >= threshold ? Date.now() + lockMs : 0;

    await this.ds.query(
      `INSERT INTO login_attempts (ip, count, locked_until, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (ip) DO UPDATE SET count = $2, locked_until = $3, updated_at = NOW()`,
      [key, count, lockedUntil],
    );

    if (count >= threshold) {
      this.logger.warn(`${label} 登录失败 ${count} 次，已锁定 ${Math.round(lockMs / 60000)} 分钟`);
    }
  }

  async recordFailure(ip: string, username = ''): Promise<void> {
    await this.bump(this.accountKey(ip, username), MAX_ACCOUNT_ATTEMPTS, ACCOUNT_LOCK_MS, `账号 ${username}@${ip}`);

    // 回环地址说明网关没能把真实 IP 传进来（443 SNI 分流导致），
    // 此时所有访客共用同一个 IP 键 —— 一旦累计到 20 次就会把全站连同管理员
    // 一起锁死 30 分钟。IP 不可信时不累计 IP 维度，只保留账号维度。
    const ipTrusted = !!ip && ip !== '127.0.0.1' && ip !== '::1' && ip !== 'unknown';
    if (ipTrusted) {
      await this.bump(this.ipKey(ip), MAX_IP_ATTEMPTS, IP_LOCK_MS, `IP ${ip}`);
    }
  }

  async recordSuccess(ip: string, username = ''): Promise<void> {
    // 成功只清账号维度；IP 维度保留，防止「有合法账号就能给爆破清零」
    await this.ds.query('DELETE FROM login_attempts WHERE ip = $1', [
      this.accountKey(ip, username),
    ]);
  }

  async getFailureCount(ip: string, username = ''): Promise<number> {
    const record = await this.getRecord(this.accountKey(ip, username));
    return record?.count || 0;
  }
}
