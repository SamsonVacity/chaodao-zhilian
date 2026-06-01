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
  async findAll(filter?: { providerName?: string; isActive?: boolean }) {
    const where: FindOptionsWhere<ModelApiKey> = {};
    if (filter?.providerName) where.providerName = filter.providerName;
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
   * 获取所有活跃且未过期的 Key（供子服务查询用）
   * 子服务按 providerName 过滤即可获取可用 Key
   */
  async getAvailableKeys(providerName?: string) {
    const where: FindOptionsWhere<ModelApiKey> = { isActive: true };
    if (providerName) where.providerName = providerName;

    const keys = await this.repo.find({
      where,
      order: { priority: 'ASC' },
      select: ['id', 'providerName', 'apiKey', 'baseUrl', 'modelName', 'priority', 'expiresAt', 'lastVerifiedAt', 'verificationStatus'],
    });

    // 过滤已过期的 Key
    const now = new Date();
    return keys.filter(k => !k.expiresAt || k.expiresAt > now);
  }

  /**
   * 验证单个 Key 的连通性
   * 调用对应 provider 的真实 API 发一个最小请求
   */
  async verifyKey(id: string): Promise<{ success: boolean; latencyMs?: number; error?: string }> {
    const key = await this.findById(id);
    const startTime = Date.now();

    try {
      const result = await this.pingProvider(key);
      const latencyMs = Date.now() - startTime;

      key.lastVerifiedAt = new Date();
      key.verificationStatus = result.success ? 'valid' : 'invalid';
      await this.repo.save(key);

      this.logger.log(`验证 Key ${key.providerName} (${id}): ${result.success ? '有效' : '无效'} (${latencyMs}ms)`);
      return { success: result.success, latencyMs, error: result.error };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      key.lastVerifiedAt = new Date();
      key.verificationStatus = 'error';
      await this.repo.save(key);

      this.logger.warn(`验证 Key ${key.providerName} (${id}) 出错: ${err.message}`);
      return { success: false, latencyMs, error: err.message };
    }
  }

  /**
   * 批量验证所有活跃 Key
   */
  async verifyAllKeys(): Promise<{ total: number; valid: number; invalid: number; errors: number }> {
    const keys = await this.repo.find({ where: { isActive: true } });
    let valid = 0, invalid = 0, errors = 0;

    for (const key of keys) {
      try {
        const result = await this.verifyKey(key.id);
        if (result.success) valid++;
        else invalid++;
      } catch {
        errors++;
      }
    }

    this.logger.log(`批量验证完成: 总计=${keys.length}, 有效=${valid}, 无效=${invalid}, 错误=${errors}`);
    return { total: keys.length, valid, invalid, errors };
  }

  /**
   * 向 provider 发送最小请求验证 Key 是否有效
   * 优先使用 OpenAI 兼容的 /models 端点
   */
  /**
   * 向 provider 发送最小请求验证 Key 是否有效
   * 优先使用 GET /models，失败后 fallback 到 POST /chat/completions（极小请求）
   */
  private async pingProvider(key: ModelApiKey): Promise<{ success: boolean; error?: string }> {
    const baseUrl = key.baseUrl?.replace(/\/+$/, '') || this.getDefaultBaseUrl(key.providerName);
    const apiKey = key.apiKey;

    // 方法1：GET /models（OpenAI 兼容通用端点）
    {
      const url = `${baseUrl}/models`;
      try {
        const resp = await fetch(url, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(10000),
        });

        if (resp.ok) {
          return { success: true };
        }

        const body = await resp.text().catch(() => '');

        // 401/403 = Key 无效
        if (resp.status === 401 || resp.status === 403) {
          // 不立刻返回，fallback 到方法2（部分 provider 的 /models 认证方式不同）
          this.logger.warn(`GET /models 返回 ${resp.status}，尝试 POST /chat/completions 方式验证`);
        } else {
          // 其他状态码：可能是 API 不存在或其他问题，也 fallback
          this.logger.warn(`GET /models 返回 HTTP ${resp.status}，尝试 POST /chat/completions 方式验证`);
        }
      } catch (err: any) {
        // 网络错误/超时，也 fallback
        this.logger.warn(`GET /models 失败: ${err.message}，尝试 POST /chat/completions`);
      }
    }

    // 方法2：POST /chat/completions（极小请求，所有 OpenAI 兼容 API 必须支持）
    {
      const url = `${baseUrl}/chat/completions`;
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: key.modelName || 'gpt-3.5-turbo',
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 1,
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (resp.ok) {
          return { success: true };
        }

        const body = await resp.text().catch(() => '');
        if (resp.status === 401 || resp.status === 403) {
          return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
        }
        return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
      } catch (err: any) {
        if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
          return { success: false, error: '连接超时 (15s)' };
        }
        return { success: false, error: `网络错误: ${err.message}` };
      }
    }
  }

  /** 获取 provider 默认 Base URL */
  private getDefaultBaseUrl(providerName: string): string {
    const defaults: Record<string, string> = {
      openai: 'https://api.openai.com/v1',
      deepseek: 'https://api.deepseek.com/v1',
      mimo: 'https://api.xiaomimimo.com/v1',
      minimax: 'https://api.minimax.chat/v1',
      volcengine: 'https://ark.cn-beijing.volces.com/api/v3',
    };
    return defaults[providerName.toLowerCase()] || '';
  }
}
