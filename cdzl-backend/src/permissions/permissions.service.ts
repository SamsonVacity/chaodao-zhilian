import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServicePermission, PermissionLevel } from './entities/service-permission.entity';

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(ServicePermission)
    private readonly permRepo: Repository<ServicePermission>,
  ) {}

  /** 查询权限列表（可按用户、服务筛选，支持分页） */
  async findAll(query?: { page?: number; limit?: number; userId?: string; serviceId?: string }) {
    const page = query?.page || 1;
    const limit = query?.limit || 50;
    const qb = this.permRepo.createQueryBuilder('perm')
      .leftJoinAndSelect('perm.user', 'user')
      .leftJoinAndSelect('perm.service', 'service');
    if (query?.userId) qb.andWhere('perm.userId = :userId', { userId: query.userId });
    if (query?.serviceId) qb.andWhere('perm.serviceId = :serviceId', { serviceId: query.serviceId });
    qb.orderBy('perm.createdAt', 'DESC').skip((page - 1) * limit).take(limit);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  /** 按用户查询权限 */
  async findByUser(userId: string): Promise<ServicePermission[]> {
    return this.permRepo.find({
      where: { userId },
      relations: ['service'],
      order: { createdAt: 'DESC' },
    });
  }

  /** 按服务查询权限 */
  async findByService(serviceId: string): Promise<ServicePermission[]> {
    return this.permRepo.find({
      where: { serviceId },
      relations: ['user'],
      order: { createdAt: 'DESC' },
    });
  }

  /** 查询单个权限 */
  async findOne(userId: string, serviceId: string): Promise<ServicePermission | null> {
    return this.permRepo.findOne({
      where: { userId, serviceId },
      relations: ['user', 'service'],
    });
  }

  /** 检查用户对指定服务的权限级别 */
  async check(userId: string, serviceId: string): Promise<{ hasAccess: boolean; level: PermissionLevel | null }> {
    const p = await this.permRepo.findOne({ where: { userId, serviceId } });
    return { hasAccess: !!p, level: p?.level || null };
  }

  /** 获取用户对服务的权限级别 */
  async getUserPermissionForService(userId: string, serviceId: string): Promise<PermissionLevel | null> {
    const perm = await this.permRepo.findOne({ where: { userId, serviceId } });
    return perm?.level ?? null;
  }

  /** 设置权限（已存在则更新，不存在则创建） */
  async upsert(userId: string, serviceId: string, level: PermissionLevel, grantedBy?: string): Promise<ServicePermission> {
    let p = await this.permRepo.findOne({ where: { userId, serviceId } });
    if (p) {
      p.level = level;
      if (grantedBy) p.grantedBy = grantedBy;
    } else {
      p = this.permRepo.create({ userId, serviceId, level, grantedBy });
    }
    return this.permRepo.save(p);
  }

  /** 批量设置权限（传入 userId + permissions 数组）*/
  async batchUpsert(
    userId: string,
    permissions: { serviceId: string; level: PermissionLevel }[],
    grantedBy?: string,
  ): Promise<ServicePermission[]> {
    const results: ServicePermission[] = [];
    for (const p of permissions) {
      results.push(await this.upsert(userId, p.serviceId, p.level, grantedBy));
    }
    return results;
  }

  /** 批量设置权限（传入独立 items 数组）*/
  async batchUpsertItems(
    items: { userId: string; serviceId: string; level: PermissionLevel }[],
    grantedBy?: string,
  ): Promise<ServicePermission[]> {
    const results: ServicePermission[] = [];
    for (const item of items) {
      results.push(await this.upsert(item.userId, item.serviceId, item.level, grantedBy));
    }
    return results;
  }

  /** 删除权限记录 */
  async remove(id: string): Promise<{ deleted: boolean }> {
    const result = await this.permRepo.delete(id);
    if (result.affected === 0) throw new NotFoundException('权限记录不存在');
    return { deleted: true };
  }

  /** 撤销用户对指定服务的权限 */
  async revoke(userId: string, serviceId: string): Promise<{ revoked: boolean }> {
    await this.permRepo.delete({ userId, serviceId });
    return { revoked: true };
  }

  /** 移除用户对服务的权限（别名） */
  async removeByUserAndService(userId: string, serviceId: string): Promise<void> {
    await this.permRepo.delete({ userId, serviceId });
  }
}
