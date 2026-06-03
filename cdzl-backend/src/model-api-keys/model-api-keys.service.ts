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

  /** 按 ID 查询（包含 apiKey，因为 column 设置了 select: false） */
  async findById(id: string) {
    const key = await this.repo.findOne({
      where: { id },
      select: ['id', 'providerName', 'apiKey', 'baseUrl', 'modelName', 'isActive',
               'expiresAt', 'remark', 'priority', 'verificationStatus', 'lastVerifiedAt',
               'createdAt', 'updatedAt'],
    });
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
   * 根据协议类型选择验证策略：
   * - OpenAI 兼容：GET /models → POST /chat/completions
   * - Anthropic 兼容：POST /messages
   */
  private async pingProvider(key: ModelApiKey): Promise<{ success: boolean; error?: string }> {
    const baseUrl = key.baseUrl?.replace(/\/+$/, '') || this.getDefaultBaseUrl(key.providerName);
    const apiKey = key.apiKey;
    const provider = key.providerName?.toLowerCase() || '';

    // 判断协议类型
    const isAnthropicProtocol = provider === 'anthropic' || provider === 'anthropic-compatible';
    const isGoogleProtocol = provider === 'google';

    if (isAnthropicProtocol) {
      return this.pingAnthropicProvider(baseUrl, apiKey, key.modelName);
    }
    if (isGoogleProtocol) {
      return this.pingGoogleProvider(baseUrl, apiKey);
    }

    // OpenAI 兼容协议：GET /models → POST /chat/completions
    return this.pingOpenAICompatibleProvider(baseUrl, apiKey, key.modelName);
  }

  /** 验证 OpenAI 兼容协议的 Key */
  private async pingOpenAICompatibleProvider(
    baseUrl: string, apiKey: string, modelName?: string | null,
  ): Promise<{ success: boolean; error?: string }> {
    // 方法1：GET /models
    {
      const url = `${baseUrl}/models`;
      try {
        const resp = await fetch(url, {
          method: 'GET',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
        if (resp.ok) return { success: true };
        this.logger.warn(`GET ${url} 返回 ${resp.status}，尝试 POST /chat/completions`);
      } catch (err: any) {
        this.logger.warn(`GET ${url} 失败: ${err.message}，尝试 POST /chat/completions`);
      }
    }

    // 方法2：POST /chat/completions
    {
      const url = `${baseUrl}/chat/completions`;
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: modelName || 'gpt-3.5-turbo',
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 1,
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (resp.ok) return { success: true };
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

  /** 验证 Google Gemini Key（x-goog-api-key header，GET /models） */
  private async pingGoogleProvider(
    baseUrl: string, apiKey: string,
  ): Promise<{ success: boolean; error?: string }> {
    // Google Gemini 使用 GET /models + x-goog-api-key header
    const url = `${baseUrl}/models`;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) return { success: true };
      const body = await resp.text().catch(() => '');
      if (resp.status === 401 || resp.status === 403) {
        return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
      }
      return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
    } catch (err: any) {
      if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
        return { success: false, error: '连接超时 (10s)' };
      }
      return { success: false, error: `网络错误: ${err.message}` };
    }
  }

  /** 验证 Anthropic 协议的 Key（POST /messages） */
  private async pingAnthropicProvider(
    baseUrl: string, apiKey: string, modelName?: string | null,
  ): Promise<{ success: boolean; error?: string }> {
    const url = `${baseUrl}/messages`;
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: modelName || 'claude-sonnet-4-20250514',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) return { success: true };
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

  /** 获取 provider 默认 Base URL */
  /** 获取 provider 默认 Base URL */
  private getDefaultBaseUrl(providerName: string): string {
    const defaults: Record<string, string> = {
      // 原生模型供应商
      openai: 'https://api.openai.com/v1',
      anthropic: 'https://api.anthropic.com/v1',
      google: 'https://generativelanguage.googleapis.com/v1beta',
      deepseek: 'https://api.deepseek.com/v1',
      mimo: 'https://api.xiaomimimo.com/v1',
      mistral: 'https://api.mistral.ai/v1',
      xai: 'https://api.x.ai/v1',
      minimax: 'https://api.minimax.chat/v1',
      qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      glm: 'https://open.bigmodel.cn/api/paas/v4',
      // 兼容接口（留空，用户自行填写）
      'openai-compatible': '',
      'anthropic-compatible': '',
      // 保留旧名
      volcengine: 'https://ark.cn-beijing.volces.com/api/v3',
    };
    return defaults[providerName.toLowerCase()] || '';
  }
}
