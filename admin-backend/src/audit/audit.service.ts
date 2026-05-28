import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private repo: Repository<AuditLog>) {}

  async log(data: Partial<AuditLog>) { return this.repo.save(this.repo.create(data)); }

  async findAll(query: { page?: number; limit?: number; userId?: string; action?: string; resource?: string }) {
    const { page = 1, limit = 50, userId, action, resource } = query;
    const qb = this.repo.createQueryBuilder('log').leftJoinAndSelect('log.user', 'user');
    if (userId) qb.andWhere('log.userId = :userId', { userId });
    if (action) qb.andWhere('log.action = :action', { action });
    if (resource) qb.andWhere('log.resource = :resource', { resource });
    qb.orderBy('log.createdAt', 'DESC').skip((page - 1) * limit).take(limit);
    const [items, total] = await qb.getManyAndCount();
    return { items, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }
}
