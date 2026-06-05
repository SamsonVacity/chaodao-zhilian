import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface CachedKey {
  id: string;
  providerName: string;
  apiKey: string;
  baseUrl: string;
  modelName: string | null;
  priority: number;
  expiresAt: string | null;
  cachedAt: number;
}

/**
 * 模型 API Key 客户端
 * 从主后端获取可用的模型 Key（集中密钥保险箱模式）
 * 带本地缓存（5分钟），避免每次请求都调用主后端
 */
@Injectable()
export class ModelKeysClientService implements OnModuleInit {
  private readonly logger = new Logger(ModelKeysClientService.name);
  private readonly adminBackendUrl: string;
  private readonly cache: Map<string, CachedKey[]> = new Map();
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 分钟

  constructor(private config: ConfigService) {
    this.adminBackendUrl = this.config.get('ADMIN_BACKEND_URL', 'http://localhost:3100');
  }

  async onModuleInit() {
    this.logger.log(`模型 Key 客户端初始化: 管理后端=${this.adminBackendUrl}`);
    // 预热：初始化时就拉一次 Key，不等首次请求
    try {
      await this.fetchFromMainBackend();
      this.logger.log('模型 Key 预热完成');
    } catch {
      this.logger.warn('模型 Key 预热失败，将在首次请求时重试');
    }
  }

  /**
   * 获取指定 provider 的 API Key
   * 优先级：主后端缓存 > 环境变量 fallback
   */
  async getApiKey(providerName: string): Promise<{ apiKey: string; baseUrl: string } | null> {
    const keys = await this.getKeysForProvider(providerName);
    if (keys.length > 0) {
      return { apiKey: keys[0].apiKey, baseUrl: keys[0].baseUrl };
    }

    // fallback 到环境变量（兼容本地开发）
    const envKey = this.config.get(`${providerName.toUpperCase()}_API_KEY`, '');
    const envUrl = this.config.get(`${providerName.toUpperCase()}_BASE_URL`, '');
    if (envKey) {
      this.logger.warn(`使用环境变量 fallback: ${providerName}`);
      return { apiKey: envKey, baseUrl: envUrl };
    }

    return null;
  }

  /**
   * 获取指定 provider 的所有可用 Key（支持多 Key 轮询）
   */
  async getKeysForProvider(providerName: string): Promise<CachedKey[]> {
    const cached = this.cache.get(providerName);
    if (cached && cached.length > 0 && Date.now() - cached[0].cachedAt < this.CACHE_TTL) {
      return cached;
    }

    return this.fetchFromMainBackend(providerName);
  }

  /**
   * 从主后端拉取可用 Key
   * 调用 GET /api/v1/model-api-keys/available?providerName=xxx
   */
  private async fetchFromMainBackend(providerName?: string): Promise<CachedKey[]> {
    try {
      const url = new URL(`${this.adminBackendUrl}/api/v1/model-api-keys/available`);
      if (providerName) url.searchParams.set('providerName', providerName);

      const resp = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000),
      });

      if (!resp.ok) {
        this.logger.warn(`主后端返回 ${resp.status}，使用环境变量 fallback`);
        return [];
      }

      const data = await resp.json();
      const keys: any[] = Array.isArray(data) ? data : (data.items || data.data || data.list || []);
      const cached: CachedKey[] = keys.map(k => ({
        ...k,
        cachedAt: Date.now(),
      }));

      if (providerName) {
        this.cache.set(providerName, cached);
      }

      this.logger.log(`从主后端获取 ${cached.length} 个 ${providerName || 'all'} 可用 Key`);
      return cached;
    } catch (err: any) {
      this.logger.warn(`无法连接主后端: ${err.message}，使用环境变量 fallback`);
      return [];
    }
  }

  /**
   * 获取所有可用模型（聚合主后端 /model-api-keys/available）
   * 返回格式：[{ providerName, modelName, baseUrl, isActive }]
   */
  async getAvailableModels(): Promise<Array<{ providerName: string; modelName: string; baseUrl: string; isActive: boolean }>> {
    try {
      const url = `${this.adminBackendUrl}/api/v1/model-api-keys/available`;
      const resp = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000),
      });

      if (!resp.ok) {
        this.logger.warn(`主后端返回 ${resp.status}，无法获取可用模型列表`);
        return [];
      }

      const data = await resp.json();
      const keys: any[] = Array.isArray(data) ? data : (data.items || data.data || data.list || []);
      return keys.map(k => ({
        providerName: k.providerName,
        modelName: k.modelName,
        baseUrl: k.baseUrl,
        isActive: k.isActive ?? true,
      }));
    } catch (err: any) {
      this.logger.warn(`无法连接主后端获取模型列表: ${err.message}`);
      return [];
    }
  }

  /** 清除缓存（管理员操作后调用） */
  clearCache(providerName?: string) {
    if (providerName) {
      this.cache.delete(providerName);
    } else {
      this.cache.clear();
    }
  }
}
