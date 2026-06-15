import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomModel, CustomModelStatus } from './custom-model.entity';

@Injectable()
export class CustomModelService {
  private readonly logger = new Logger(CustomModelService.name);

  constructor(
    @InjectRepository(CustomModel)
    private readonly modelRepo: Repository<CustomModel>,
  ) {}

  async findAll(params?: {
    page?: number;
    pageSize?: number;
    query?: string;
    type?: string;
    provider?: string;
    status?: number;
  }): Promise<{ data: CustomModel[]; total: number; page: number; pageSize: number }> {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 200);
    const qb = this.modelRepo.createQueryBuilder('model');

    if (params?.query) {
      qb.andWhere('(model.name LIKE :q OR model.provider LIKE :q OR model.description LIKE :q)', {
        q: `%${params.query}%`,
      });
    }
    if (params?.type) {
      qb.andWhere('model.type = :type', { type: params.type });
    }
    if (params?.provider) {
      qb.andWhere('model.provider = :provider', { provider: params.provider });
    }
    if (params?.status !== undefined) {
      qb.andWhere('model.status = :status', { status: params.status });
    }

    qb.orderBy('model.sortOrder', 'DESC').addOrderBy('model.id', 'DESC');
    qb.skip((page - 1) * pageSize).take(pageSize);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async findOne(id: number): Promise<CustomModel> {
    const model = await this.modelRepo.findOne({ where: { id } });
    if (!model) throw new NotFoundException(`模型 #${id} 不存在`);
    return model;
  }

  async findByName(name: string): Promise<CustomModel | null> {
    return this.modelRepo.findOne({ where: { name } });
  }

  async create(data: Partial<CustomModel>): Promise<CustomModel> {
    // 检查名称唯一性
    if (data.name) {
      const existing = await this.findByName(data.name);
      if (existing) {
        throw new Error(`模型 "${data.name}" 已存在`);
      }
    }

    const model = this.modelRepo.create(data);
    const saved = await this.modelRepo.save(model);
    this.logger.log(`创建自定义模型: ${saved.name} (${saved.provider})`);
    return saved;
  }

  async update(id: number, data: Partial<CustomModel>): Promise<CustomModel> {
    const model = await this.findOne(id);

    // 如果修改了名称，检查唯一性
    if (data.name && data.name !== model.name) {
      const existing = await this.findByName(data.name);
      if (existing) {
        throw new Error(`模型 "${data.name}" 已存在`);
      }
    }

    Object.assign(model, data);
    const saved = await this.modelRepo.save(model);
    this.logger.log(`更新自定义模型: ${saved.name} (ID: ${saved.id})`);
    return saved;
  }

  async remove(id: number): Promise<void> {
    const model = await this.findOne(id);
    await this.modelRepo.remove(model);
    this.logger.log(`删除自定义模型: ${model.name} (ID: ${id})`);
  }

  async toggleStatus(id: number): Promise<CustomModel> {
    const model = await this.findOne(id);
    model.status = model.status === CustomModelStatus.ENABLED
      ? CustomModelStatus.DISABLED
      : CustomModelStatus.ENABLED;
    const saved = await this.modelRepo.save(model);
    this.logger.log(`切换模型状态: ${saved.name} → ${saved.status === 1 ? '启用' : '禁用'}`);
    return saved;
  }

  async getProviderStats(): Promise<{ name: string; count: number }[]> {
    const result = await this.modelRepo
      .createQueryBuilder('model')
      .select('model.provider', 'name')
      .addSelect('COUNT(1)', 'count')
      .where('model.status = :status', { status: 1 })
      .groupBy('model.provider')
      .orderBy('count', 'DESC')
      .getRawMany();
    return result;
  }
}
