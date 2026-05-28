/**
 * 权限管理服务
 *
 * 功能：权限查询、设置、批量操作、撤销
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServicePermission } from './entities/service-permission.entity';

@Injectable()
export class PermissionsService {
  constructor(@InjectRepository(ServicePermission) private repo: Repository<ServicePermission>) {}

  /** 查询权限列表（可按用户、服务筛选） */
  async findAll(query: { userId?: string; serviceId?: string }) {
    const where: any = {};
    if (query.userId) where.userId = query.userId;
    if (query.serviceId) where.serviceId = query.serviceId;
    return this.repo.find({ where, relations: ['user', 'service'] });
  }

  /** 检查用户对指定服务是否有权限 */
  async check(userId: string, serviceId: string) {
    const p = await this.repo.findOne({ where: { userId, serviceId } });
    return { hasAccess: !!p, level: p?.level || null };
  }

  /** 设置权限（已存在则更新，不存在则创建） */
  async upsert(userId: string, serviceId: string, level: string, grantedBy?: string) {
    let p = await this.repo.findOne({ where: { userId, serviceId } });
    if (p) { p.level = level as any; p.grantedBy = grantedBy; }
    else { p = this.repo.create({ userId, serviceId, level: level as any, grantedBy }); }
    return this.repo.save(p);
  }

  /** 批量设置权限 */
  async batchUpsert(items: Array<{ userId: string; serviceId: string; level: string }>, grantedBy?: string) {
    const results = [];
    for (const item of items) results.push(await this.upsert(item.userId, item.serviceId, item.level, grantedBy));
    return results;
  }

  /** 删除权限记录 */
  async remove(id: string) { await this.repo.delete(id); return { deleted: true }; }

  /** 撤销用户对指定服务的权限 */
  async revoke(userId: string, serviceId: string) { await this.repo.delete({ userId, serviceId }); return { revoked: true }; }
}
