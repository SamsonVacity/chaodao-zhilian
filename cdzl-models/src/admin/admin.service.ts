import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { Rate } from '../rates/rate.entity';
import { Coupon } from '../coupons/coupon.entity';
import { Invite } from '../invites/invite.entity';
import { Webhook } from '../webhooks/webhook.entity';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    @InjectRepository(Channel) private readonly channelRepo: Repository<Channel>,
    @InjectRepository(Token) private readonly tokenRepo: Repository<Token>,
    @InjectRepository(Log) private readonly logRepo: Repository<Log>,
    @InjectRepository(Rate) private readonly rateRepo: Repository<Rate>,
    @InjectRepository(Coupon) private readonly couponRepo: Repository<Coupon>,
    @InjectRepository(Invite) private readonly inviteRepo: Repository<Invite>,
    @InjectRepository(Webhook) private readonly webhookRepo: Repository<Webhook>,
  ) {}

  /** 系统统计概览 */
  async getStats() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split('T')[0];

    const [
      totalChannels,
      activeChannels,
      totalTokens,
      activeTokens,
      totalModels,
      todayLogs,
      totalCoupons,
      totalInvites,
      totalWebhooks,
      activeWebhooks,
    ] = await Promise.all([
      this.channelRepo.count(),
      this.channelRepo.count({ where: { status: 1 } }),
      this.tokenRepo.count(),
      this.tokenRepo.count({ where: { status: 1 } }),
      this.rateRepo.count(),
      this.getLogCountToday(todayStr),
      this.couponRepo.count(),
      this.inviteRepo.count(),
      this.webhookRepo.count(),
      this.webhookRepo.count({ where: { enabled: true } }),
    ]);

    // 今日请求统计
    const todayStats = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(*)', 'totalRequests')
      .addSelect('SUM(CASE WHEN log.success THEN 1 ELSE 0 END)', 'successRequests')
      .addSelect('SUM(log.totalTokens)', 'totalTokens')
      .addSelect('SUM(log.cost)', 'totalCost')
      .addSelect('AVG(log.latencyMs)', 'avgLatency')
      .where('log.createdAt >= :todayStart', { todayStart: todayStr })
      .andWhere('log.createdAt < :todayEnd', { todayEnd: todayStr + 'T23:59:59.999Z' })
      .getRawOne();

    return {
      channels: { total: totalChannels, active: activeChannels },
      tokens: { total: totalTokens, active: activeTokens },
      // 语义澄清：这个数是「费率(rate)条数」，前端卡片标注的也是「模型费率」。
      // 以前字段名叫 models，容易被误读成模型数量（custom_models 计数在
      // /models/dashboard/stats 的 totalModels 里）。保留 models 兼容旧前端。
      modelRates: totalModels,
      models: totalModels,
      coupons: totalCoupons,
      invites: totalInvites,
      webhooks: { total: totalWebhooks, active: activeWebhooks },
      today: {
        requests: parseInt(todayStats?.totalRequests) || 0,
        success: parseInt(todayStats?.successRequests) || 0,
        tokens: parseInt(todayStats?.totalTokens) || 0,
        cost: parseFloat(todayStats?.totalCost) || 0,
        avgLatency: Math.round(parseFloat(todayStats?.avgLatency) || 0),
      },
    };
  }

  /** 最近日志 */
  async getLogs(params?: { page?: number; pageSize?: number; tokenId?: number; model?: string }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 50, 200);
    const qb = this.logRepo.createQueryBuilder('log');
    if (params?.tokenId) {
      qb.andWhere('log.tokenId = :tokenId', { tokenId: params.tokenId });
    }
    if (params?.model) {
      qb.andWhere('log.model LIKE :m', { m: `%${params.model}%` });
    }
    qb.orderBy('log.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  private async getLogCountToday(todayStr: string): Promise<number> {
    const result = await this.logRepo
      .createQueryBuilder('log')
      .select('COUNT(*)', 'count')
      .where('log.createdAt >= :todayStart', { todayStart: todayStr })
      .andWhere('log.createdAt < :todayEnd', { todayEnd: todayStr + 'T23:59:59.999Z' })
      .getRawOne();
    return parseInt(result?.count) || 0;
  }
}
