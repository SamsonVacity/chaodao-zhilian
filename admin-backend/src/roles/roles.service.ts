import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from './entities/role.entity';

@Injectable()
export class RolesService {
  constructor(@InjectRepository(Role) private repo: Repository<Role>) {}

  async findAll() { return this.repo.find({ order: { sortOrder: 'ASC' } }); }
  async findOne(id: string) { const r = await this.repo.findOne({ where: { id } }); if (!r) throw new NotFoundException('角色不存在'); return r; }
  async create(data: Partial<Role>) { return this.repo.save(this.repo.create(data)); }
  async update(id: string, data: Partial<Role>) { Object.assign(await this.findOne(id), data); return this.repo.save(await this.findOne(id)); }
  async remove(id: string) { await this.repo.remove(await this.findOne(id)); return { deleted: true }; }
}
