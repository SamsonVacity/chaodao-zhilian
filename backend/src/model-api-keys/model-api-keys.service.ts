import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { ModelApiKey } from './model-api-key.entity';

@Injectable()
export class ModelApiKeysService {
  private readonly logger = new Logger(ModelApiKeysService.name);

  constructor(
    @InjectRepository(ModelApiKey)
    private readonly repo: Repository<ModelApiKey>,
  ) {}

  /** 查询所有（管理员） */
  async findAll(filter?: { providerName?: string; serviceId?: string; isActive?: boolean }) {
    const where: FindOptionsWhere<ModelApiKey> = {};
    if (filter?.providerName) where.providerName = filter.providerName;
    if (filter?.serviceId) where.serviceId = filter.serviceId;
    if (filter?.isActive !== undefined) where.isActive = filter.isActive;
    return this.repo.find({ where, order: { priority: 'ASC', createdAt: 'DESC' } });
  }

  /** 按 ID 查询 */
  async findById(id: string) {
    const key = await this.repo.findOne({ where: { id } });
    if (!key) throw new NotFoundException(`模型 API Key ${id} 不存在`);
    return key;
  }

  /** 创建 */
  async create(dto: Partial<ModelApiKey>) {
    const entity = this.repo.create(dto);
    const saved = await this.repo.save(entity);
    this.logger.log(`创建模型 API Key: ${saved.providerName} (${saved.id})`);
    return saved;
  }

  /** 更新 */
  async update(id: string, dto: Partial<ModelApiKey>) {
    const key = await this.findById(id);
    Object.assign(key, dto);
    const saved = await this.repo.save(key);
    this.logger.log(`更新模型 API Key: ${saved.providerName} (${saved.id})`);
    return saved;
  }

  /** 删除 */
  async delete(id: string) {
    const key = await this.findById(id);
    await this.repo.remove(key);
    this.logger.log(`删除模型 API Key: ${key.providerName} (${id})`);
    return { message: '已删除' };
  }

  /** 启用/禁用 */
  async toggleActive(id: string, isActive: boolean) {
    const key = await this.findById(id);
    key.isActive = isActive;
    return this.repo.save(key);
  }

  /**
   * 获取子服务被分配的模型 Key（内部 API，服务间调用）
   * @param serviceId 子服务 ID
   * @param providerName 可选，按供应商筛选
   */
  async getKeysForService(serviceId: string, providerName?: string) {
    const where: FindOptionsWhere<ModelApiKey> = {
      serviceId,
      isActive: true,
    };
    if (providerName) where.providerName = providerName;

    const keys = await this.repo.find({
      where,
      order: { priority: 'ASC' },
      select: ['id', 'providerName', 'apiKey', 'baseUrl', 'modelName', 'priority', 'expiresAt'],
    });

    // 过滤已过期的 Key
    const now = new Date();
    return keys.filter(k => !k.expiresAt || k.expiresAt > now);
  }

  /**
   * 获取单个最佳 Key（用于适配器默认场景）
   * 优先级：priority 最低 + 未过期 + isActive
   */
  async getBestKeyForService(serviceId: string, providerName: string) {
    const keys = await this.getKeysForService(serviceId, providerName);
    if (keys.length === 0) return null;
    return keys[0]; // 已按 priority ASC 排序
  }
}
