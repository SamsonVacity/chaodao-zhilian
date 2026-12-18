/**
 * Token blacklist persisted on disk. Only token hashes are stored so the file
 * cannot be used as a source of bearer credentials if it is exposed.
 */
import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const BLACKLIST_FILE = process.env.TOKEN_BLACKLIST_FILE || '/data/token-blacklist.json';
const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60;

interface RevokedToken {
  kind: 'token';
  hash: string;
  expiresAt: number;
  revokedAt: number;
  familyHash?: string;
}

interface RevokedFamily {
  kind: 'family';
  hash: string;
  expiresAt: number;
  revokedAt: number;
}

@Injectable()
export class TokenBlacklist implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TokenBlacklist.name);
  private blacklist = new Map<string, Omit<RevokedToken, 'kind' | 'hash'>>();
  private revokedFamilies = new Map<string, Omit<RevokedFamily, 'kind' | 'hash'>>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  onModuleInit() {
    this.loadFromFile();
    this.cleanup();
    this.cleanupTimer = setInterval(() => this.cleanup(), 60 * 60 * 1000);
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  add(token: string, familyId?: string): void {
    const expiresAt = this.getTokenExpiry(token);
    if (expiresAt <= this.now()) return;

    this.blacklist.set(this.hash(token), {
      expiresAt,
      revokedAt: this.now(),
      ...(familyId ? { familyHash: this.hash(familyId) } : {}),
    });
    this.saveToFile();
  }

  isBlacklisted(token: string): boolean {
    const hash = this.hash(token);
    const record = this.blacklist.get(hash);
    if (!record) return false;
    if (record.expiresAt > this.now()) return true;

    this.blacklist.delete(hash);
    this.saveToFile();
    return false;
  }

  wasRecentlyBlacklisted(token: string, graceSeconds = 10): boolean {
    const record = this.blacklist.get(this.hash(token));
    return Boolean(record && this.now() - record.revokedAt <= graceSeconds);
  }

  isFamilyRevoked(familyId: string): boolean {
    const hash = this.hash(familyId);
    const record = this.revokedFamilies.get(hash);
    if (!record) return false;
    if (record.expiresAt > this.now()) return true;

    this.revokedFamilies.delete(hash);
    this.saveToFile();
    return false;
  }

  revokeFamily(familyId: string, expiresAt = this.now() + DEFAULT_TTL_SECONDS): void {
    this.revokeFamilyHash(this.hash(familyId), expiresAt);
  }

  revokeFamilyForToken(token: string, fallbackFamilyId?: string): void {
    const tokenRecord = this.blacklist.get(this.hash(token));
    const familyHash = tokenRecord?.familyHash || (fallbackFamilyId ? this.hash(fallbackFamilyId) : undefined);
    if (familyHash) this.revokeFamilyHash(familyHash, this.now() + DEFAULT_TTL_SECONDS);
  }

  private revokeFamilyHash(hash: string, expiresAt: number): void {
    this.revokedFamilies.set(hash, { expiresAt, revokedAt: this.now() });
    this.saveToFile();
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private now(): number {
    return Math.floor(Date.now() / 1000);
  }

  private getTokenExpiry(token: string): number {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
      if (Number.isFinite(payload.exp)) return Math.floor(payload.exp);
    } catch {
      // Legacy or malformed tokens get a bounded lifetime in the blacklist.
    }
    return this.now() + DEFAULT_TTL_SECONDS;
  }

  private loadFromFile(): void {
    try {
      if (!fs.existsSync(BLACKLIST_FILE)) return;

      const data: unknown = JSON.parse(fs.readFileSync(BLACKLIST_FILE, 'utf-8'));
      if (!Array.isArray(data)) return;

      const now = this.now();
      for (const entry of data) {
        if (typeof entry === 'string') {
          // Migrate the legacy format, which stored complete JWTs in plaintext.
          const expiresAt = this.getTokenExpiry(entry);
          if (expiresAt > now) {
            this.blacklist.set(this.hash(entry), { expiresAt, revokedAt: now });
          }
          continue;
        }

        const record = entry as {
          kind?: string;
          hash?: unknown;
          expiresAt?: unknown;
          revokedAt?: unknown;
          familyHash?: unknown;
        };
        const expiresAt = typeof record.expiresAt === 'number' ? record.expiresAt : NaN;
        const revokedAt = typeof record.revokedAt === 'number' ? record.revokedAt : now;
        if (typeof record.hash !== 'string' || !Number.isFinite(expiresAt) || expiresAt <= now) continue;

        if (record.kind === 'family') {
          this.revokedFamilies.set(record.hash, {
            expiresAt: Math.floor(expiresAt),
            revokedAt: Math.floor(revokedAt),
          });
        } else {
          this.blacklist.set(record.hash, {
            expiresAt: Math.floor(expiresAt),
            revokedAt: Math.floor(revokedAt),
            ...(typeof record.familyHash === 'string' ? { familyHash: record.familyHash } : {}),
          });
        }
      }

      this.logger.log(`Token 黑名单已加载，共 ${this.blacklist.size} 个`);
      this.saveToFile();
    } catch (e) {
      this.logger.warn(`加载 Token 黑名单失败: ${e}`);
    }
  }

  private saveToFile(): void {
    const tempFile = `${BLACKLIST_FILE}.tmp-${process.pid}`;
    try {
      const dir = path.dirname(BLACKLIST_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

      const records: Array<RevokedToken | RevokedFamily> = [
        ...Array.from(this.blacklist, ([hash, record]) => ({ kind: 'token' as const, hash, ...record })),
        ...Array.from(this.revokedFamilies, ([hash, record]) => ({ kind: 'family' as const, hash, ...record })),
      ];
      fs.writeFileSync(tempFile, JSON.stringify(records), { mode: 0o600 });
      fs.renameSync(tempFile, BLACKLIST_FILE);
      fs.chmodSync(BLACKLIST_FILE, 0o600);
    } catch (e) {
      this.logger.error(`保存 Token 黑名单失败: ${e}`);
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // Keep the original blacklist file when cleanup of the temporary file fails.
      }
    }
  }

  private cleanup(): void {
    const now = this.now();
    let changed = false;
    for (const [hash, record] of this.blacklist) {
      if (record.expiresAt <= now) {
        this.blacklist.delete(hash);
        changed = true;
      }
    }
    for (const [hash, record] of this.revokedFamilies) {
      if (record.expiresAt <= now) {
        this.revokedFamilies.delete(hash);
        changed = true;
      }
    }
    if (changed) this.saveToFile();
  }
}
