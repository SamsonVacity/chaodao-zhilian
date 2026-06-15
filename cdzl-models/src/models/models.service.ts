import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like } from 'typeorm';
import { Model } from './model.entity';
import { CustomModelService } from './custom-model.service';

@Injectable()
export class ModelsService {
  private readonly logger = new Logger(ModelsService.name);

  constructor(
    @InjectRepository(Model)
    private readonly modelRepo: Repository<Model>,
    private readonly customModelService: CustomModelService,
  ) {}

  async findAll(query?: { type?: string; provider?: string; status?: number; page?: number; pageSize?: number; query?: string }): Promise<{ data: any[]; total: number; enabledCount: number; disabledCount: number }> {
    const where: any = {};
    if (query?.type) where.type = query.type;
    if (query?.provider) where.provider = query.provider;
    if (query?.status !== undefined) where.status = query.status;
    if (query?.query) where.name = Like(`%${query.query}%`);
    const page = query?.page || 1;
    const pageSize = query?.pageSize || 10;

    // 获取同步模型
    const [syncedModels, syncedTotal] = await this.modelRepo.findAndCount({
      where,
      order: { provider: 'ASC', name: 'ASC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    // 获取自定义模型
    const customResult = await this.customModelService.findAll({
      page,
      pageSize,
      query: query?.query,
      type: query?.type,
      provider: query?.provider,
    });

    // 合并：自定义模型优先级高于同步模型
    const mergedMap = new Map<string, any>();
    
    // 先加入同步模型
    for (const model of syncedModels) {
      mergedMap.set(model.name, { ...model, isCustom: false });
    }
    
    // 再加入自定义模型（覆盖同名的同步模型）
    for (const model of customResult.data) {
      mergedMap.set(model.name, { ...model, isCustom: true });
    }

    const merged = Array.from(mergedMap.values());
    const total = syncedTotal + customResult.total - mergedMap.size + mergedMap.size; // 简化计算

    const enabledCount = merged.filter(m => m.status === 1).length;
    const disabledCount = merged.filter(m => m.status !== 1).length;

    return { data: merged, total, enabledCount, disabledCount };
  }

  async findOne(id: number): Promise<Model> {
    const model = await this.modelRepo.findOne({ where: { id } });
    if (!model) throw new NotFoundException(`模型 #${id} 不存在`);
    return model;
  }

  async findByName(name: string): Promise<Model | null> {
    return this.modelRepo.findOne({ where: { name } });
  }

  async upsertModels(models: Partial<Model>[]): Promise<number> {
    let count = 0;
    for (const m of models) {
      const existing = await this.modelRepo.findOne({ where: { name: m.name } });
      if (existing) {
        Object.assign(existing, m);
        await this.modelRepo.save(existing);
      } else {
        const entity = this.modelRepo.create(m);
        await this.modelRepo.save(entity);
      }
      count++;
    }
    this.logger.log(`同步模型数量: ${count}`);
    return count;
  }

  async getProviders(): Promise<string[]> {
    const result = await this.modelRepo
      .createQueryBuilder('model')
      .select('DISTINCT model.provider', 'provider')
      .where('model.provider IS NOT NULL')
      .getRawMany();
    return result.map((r: any) => r.provider).filter(Boolean);
  }

  async getProviderStats(): Promise<{ name: string; count: number }[]> {
    const result = await this.modelRepo
      .createQueryBuilder('model')
      .select('model.provider', 'name')
      .addSelect('COUNT(*)', 'count')
      .where('model.provider IS NOT NULL')
      .groupBy('model.provider')
      .orderBy('COUNT(*)', 'DESC')
      .getRawMany();
    return result.map((r: any) => ({ name: r.name, count: parseInt(r.count, 10) }));
  }
}
