import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomModel, CustomModelStatus } from './custom-model.entity';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';

@Injectable()
export class CustomModelService {
  private readonly logger = new Logger(CustomModelService.name);

  constructor(
    @InjectRepository(CustomModel)
    private readonly modelRepo: Repository<CustomModel>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(Token)
    private readonly tokenRepo: Repository<Token>,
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
    if (!model) throw new NotFoundException(`?? #${id} ???`);
    return model;
  }

  async findByName(name: string): Promise<CustomModel | null> {
    return this.modelRepo.findOne({ where: { name } });
  }

  async create(data: Partial<CustomModel>): Promise<CustomModel> {
    // ???????
    if (data.name) {
      const existing = await this.findByName(data.name);
      if (existing) {
        throw new Error(`?? "${data.name}" ???`);
      }
    }

    const model = this.modelRepo.create(data);
    const saved = await this.modelRepo.save(model);
    this.logger.log(`???????: ${saved.name} (${saved.baseUrl})`);
    return saved;
  }

  async update(id: number, data: Partial<CustomModel>): Promise<CustomModel> {
    const model = await this.findOne(id);
    const oldName = model.name;

    // ???????,?????
    if (data.name && data.name !== model.name) {
      const existing = await this.findByName(data.name);
      if (existing) {
        throw new Error(`?? "${data.name}" ???`);
      }
    }

    Object.assign(model, data);
    const saved = await this.modelRepo.save(model);
    this.logger.log(`???????: ${saved.name} (ID: ${saved.id})`);

    // ??????,????????????
    if (data.name && data.name !== oldName) {
      await this.syncChannelsAfterRename(oldName, data.name);
      await this.syncTokensAfterRename(oldName, data.name);
    }

    return saved;
  }

  async remove(id: number): Promise<void> {
    const model = await this.findOne(id);
    const modelName = model.name;
    await this.modelRepo.remove(model);
    this.logger.log(`???????: ${modelName} (ID: ${id})`);

    // ????????????
    await this.syncChannelsAfterDelete(modelName);
    await this.syncTokensAfterDelete(modelName);
  }

  async toggleStatus(id: number): Promise<CustomModel> {
    const model = await this.findOne(id);
    model.status = model.status === CustomModelStatus.ENABLED
      ? CustomModelStatus.DISABLED
      : CustomModelStatus.ENABLED;
    const saved = await this.modelRepo.save(model);
    this.logger.log(`??????: ${saved.name} ? ${saved.status === 1 ? '??' : '??'}`);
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
   * ?????,??????????????
   */
  private async syncChannelsAfterRename(oldName: string, newName: string): Promise<void> {
    const channels = await this.channelRepo
      .createQueryBuilder('ch')
      .where('ch.models LIKE :oldName', { oldName: `%${oldName}%` })
      .getMany();

    if (channels.length === 0) {
      this.logger.log(`???????? "${oldName}",????`);
      return;
    }

    for (const ch of channels) {
      if (!ch.models) continue;
      const modelList = ch.models.split(',').map(m => m.trim());
      const updated = modelList.map(m => (m === oldName ? newName : m));
      ch.models = updated.join(',');
      await this.channelRepo.save(ch);
      this.logger.log(`?? "${ch.name}" (#${ch.id}) ???????: ${oldName} ? ${newName}`);
    }

    this.logger.log(`??? ${channels.length} ????????: ${oldName} ? ${newName}`);
  }

  /**
   * ?????,???????????????
   */
  private async syncChannelsAfterDelete(modelName: string): Promise<void> {
    const channels = await this.channelRepo
      .createQueryBuilder('ch')
      .where('ch.models LIKE :modelName', { modelName: `%${modelName}%` })
      .getMany();

    if (channels.length === 0) {
      this.logger.log(`???????? "${modelName}",????`);
      return;
    }

    for (const ch of channels) {
      if (!ch.models) continue;
      const modelList = ch.models.split(',').map(m => m.trim());
      const updated = modelList.filter(m => m !== modelName);
      if (updated.length !== modelList.length) {
        ch.models = updated.join(',');
        await this.channelRepo.save(ch);
        this.logger.warn(`?? "${ch.name}" (#${ch.id}) ???????????: ${modelName}`);
      }
    }

    this.logger.warn(`?? ${channels.length} ????????????? "${modelName}" ???`);
  }

  /**
   * 模型重命名时，同步更新所有引用了旧模型名的 Token.models 字段
   */
  private async syncTokensAfterRename(oldName: string, newName: string): Promise<void> {
    const tokens = await this.tokenRepo
      .createQueryBuilder('tk')
      .where('tk.models LIKE :oldName', { oldName: `%${oldName}%` })
      .getMany();

    if (tokens.length === 0) {
      this.logger.log(`No tokens reference "${oldName}", skip token sync`);
      return;
    }

    for (const tk of tokens) {
      if (!tk.models) continue;
      const modelList = tk.models.split(',').map(m => m.trim());
      const updated = modelList.map(m => (m === oldName ? newName : m));
      tk.models = updated.join(',');
      await this.tokenRepo.save(tk);
      this.logger.log(`Token "${tk.name}" (#${tk.id}) models updated: ${oldName} -> ${newName}`);
    }

    this.logger.log(`Synced ${tokens.length} tokens after model rename: ${oldName} -> ${newName}`);
  }

  /**
   * 模型删除时，从所有引用了该模型名的 Token.models 中移除
   */
  private async syncTokensAfterDelete(modelName: string): Promise<void> {
    const tokens = await this.tokenRepo
      .createQueryBuilder('tk')
      .where('tk.models LIKE :modelName', { modelName: `%${modelName}%` })
      .getMany();

    if (tokens.length === 0) {
      this.logger.log(`No tokens reference "${modelName}", skip token sync`);
      return;
    }

    for (const tk of tokens) {
      if (!tk.models) continue;
      const modelList = tk.models.split(',').map(m => m.trim());
      const updated = modelList.filter(m => m !== modelName);
      if (updated.length !== modelList.length) {
        tk.models = updated.join(',');
        await this.tokenRepo.save(tk);
        this.logger.warn(`Token "${tk.name}" (#${tk.id}) removed deleted model: ${modelName}`);
      }
    }

    this.logger.warn(`Synced ${tokens.length} tokens after model delete: "${modelName}" removed`);
  }
}
