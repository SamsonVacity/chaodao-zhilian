import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Service } from './entities/service.entity';

@Injectable()
export class ServicesService {
  constructor(@InjectRepository(Service) private repo: Repository<Service>) {}

  async findAll() { return this.repo.find({ order: { sortOrder: 'ASC' } }); }
  async findOne(id: string) { const s = await this.repo.findOne({ where: { id } }); if (!s) throw new NotFoundException('服务不存在'); return s; }
  async create(data: Partial<Service>) { return this.repo.save(this.repo.create(data)); }
  async update(id: string, data: Partial<Service>) { Object.assign(await this.findOne(id), data); return this.repo.save(await this.findOne(id)); }
  async updateStatus(id: string, status: string) { const s = await this.findOne(id); s.status = status; return this.repo.save(s); }
  async remove(id: string) { await this.repo.remove(await this.findOne(id)); return { deleted: true }; }
}
