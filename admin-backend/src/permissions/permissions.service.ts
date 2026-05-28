import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServicePermission } from './entities/service-permission.entity';

@Injectable()
export class PermissionsService {
  constructor(@InjectRepository(ServicePermission) private repo: Repository<ServicePermission>) {}

  async findAll(query: { userId?: string; serviceId?: string }) {
    const where: any = {};
    if (query.userId) where.userId = query.userId;
    if (query.serviceId) where.serviceId = query.serviceId;
    return this.repo.find({ where, relations: ['user', 'service'] });
  }

  async check(userId: string, serviceId: string) {
    const p = await this.repo.findOne({ where: { userId, serviceId } });
    return { hasAccess: !!p, level: p?.level || null };
  }

  async upsert(userId: string, serviceId: string, level: string, grantedBy?: string) {
    let p = await this.repo.findOne({ where: { userId, serviceId } });
    if (p) { p.level = level as any; p.grantedBy = grantedBy; }
    else { p = this.repo.create({ userId, serviceId, level: level as any, grantedBy }); }
    return this.repo.save(p);
  }

  async batchUpsert(items: Array<{ userId: string; serviceId: string; level: string }>, grantedBy?: string) {
    const results = [];
    for (const item of items) results.push(await this.upsert(item.userId, item.serviceId, item.level, grantedBy));
    return results;
  }

  async remove(id: string) { await this.repo.delete(id); return { deleted: true }; }
  async revoke(userId: string, serviceId: string) { await this.repo.delete({ userId, serviceId }); return { revoked: true }; }
}
