import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Cron } from '@nestjs/schedule';
import { Token, TokenStatus } from './token.entity';
import { CreateTokenDto, UpdateTokenDto } from './dto/token.dto';
import { TokenEventBus } from './token-event-bus.service';
import { TokenRevokedPayload } from './token-events';

@Injectable()
export class TokensService {
  private readonly logger = new Logger(TokensService.name);

  constructor(
    @InjectRepository(Token)
    private readonly tokenRepo: Repository<Token>,
    private readonly eventBus: TokenEventBus,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number; query?: string; linkedUserId?: string }) {
    const page = params?.page || 1;
    const pageSize = params?.pageSize || 20;
    const qb = this.tokenRepo.createQueryBuilder('token');
    if (params?.query) {
      qb.andWhere('token.name LIKE :q OR token.key LIKE :q', { q: `%${params.query}%` });
    }
    if (params?.linkedUserId) {
      qb.andWhere('token.linkedUserId = :linkedUserId', { linkedUserId: params.linkedUserId });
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
      userId: dto.userId,
      linkedUserId: dto.linkedUserId || null,
      linkedUserRole: dto.linkedUserRole || null,
      unlimitedQuota: dto.unlimitedQuota ?? true,
      remainQuota: dto.remainQuota ?? 0,
      expiredTime: dto.expiredTime ?? -1,
      models: dto.models || null,
      modelName: dto.modelName || null,
      subnet: dto.subnet || null,
      remark: dto.remark || null,
      rpmLimit: dto.rpmLimit ?? 0,
      tpmLimit: dto.tpmLimit ?? 0,
      routingStrategy: dto.routingStrategy ?? 'weighted-random' as any,
      status: TokenStatus.ENABLED,
    } as Token);
    const saved = await this.tokenRepo.save(token as Token);
    this.logger.log(`创建令牌: ${saved.name} (ID: ${saved.id}, key: ${key.substring(0, 10)}...)`);
    return saved as Token;
  }

  async update(id: number, dto: UpdateTokenDto): Promise<Token> {
    const token = await this.findOne(id);
    if (dto.name !== undefined) token.name = dto.name;
    if (dto.status !== undefined) token.status = dto.status;
    if (dto.unlimitedQuota !== undefined) token.unlimitedQuota = dto.unlimitedQuota;
    if (dto.remainQuota !== undefined) token.remainQuota = dto.remainQuota;
    if (dto.expiredTime !== undefined) token.expiredTime = dto.expiredTime;
    if (dto.models !== undefined) token.models = dto.models;
    if (dto.modelName !== undefined) token.modelName = dto.modelName;
    if (dto.subnet !== undefined) token.subnet = dto.subnet;
    if (dto.remark !== undefined) token.remark = dto.remark;
    if (dto.dailyQuota !== undefined) token.dailyQuota = dto.dailyQuota;
    if (dto.monthlyQuota !== undefined) token.monthlyQuota = dto.monthlyQuota;
    if (dto.rpmLimit !== undefined) token.rpmLimit = dto.rpmLimit;
    if (dto.tpmLimit !== undefined) token.tpmLimit = dto.tpmLimit;
    if (dto.routingStrategy !== undefined) token.routingStrategy = dto.routingStrategy as any;
    if (dto.linkedUserId !== undefined) token.linkedUserId = dto.linkedUserId;
    if (dto.linkedUserRole !== undefined) token.linkedUserRole = dto.linkedUserRole;
    const saved = await this.tokenRepo.save(token);
    this.logger.log(`更新令牌: ${saved.name} (ID: ${saved.id})`);
    return saved;
  }

  async remove(id: number): Promise<void> {
    const token = await this.findOne(id);
    await this.tokenRepo.remove(token);
    this.logger.log(`删除令牌: ${token.name} (ID: ${id})`);
    // 令牌没了，下游应用还在用它就是安全漏洞 —— 通知 Grants 清理
    this.eventBus.emitRevoked({
      tokenId: token.id,
      tokenName: token.name,
      deleted: true,
    } as TokenRevokedPayload);
  }

  async revoke(id: number): Promise<Token> {
    const token = await this.findOne(id);
    token.status = TokenStatus.DISABLED;
    const saved = await this.tokenRepo.save(token);
    this.logger.log(`撤销令牌: ${saved.name} (ID: ${saved.id})`);
    // 令牌禁用后下游必须同步失效，否则等于没禁
    this.eventBus.emitRevoked({
      tokenId: saved.id,
      tokenName: saved.name,
      deleted: false,
    } as TokenRevokedPayload);
    return saved;
  }

  async incrementUsage(id: number, quota: number): Promise<void> {
    if (!Number.isFinite(quota) || quota <= 0) return;
    const result = await this.tokenRepo
      .createQueryBuilder()
      .update(Token)
      .set({
        usedQuota: () => 'usedQuota + :quota',
        remainQuota: () => 'remainQuota - :quota',
        dailyUsed: () => 'dailyUsed + :quota',
        monthlyUsed: () => 'monthlyUsed + :quota',
        lastUsedAt: () => 'NOW()',
      })
      .setParameter('quota', quota)
      .where('id = :id', { id })
      .andWhere('status = :enabled', { enabled: TokenStatus.ENABLED })
      .andWhere('(unlimitedQuota = TRUE OR (remainQuota >= :quota AND (dailyQuota = 0 OR dailyUsed + :quota <= dailyQuota) AND (monthlyQuota = 0 OR monthlyUsed + :quota <= monthlyQuota)))')
      .execute();
    if (!result.affected) throw new Error('令牌额度不足或已被禁用');
  }

  /** 获取配额汇总 - 使用 SQL 聚合避免全量加载 */
  async getQuotaSummary(linkedUserId?: string): Promise<{
    totalRemain: number;
    totalUsed: number;
    totalDailyUsed: number;
    totalMonthlyUsed: number;
    maxQuota: number;
    unlimitedQuota: boolean;
  }> {
    const qb = this.tokenRepo.createQueryBuilder('token');
    if (linkedUserId) {
      qb.where('token.linkedUserId = :linkedUserId', { linkedUserId });
    }
    const result = await qb
      .select([
        'COALESCE(SUM(token.remainQuota), 0) as "totalRemain"',
        'COALESCE(SUM(token.usedQuota), 0) as "totalUsed"',
        'COALESCE(SUM(token.dailyUsed), 0) as "totalDailyUsed"',
        'COALESCE(SUM(token.monthlyUsed), 0) as "totalMonthlyUsed"',
        'BOOL_OR(token.unlimitedQuota) as "unlimitedQuota"',
        'COALESCE(SUM(token.maxQuota), 0) as "maxQuota"',
      ])
      .getRawOne();
    return {
      totalRemain: Number(result?.totalRemain) || 0,
      totalUsed: Number(result?.totalUsed) || 0,
      totalDailyUsed: Number(result?.totalDailyUsed) || 0,
      totalMonthlyUsed: Number(result?.totalMonthlyUsed) || 0,
      unlimitedQuota: result?.unlimitedQuota || false,
      maxQuota: Number(result?.maxQuota) || 0,
    };
  }

  /** 原子充值 - 避免竞态条件 */
  async recharge(id: number, amount: number): Promise<Token> {
    await this.tokenRepo
      .createQueryBuilder()
      .update(Token)
      .set({
        remainQuota: () => 'remainQuota + :amount',
        unlimitedQuota: () => 'FALSE',
        status: () => 'CASE WHEN status = 4 THEN 1 ELSE status END',
      })
      .setParameter('amount', amount)
      .where('id = :id', { id })
      .execute();
    return this.findOne(id);
  }

  /** 检查令牌配额是否充足 */
  async checkQuota(token: Token): Promise<{ ok: boolean; reason?: string }> {
    if (token.unlimitedQuota) return { ok: true };
    if (token.remainQuota <= 0) return { ok: false, reason: '总额度已用尽' };
    if (token.dailyQuota > 0 && token.dailyUsed >= token.dailyQuota) return { ok: false, reason: '今日配额已用尽' };
    if (token.monthlyQuota > 0 && token.monthlyUsed >= token.monthlyQuota) return { ok: false, reason: '本月配额已用尽' };
    return { ok: true };
  }

  /** 每日 00:05 重置每日配额 */
  @Cron('5 0 * * *')
  async resetDailyQuota() {
    const today = new Date().toISOString().slice(0, 10);
    const result = await this.tokenRepo.createQueryBuilder()
      .update(Token)
      .set({ dailyUsed: 0, lastDailyReset: today })
      .where('dailyQuota > 0')
      .andWhere('lastDailyReset IS NULL OR lastDailyReset < :today', { today })
      .execute();
    this.logger.log(`每日配额重置完成: ${result.affected} 个令牌`);
  }

  /** 每月 1 日 00:10 重置每月配额 */
  @Cron('10 0 1 * *')
  async resetMonthlyQuota() {
    const month = new Date().toISOString().slice(0, 7);
    const result = await this.tokenRepo.createQueryBuilder()
      .update(Token)
      .set({ monthlyUsed: 0, lastMonthlyReset: month })
      .where('monthlyQuota > 0')
      .andWhere('lastMonthlyReset IS NULL OR lastMonthlyReset < :month', { month })
      .execute();
    this.logger.log(`每月配额重置完成: ${result.affected} 个令牌`);
  }
}
