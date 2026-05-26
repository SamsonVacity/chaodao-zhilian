import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from './api-key.entity';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class ApiKeysService {
  constructor(
    @InjectRepository(ApiKey)
    private readonly repo: Repository<ApiKey>,
  ) {}

  async create(userId: string, dto: { keyName: string; scopes?: string; rateLimit?: number; expiresAt?: Date }) {
    const rawKey = `sl_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = await bcrypt.hash(rawKey, 10);

    const key = this.repo.create({
      userId,
      keyName: dto.keyName,
      keyPrefix: rawKey.substring(0, 10),
      keyHash,
      scopes: dto.scopes || 'read',
      rateLimit: dto.rateLimit || 100,
      expiresAt: dto.expiresAt || undefined,
    });

    await this.repo.save(key);
    return { ...key, rawKey }; // 只返回一次原始密钥
  }

  async findAll(userId?: string) {
    const where: any = {};
    if (userId) where.userId = userId;
    return this.repo.find({ where, order: { createdAt: 'DESC' } });
  }

  async findOne(id: string) {
    const key = await this.repo.findOne({ where: { id } });
    if (!key) throw new NotFoundException('API 密钥不存在');
    return key;
  }

  async revoke(id: string) {
    const key = await this.findOne(id);
    key.isActive = false;
    return this.repo.save(key);
  }

  async regenerate(id: string) {
    const key = await this.findOne(id);
    const rawKey = `sl_${crypto.randomBytes(24).toString('hex')}`;
    key.keyHash = await bcrypt.hash(rawKey, 10);
    key.keyPrefix = rawKey.substring(0, 10);
    await this.repo.save(key);
    return { ...key, rawKey };
  }

  async validateApiKey(rawKey: string): Promise<ApiKey | null> {
    const prefix = rawKey.substring(0, 10);
    const keys = await this.repo.find({ where: { keyPrefix: prefix, isActive: true } });
    for (const key of keys) {
      const keyWithHash = await this.repo.findOne({ where: { id: key.id }, select: ['id', 'keyHash', 'userId', 'scopes', 'rateLimit'] });
      if (keyWithHash && await bcrypt.compare(rawKey, keyWithHash.keyHash)) {
        await this.repo.update(key.id, { lastUsedAt: new Date() });
        return key;
      }
    }
    return null;
  }

  async delete(id: string) {
    const result = await this.repo.delete(id);
    if (result.affected === 0) throw new NotFoundException('API 密钥不存在');
  }
}
