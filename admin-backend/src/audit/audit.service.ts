/**
 * 操作审计服务
 *
 * 功能：操作日志记录、分页查询
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private repo: Repository<AuditLog>) {}

  /** 记录操作日志 */
  async log(data: Partial<AuditLog>) { return this.repo.save(this.repo.create(data)); }

  /** 分页查询操作日志（支持按用户、操作类型、资源类型筛选） */
  async findAll(query: { page?: number; limit?: number; userId?: string; action?: string; resource?: string }) {
    const { page = 1, limit = 50, userId, action, resource } = query;
    const qb = this.repo.createQueryBuilder('log').leftJoinAndSelect('log.user', 'user');
    if (userId) qb.andWhere('log.userId = :userId', { userId });
    if (action) qb.andWhere('log.action = :action', { action });
    if (resource) qb.andWhere('log.resource = :resource', { resource });
    qb.orderBy('log.createdAt', 'DESC').skip((page - 1) * limit).take(limit);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }
}
