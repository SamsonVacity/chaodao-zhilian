/**
 * OpenClaw 配置服务
 *
 * 功能：从 OpenClaw 配置文件读取 Gateway Token
 * 不依赖数据库，直接读取 ~/.openclaw/openclaw.json
 */
import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class OpenclawService {
  private configPath: string;

  constructor() {
    // 配置文件路径：通过环境变量或默认路径
    const home = process.env.HOME || '/home/samson';
    this.configPath = process.env.OPENCLAW_CONFIG || path.join(home, '.openclaw', 'openclaw.json');
  }

  /** 从配置文件读取 Gateway Token */
  async getGatewayToken(): Promise<{ token: string }> {
    try {
      const raw = fs.readFileSync(this.configPath, 'utf-8');
      const config = JSON.parse(raw);
      const token = config?.gateway?.auth?.token;
      if (!token) {
        return { token: '' };
      }
      return { token };
    } catch (err) {
      return { token: '' };
    }
  }
}
