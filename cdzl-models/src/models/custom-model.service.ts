import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomModel, CustomModelStatus } from './custom-model.entity';
import { Channel } from '../channels/channel.entity';

@Injectable()
export class CustomModelService {
  private readonly logger = new Logger(CustomModelService.name);

  constructor(
    @InjectRepository(CustomModel)
    private readonly modelRepo: Repository<CustomModel>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
  ) {}

  async findAll(params?: {
    page?: number;
    pageSize?: number;
    query?: string;
    type?: string;
    baseUrl?: string;
    status?: number;
  }): Promise<{ data: CustomModel[]; total: number; page: number; pageSize: number }> {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 200);
    const qb = this.modelRepo.createQueryBuilder('model');

    if (params?.query) {
      qb.andWhere('(model.name LIKE :q OR model."baseUrl" LIKE :q OR model.description LIKE :q)', {
        q: `%${params.query}%`,
      });
    }
    if (params?.type) {
      qb.andWhere('model.type = :type', { type: params.type });
    }
    if (params?.baseUrl) {
      qb.andWhere('model."baseUrl" = :baseUrl', { baseUrl: params.baseUrl });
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
    this.logger.log(`创建自定义模型: ${saved.name} (${saved.baseUrl})`);
    return saved;
  }

  async update(id: number, data: Partial<CustomModel>): Promise<CustomModel> {
    const model = await this.findOne(id);
    const oldName = model.name;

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

    // 如果名称变了，同步所有引用该模型的渠道
    if (data.name && data.name !== oldName) {
      await this.syncChannelsAfterRename(oldName, data.name);
    }

    return saved;
  }

  async remove(id: number): Promise<void> {
    const model = await this.findOne(id);
    const modelName = model.name;
    await this.modelRepo.remove(model);
    this.logger.log(`删除自定义模型: ${modelName} (ID: ${id})`);

    // 清理所有引用该模型的渠道
    await this.syncChannelsAfterDelete(modelName);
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
      .select('model."baseUrl"', 'name')
      .addSelect('COUNT(1)', 'count')
      .where('model.status = :status', { status: 1 })
      .groupBy('model."baseUrl"')
      .orderBy('count', 'DESC')
      .getRawMany();
    return result;
  }

  /**
   * 模型改名后，同步所有引用该模型名称的渠道
   */
  private async syncChannelsAfterRename(oldName: string, newName: string): Promise<void> {
    const channels = await this.channelRepo
      .createQueryBuilder('ch')
      .where('ch.models LIKE :oldName', { oldName: `%${oldName}%` })
      .getMany();

    if (channels.length === 0) {
      this.logger.log(`没有渠道引用模型 "${oldName}"，跳过同步`);
      return;
    }

    for (const ch of channels) {
      if (!ch.models) continue;
      const modelList = ch.models.split(',').map(m => m.trim());
      const updated = modelList.map(m => (m === oldName ? newName : m));
      ch.models = updated.join(',');
      await this.channelRepo.save(ch);
      this.logger.log(`渠道 "${ch.name}" (#${ch.id}) 模型引用已同步: ${oldName} → ${newName}`);
    }

    this.logger.log(`共同步 ${channels.length} 个渠道的模型引用: ${oldName} → ${newName}`);
  }

  /**
   * 删除模型后，从所有渠道中移除对该模型的引用
   */
  private async syncChannelsAfterDelete(modelName: string): Promise<void> {
    const channels = await this.channelRepo
      .createQueryBuilder('ch')
      .where('ch.models LIKE :modelName', { modelName: `%${modelName}%` })
      .getMany();

    if (channels.length === 0) {
      this.logger.log(`没有渠道引用模型 "${modelName}"，无需清理`);
      return;
    }

    for (const ch of channels) {
      if (!ch.models) continue;
      const modelList = ch.models.split(',').map(m => m.trim());
      const updated = modelList.filter(m => m !== modelName);
      if (updated.length !== modelList.length) {
        ch.models = updated.join(',');
        await this.channelRepo.save(ch);
        this.logger.warn(`渠道 "${ch.name}" (#${ch.id}) 已移除已删除模型的引用: ${modelName}`);
      }
    }

    this.logger.warn(`共从 ${channels.length} 个渠道中移除了对已删除模型 "${modelName}" 的引用`);
  }
}
