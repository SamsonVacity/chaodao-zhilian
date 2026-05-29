/**
 * OpenClaw 配置服务
 *
 * 功能：读取 OpenClaw Gateway 配置
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemConfig } from './openclaw-config.entity';

@Injectable()
export class OpenclawService {
  constructor(@InjectRepository(SystemConfig) private repo: Repository<SystemConfig>) {}

  /** 根据 key 获取配置值 */
  async getValue(key: string): Promise<string> {
    const config = await this.repo.findOne({ where: { key } });
    if (!config) throw new NotFoundException(`配置项 ${key} 不存在`);
    return config.value;
  }

  /** 获取 Gateway Token */
  async getGatewayToken(): Promise<{ token: string }> {
    const token = await this.getValue('gateway_token');
    return { token };
  }
}
