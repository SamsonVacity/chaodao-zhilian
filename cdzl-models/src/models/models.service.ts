import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { CustomModelService } from './custom-model.service';
import { CustomModel } from './custom-model.entity';

@Injectable()
export class ModelsService {
  private readonly logger = new Logger(ModelsService.name);

  constructor(
    private readonly customModelService: CustomModelService,
  ) {}

  async findAll(query?: { type?: string; provider?: string; status?: number; page?: number; pageSize?: number; query?: string }): Promise<{ data: any[]; total: number; enabledCount: number; disabledCount: number }> {
    const page = query?.page || 1;
    const pageSize = query?.pageSize || 20;

    const result = await this.customModelService.findAll({
      page,
      pageSize,
      query: query?.query,
      type: query?.type,
      status: query?.status,
    });

    const data = result.data.map(m => ({ ...m, isCustom: true }));
    const enabledCount = data.filter(m => m.status === 1).length;
    const disabledCount = data.filter(m => m.status !== 1).length;

    return { data, total: result.total, enabledCount, disabledCount };
  }

  async findOne(id: number): Promise<CustomModel> {
    return this.customModelService.findOne(id);
  }

  async findByName(name: string): Promise<CustomModel | null> {
    return this.customModelService.findByName(name);
  }

  async upsertModels(_models: Partial<CustomModel>[]): Promise<number> {
    this.logger.log('同步模型功能已移除，忽略请求');
    return 0;
  }

  async getProviders(): Promise<string[]> {
    const models = await this.customModelService.findAll({ pageSize: 200 });
    const providers = new Set(models.data.map(m => m.baseUrl).filter(Boolean));
    return Array.from(providers);
  }

  async getProviderStats(): Promise<{ name: string; count: number }[]> {
    const models = await this.customModelService.findAll({ pageSize: 200 });
    const stats = new Map<string, number>();
    for (const m of models.data) {
      const key = m.baseUrl || '未知';
      stats.set(key, (stats.get(key) || 0) + 1);
    }
    return Array.from(stats.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }
}
