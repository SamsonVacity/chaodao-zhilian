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

  async findAll(): Promise<ServicePermission[]> {
    return this.permRepo.find({
      relations: ['user', 'service'],
      order: { createdAt: 'DESC' },
    });
  }

  async findByUser(userId: string): Promise<ServicePermission[]> {
    return this.permRepo.find({
      where: { userId },
      relations: ['service'],
      order: { createdAt: 'DESC' },
    });
  }

  async findByService(serviceId: string): Promise<ServicePermission[]> {
    return this.permRepo.find({
      where: { serviceId },
      relations: ['user'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(userId: string, serviceId: string): Promise<ServicePermission | null> {
    return this.permRepo.findOne({
      where: { userId, serviceId },
      relations: ['user', 'service'],
    });
  }

  async getUserPermissionForService(userId: string, serviceId: string): Promise<PermissionLevel | null> {
    const perm = await this.permRepo.findOne({ where: { userId, serviceId } });
    return perm?.level ?? null;
  }

  async upsert(userId: string, serviceId: string, level: PermissionLevel): Promise<ServicePermission> {
    const existing = await this.permRepo.findOne({ where: { userId, serviceId } });
    if (existing) {
      existing.level = level;
      return this.permRepo.save(existing);
    }
    return this.permRepo.save(this.permRepo.create({ userId, serviceId, level }));
  }

  async remove(id: string): Promise<void> {
    const result = await this.permRepo.delete(id);
    if (result.affected === 0) throw new NotFoundException('权限记录不存在');
  }

  async removeByUserAndService(userId: string, serviceId: string): Promise<void> {
    await this.permRepo.delete({ userId, serviceId });
  }

  async batchUpsert(
    userId: string,
    permissions: { serviceId: string; level: PermissionLevel }[],
  ): Promise<ServicePermission[]> {
    // Delete existing permissions for this user that are not in the new list
    const newServiceIds = permissions.map(p => p.serviceId);
    if (newServiceIds.length > 0) {
      await this.permRepo
        .createQueryBuilder()
        .delete()
        .where('userId = :userId', { userId })
        .andWhere('serviceId NOT IN (:...ids)', { ids: newServiceIds })
        .execute();
    } else {
      await this.permRepo.delete({ userId });
    }

    const results: ServicePermission[] = [];
    for (const p of permissions) {
      results.push(await this.upsert(userId, p.serviceId, p.level));
    }
    return results;
  }
}
