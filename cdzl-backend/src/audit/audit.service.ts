/**
 * 操作审计服务
 *
 * 功能：操作日志记录、分页查询、统计聚合
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { AuditGateway } from './gateways/audit.gateway';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog) private repo: Repository<AuditLog>,
    private auditGateway: AuditGateway,
  ) {}

  /** 记录操作日志 */
  async log(data: Partial<AuditLog>) {
    const log = await this.repo.save(this.repo.create(data));
    // 广播新日志给所有连接的客户端
    this.auditGateway.broadcastNewLog(log);
    return log;
  }

  /** 分页查询操作日志（支持按用户、操作类型、资源类型、日期范围、来源筛选） */
  async findAll(query: {
    page?: number;
    limit?: number;
    userId?: string;
    action?: string;
    resource?: string;
    startDate?: string;
    endDate?: string;
    source?: string;
  }) {
    const { page = 1, limit = 50, userId, action, resource, startDate, endDate, source } = query;
    const qb = this.repo.createQueryBuilder('log').leftJoinAndSelect('log.user', 'user');
    if (userId) qb.andWhere('log.userId = :userId', { userId });
    if (action) qb.andWhere('log.action = :action', { action });
    if (resource) qb.andWhere('log.resource = :resource', { resource });
    if (source) qb.andWhere('log.source = :source', { source });
    if (startDate) qb.andWhere('log.createdAt >= :startDate', { startDate });
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      qb.andWhere('log.createdAt <= :endDate', { endDate: end });
    }
    qb.orderBy('log.createdAt', 'DESC').skip((page - 1) * limit).take(limit);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  /** 统计聚合：按操作类型、资源类型、来源、用户、日期统计 */
  async getStats(query: {
    startDate?: string;
    endDate?: string;
    userId?: string;
  }) {
    const { startDate, endDate, userId } = query;
    const qb = this.repo.createQueryBuilder('log');

    if (startDate) qb.andWhere('log.createdAt >= :startDate', { startDate });
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      qb.andWhere('log.createdAt <= :endDate', { endDate: end });
    }
    if (userId) qb.andWhere('log.userId = :userId', { userId });

    // 按操作类型统计
    const byAction = await qb
      .select('log.action', 'action')
      .addSelect('COUNT(*)', 'count')
      .groupBy('log.action')
      .getRawMany();

    // 按资源类型统计
    const resourceQb = this.repo.createQueryBuilder('log')
      .select('log.resource', 'resource')
      .addSelect('COUNT(*)', 'count');
    if (startDate) resourceQb.andWhere('log.createdAt >= :startDate', { startDate });
    if (endDate) resourceQb.andWhere('log.createdAt <= :endDate', { endDate: endDate ? new Date(new Date(endDate).setHours(23, 59, 59, 999)) : undefined });
    if (userId) resourceQb.andWhere('log.userId = :userId', { userId });
    const byResource = await resourceQb.groupBy('log.resource').getRawMany();

    // 按来源统计
    const sourceQb = this.repo.createQueryBuilder('log')
      .select('log.source', 'source')
      .addSelect('COUNT(*)', 'count');
    if (startDate) sourceQb.andWhere('log.createdAt >= :startDate', { startDate });
    if (endDate) sourceQb.andWhere('log.createdAt <= :endDate', { endDate: endDate ? new Date(new Date(endDate).setHours(23, 59, 59, 999)) : undefined });
    if (userId) sourceQb.andWhere('log.userId = :userId', { userId });
    const bySource = await sourceQb.groupBy('log.source').getRawMany();

    // 按用户统计（Top 10）
    const userQb = this.repo.createQueryBuilder('log')
      .leftJoin('log.user', 'user')
      .select('COALESCE(user.nickname, user.username, \'系统\')', 'username')
      .addSelect('COUNT(*)', 'count');
    if (startDate) userQb.andWhere('log.createdAt >= :startDate', { startDate });
    if (endDate) userQb.andWhere('log.createdAt <= :endDate', { endDate: endDate ? new Date(new Date(endDate).setHours(23, 59, 59, 999)) : undefined });
    if (userId) userQb.andWhere('log.userId = :userId', { userId });
    const byUser = await userQb
      .groupBy('user.id')
      .addGroupBy('user.nickname')
      .addGroupBy('user.username')
      .orderBy('count', 'DESC')
      .limit(10)
      .getRawMany();

    // 按日期统计（最近 30 天）
    const dateQb = this.repo.createQueryBuilder('log')
      .select("TO_CHAR(log.createdAt, 'YYYY-MM-DD')", 'date')
      .addSelect('COUNT(*)', 'count');
    if (startDate) dateQb.andWhere('log.createdAt >= :startDate', { startDate });
    else dateQb.andWhere("log.createdAt >= NOW() - INTERVAL '30 days'");
    if (endDate) dateQb.andWhere('log.createdAt <= :endDate', { endDate: new Date(new Date(endDate).setHours(23, 59, 59, 999)) });
    if (userId) dateQb.andWhere('log.userId = :userId', { userId });
    const byDate = await dateQb
      .groupBy("TO_CHAR(log.createdAt, 'YYYY-MM-DD')")
      .orderBy("TO_CHAR(log.createdAt, 'YYYY-MM-DD')", 'ASC')
      .getRawMany();

    // 总数
    const total = await qb.getCount();

    return {
      total,
      byAction: byAction.map(r => ({ action: r.action, count: parseInt(r.count) })),
      byResource: byResource.map(r => ({ resource: r.resource, count: parseInt(r.count) })),
      bySource: bySource.map(r => ({ source: r.source || 'unknown', count: parseInt(r.count) })),
      byUser: byUser.map(r => ({ username: r.username, count: parseInt(r.count) })),
      byDate: byDate.map(r => ({ date: r.date, count: parseInt(r.count) })),
    };
  }
}
