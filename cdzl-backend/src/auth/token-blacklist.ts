/**
 * Token 黑名单 — 登出时将 token 加入黑名单
 * 文件存储，服务重启后保留
 */
import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

const BLACKLIST_FILE = process.env.TOKEN_BLACKLIST_FILE || '/data/token-blacklist.json';

@Injectable()
export class TokenBlacklist implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TokenBlacklist.name);
  private blacklist = new Set<string>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  onModuleInit() {
    this.loadFromFile();
    this.cleanupTimer = setInterval(() => this.cleanup(), 60 * 60 * 1000);
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  add(token: string): void {
    this.blacklist.add(token);
    this.saveToFile();
  }

  isBlacklisted(token: string): boolean {
    return this.blacklist.has(token);
  }

  private loadFromFile(): void {
    try {
      if (fs.existsSync(BLACKLIST_FILE)) {
        const data = JSON.parse(fs.readFileSync(BLACKLIST_FILE, 'utf-8'));
        if (Array.isArray(data)) {
          this.blacklist = new Set(data);
          this.logger.log(`Token 黑名单已加载，共 ${this.blacklist.size} 个`);
        }
      }
    } catch (e) {
      this.logger.warn(`加载 Token 黑名单失败: ${e}`);
    }
  }

  private saveToFile(): void {
    try {
      const dir = path.dirname(BLACKLIST_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(BLACKLIST_FILE, JSON.stringify(Array.from(this.blacklist)));
    } catch (e) {
      this.logger.error(`保存 Token 黑名单失败: ${e}`);
    }
  }

  private cleanup(): void {
    if (this.blacklist.size > 10000) {
      const arr = Array.from(this.blacklist);
      this.blacklist.clear();
      arr.slice(Math.floor(arr.length / 2)).forEach(t => this.blacklist.add(t));
      this.saveToFile();
      this.logger.log(`Token 黑名单清理，剩余 ${this.blacklist.size} 个`);
    }
  }
}
