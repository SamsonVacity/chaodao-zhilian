/**
 * 通知服务
 *
 * 职责：
 *  1. 落库 + 实时推送（socket.io 房间 user:<userId>）
 *  2. 查询/已读/删除（全部限定在本人名下，越权读不到别人的通知）
 *  3. 幂等去重：同一事件重复推送时按 dedupeKey 拦下
 *  4. 定期清理 30 天前的已读通知，防止表无限膨胀
 *
 * 通知的产生方是各业务模块（目前：drama 拆解任务经 sidecar 回调
 * /notifications/internal 落进来），本服务只认「事件」，不认识业务。
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Notification } from './notification.entity';
import { NotificationGateway } from './notification.gateway';

export interface CreateNotificationInput {
  userId: string;
  category?: string;
  type: string;
  level?: string;
  title: string;
  body?: string | null;
  link?: string | null;
  meta?: Record<string, any> | null;
  dedupeKey?: string | null;
}

/** 已读通知保留天数，超期自动清理 */
const READ_RETENTION_DAYS = 30;
/** 清理任务间隔（小时） */
const CLEANUP_INTERVAL_HOURS = 6;

@Injectable()
export class NotificationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationService.name);
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    private readonly gateway: NotificationGateway,
  ) {}

  onModuleInit() {
    // 启动即清一次，之后定时清
    this.cleanup().catch(() => {});
    this.cleanupTimer = setInterval(
      () => { this.cleanup().catch(() => {}); },
      CLEANUP_INTERVAL_HOURS * 60 * 60 * 1000,
    );
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  /**
   * 创建一条通知并实时推送。
   * dedupeKey 已存在时视为重复事件，返回 null 而不重复落库。
   */
  async create(input: CreateNotificationInput): Promise<Notification | null> {
    const dedupeKey = input.dedupeKey?.trim() || null;
    if (dedupeKey) {
      const existing = await this.repo.findOne({
        where: { userId: input.userId, dedupeKey },
        select: { id: true },
      });
      if (existing) {
        this.logger.debug(`通知去重命中: ${dedupeKey}`);
        return null;
      }
    }

    const notification = this.repo.create({
      userId: input.userId,
      category: input.category || 'task',
      type: input.type,
      level: input.level || 'info',
      title: input.title,
      body: input.body ?? null,
      link: input.link ?? null,
      meta: input.meta ?? null,
      dedupeKey,
      readAt: null,
    });
    const saved = await this.repo.save(notification);
    this.gateway.emitToUser(input.userId, saved);
    return saved;
  }

  /** 本人的通知列表，倒序分页 */
  async list(
    userId: string,
    opts: { page?: number; pageSize?: number; unreadOnly?: boolean; category?: string } = {},
  ) {
    const page = Math.max(1, Number(opts.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(opts.pageSize) || 20));
    const where: Record<string, unknown> = { userId };
    if (opts.unreadOnly) {
      where.readAt = IsNull();
    }
    if (opts.category) where.category = opts.category;

    const [items, total] = await this.repo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { items, total, page, pageSize };
  }

  async unreadCount(userId: string): Promise<number> {
    return this.repo.count({ where: { userId, readAt: IsNull() } });
  }

  /** 标记已读；只能动自己的通知 */
  async markRead(userId: string, id: string): Promise<void> {
    const item = await this.repo.findOne({
      where: { id, userId },
      select: { id: true, readAt: true },
    });
    if (!item) throw new NotFoundException('通知不存在');
    if (!item.readAt) {
      await this.repo.update({ id, userId }, { readAt: new Date() });
    }
  }

  async markAllRead(userId: string): Promise<number> {
    const result = await this.repo
      .createQueryBuilder()
      .update(Notification)
      .set({ readAt: new Date() })
      .where('userId = :userId AND readAt IS NULL', { userId })
      .execute();
    return result.affected || 0;
  }

  /** 删除；只能删自己的 */
  async remove(userId: string, id: string): Promise<void> {
    const result = await this.repo.delete({ id, userId });
    if (!result.affected) throw new NotFoundException('通知不存在');
  }

  /** 清理超期的已读通知 */
  private async cleanup(): Promise<void> {
    const cutoff = new Date(Date.now() - READ_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const result = await this.repo
      .createQueryBuilder()
      .delete()
      .from(Notification)
      .where('readAt IS NOT NULL AND readAt < :cutoff', { cutoff })
      .execute();
    if (result.affected) {
      this.logger.log(`清理已读通知 ${result.affected} 条（${READ_RETENTION_DAYS} 天前）`);
    }
  }
}