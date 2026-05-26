import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Service } from './services.entity';

@Injectable()
export class ServicesService {
  constructor(
    @InjectRepository(Service)
    private readonly serviceRepo: Repository<Service>,
  ) {}

  async findAll(): Promise<Service[]> {
    return this.serviceRepo.find({ order: { createdAt: 'ASC' } });
  }

  async findOne(id: string): Promise<Service> {
    const service = await this.serviceRepo.findOne({ where: { id } });
    if (!service) throw new NotFoundException('服务不存在');
    return service;
  }

  async findByName(name: string): Promise<Service | null> {
    return this.serviceRepo.findOne({ where: { name } });
  }

  async upsert(dto: { name: string; displayName?: string; url: string; status?: string; healthCheckUrl?: string }): Promise<Service> {
    const existing = await this.serviceRepo.findOne({ where: { name: dto.name } });
    if (existing) {
      Object.assign(existing, dto);
      return this.serviceRepo.save(existing);
    }
    return this.serviceRepo.save(this.serviceRepo.create(dto));
  }

  async updateStatus(id: string, status: string): Promise<Service> {
    const service = await this.findOne(id);
    service.status = status;
    return this.serviceRepo.save(service);
  }

  async remove(id: string): Promise<void> {
    const result = await this.serviceRepo.delete(id);
    if (result.affected === 0) throw new NotFoundException('服务不存在');
  }
}
