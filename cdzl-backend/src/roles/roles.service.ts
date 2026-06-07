/**
 * 角色管理服务
 *
 * 功能：角色 CRUD 操作
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from './entities/role.entity';

@Injectable()
export class RolesService {
  constructor(@InjectRepository(Role) private repo: Repository<Role>) {}

  /** 查询所有角色（按排序权重升序） */
  async findAll() { return this.repo.find({ order: { sortOrder: 'ASC' } }); }

  /** 查询单个角色，不存在则抛出 404 */
  async findOne(id: string) {
    const r = await this.repo.findOne({ where: { id } });
    if (!r) throw new NotFoundException('角色不存在');
    return r;
  }

  /** 创建角色 */
  async create(data: Partial<Role>) { return this.repo.save(this.repo.create(data)); }

  /** 更新角色 */
  async update(id: string, data: Partial<Role>) {
    const role = await this.findOne(id);
    Object.assign(role, data);
    return this.repo.save(role);
  }

  /** 删除角色 */
  async remove(id: string) {
    await this.repo.remove(await this.findOne(id));
    return { deleted: true };
  }
}
