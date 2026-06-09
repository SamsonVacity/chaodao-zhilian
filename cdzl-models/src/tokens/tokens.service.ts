import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Token } from './token.entity';
import { CreateTokenDto, UpdateTokenDto } from './dto/token.dto';

@Injectable()
export class TokensService {
  private readonly logger = new Logger(TokensService.name);

  constructor(
    @InjectRepository(Token)
    private readonly tokenRepo: Repository<Token>,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number; query?: string }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 100);
    const qb = this.tokenRepo.createQueryBuilder('token');
    if (params?.query) {
      qb.andWhere('token.name LIKE :q', { q: `%${params.query}%` });
    }
    qb.orderBy('token.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async findOne(id: number): Promise<Token> {
    const token = await this.tokenRepo.findOne({ where: { id } });
    if (!token) throw new NotFoundException(`令牌 #${id} 不存在`);
    return token;
  }

  async findByKey(key: string): Promise<Token | null> {
    return this.tokenRepo.findOne({ where: { key } });
  }

  async create(dto: CreateTokenDto): Promise<Token> {
    const key = `sk-${uuidv4().replace(/-/g, '')}`;
    const token = this.tokenRepo.create({
      name: dto.name,
      key,
      quota: dto.quota,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
    });
    const saved = await this.tokenRepo.save(token);
    this.logger.log(`创建令牌: ${saved.name} (ID: ${saved.id})`);
    return saved;
  }

  async update(id: number, dto: UpdateTokenDto): Promise<Token> {
    const token = await this.findOne(id);
    if (dto.name !== undefined) token.name = dto.name;
    if (dto.status !== undefined) token.status = dto.status;
    if (dto.quota !== undefined) token.quota = dto.quota;
    if (dto.expiresAt !== undefined) token.expiresAt = new Date(dto.expiresAt);
    const saved = await this.tokenRepo.save(token);
    this.logger.log(`更新令牌: ${saved.name} (ID: ${saved.id})`);
    return saved;
  }

  async remove(id: number): Promise<void> {
    const token = await this.findOne(id);
    await this.tokenRepo.remove(token);
    this.logger.log(`删除令牌: ${token.name} (ID: ${id})`);
  }

  async revoke(id: number): Promise<Token> {
    const token = await this.findOne(id);
    token.status = 0;
    const saved = await this.tokenRepo.save(token);
    this.logger.log(`撤销令牌: ${saved.name} (ID: ${saved.id})`);
    return saved;
  }

  async incrementUsage(id: number, quota: number): Promise<void> {
    await this.tokenRepo.increment({ id }, 'usedQuota', quota);
    await this.tokenRepo.update(id, { lastUsedAt: new Date() });
  }
}
