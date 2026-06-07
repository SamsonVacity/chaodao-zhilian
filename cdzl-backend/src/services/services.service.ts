/**
 * 服务管理服务
 *
 * 功能：微服务 CRUD、状态更新、星标字段管理、星辰展示查询
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Service } from './services.entity';

@Injectable()
export class ServicesService {
  constructor(
    @InjectRepository(Service)
    private readonly repo: Repository<Service>,
  ) {}

  /** 查询所有服务（按排序权重升序） */
  async findAll(): Promise<Service[]> {
    return this.repo.find({ order: { sortOrder: 'ASC' } });
  }

  /** 查询单个服务，不存在则抛出 404 */
  async findOne(id: string): Promise<Service> {
    const s = await this.repo.findOne({ where: { id } });
    if (!s) throw new NotFoundException('服务不存在');
    return s;
  }

  /** 根据名称查询服务 */
  async findByName(name: string): Promise<Service | null> {
    return this.repo.findOne({ where: { name } });
  }

  /** 注册服务 */
  async create(data: Partial<Service>): Promise<Service> {
    return this.repo.save(this.repo.create(data));
  }

  /** 更新服务 */
  async update(id: string, data: Partial<Service>): Promise<Service> {
    const service = await this.findOne(id);
    Object.assign(service, data);
    return this.repo.save(service);
  }

  /** 更新服务状态 */
  async updateStatus(id: string, status: string): Promise<Service> {
    const s = await this.findOne(id);
    s.status = status;
    return this.repo.save(s);
  }

  /** 删除服务 */
  async remove(id: string): Promise<{ deleted: boolean }> {
    await this.repo.remove(await this.findOne(id));
    return { deleted: true };
  }

  /** 查询星辰页面展示的服务（showOnStar=true 且 status=active） */
  async findVisibleForStarfield(): Promise<Partial<Service>[]> {
    return this.repo.find({
      where: { showOnStar: true, status: 'active' },
      order: { sortOrder: 'ASC' },
      select: [
        'id', 'name', 'displayName', 'description', 'url',
        'starColor', 'starColor2', 'starIcon', 'starSubtitle', 'sortOrder',
      ],
    });
  }
}
