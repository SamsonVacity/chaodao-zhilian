/**
 * Portkey-AI/models 数据同步服务
 *
 * 从 Portkey 免费 API 拉取模型定价数据，写入 models 表。
 * 支持定时同步和手动触发。
 */
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ModelsService } from '../models/models.service';

const PORTKEY_BASE = 'https://configs.portkey.ai/pricing';

/** 主流提供商列表 */
const PROVIDERS = [
  'openai', 'anthropic', 'google', 'deepseek', 'qwen',
  'mistral', 'meta-llama', 'cohere', 'xai',
];

interface SyncResult {
  provider: string;
  total: number;
  created: number;
  updated: number;
  errors: string[];
}

export interface SyncReport {
  startedAt: string;
  finishedAt: string;
  duration: number;
  results: SyncResult[];
  totalModels: number;
  totalCreated: number;
  totalUpdated: number;
  totalErrors: number;
}

@Injectable()
export class SyncService implements OnModuleInit {
  private readonly logger = new Logger(SyncService.name);
  private lastSyncReport: SyncReport | null = null;
  private syncing = false;

  constructor(private readonly modelsService: ModelsService) {}

  /** 模块初始化后首次同步 */
  async onModuleInit() {
    this.logger.log('首次启动，执行模型数据同步...');
    await this.syncAll();
  }

  /** 每天凌晨 2:00 自动同步 */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async handleCron() {
    this.logger.log('定时任务触发，开始同步...');
    await this.syncAll();
  }

  /** 获取上次同步状态 */
  getStatus() {
    return {
      syncing: this.syncing,
      lastSync: this.lastSyncReport,
    };
  }

  /** 全量同步所有提供商 */
  async syncAll(): Promise<SyncReport> {
    if (this.syncing) {
      this.logger.warn('同步正在进行中，跳过本次');
      return this.lastSyncReport!;
    }

    this.syncing = true;
    const startedAt = new Date();
    const results: SyncResult[] = [];

    this.logger.log(`开始同步 ${PROVIDERS.length} 个提供商...`);

    for (const provider of PROVIDERS) {
      try {
        const result = await this.syncProvider(provider);
        results.push(result);
        this.logger.log(`  ✓ ${provider}: ${result.total} 模型 (${result.created} 新增, ${result.updated} 更新)`);
      } catch (err: any) {
        const errorMsg = err.message || String(err);
        this.logger.error(`  ✗ ${provider}: ${errorMsg}`);
        results.push({ provider, total: 0, created: 0, updated: 0, errors: [errorMsg] });
      }
    }

    const finishedAt = new Date();
    this.lastSyncReport = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      duration: finishedAt.getTime() - startedAt.getTime(),
      results,
      totalModels: results.reduce((s, r) => s + r.total, 0),
      totalCreated: results.reduce((s, r) => s + r.created, 0),
      totalUpdated: results.reduce((s, r) => s + r.updated, 0),
      totalErrors: results.reduce((s, r) => s + r.errors.length, 0),
    };

    this.syncing = false;
    this.logger.log(
      `同步完成: 共 ${this.lastSyncReport.totalModels} 模型, ` +
      `${this.lastSyncReport.totalCreated} 新增, ${this.lastSyncReport.totalUpdated} 更新, ` +
      `${this.lastSyncReport.totalErrors} 错误, 耗时 ${this.lastSyncReport.duration}ms`,
    );

    return this.lastSyncReport;
  }

  /** 同步单个提供商 */
  async syncProvider(provider: string): Promise<SyncResult> {
    const url = `${PORTKEY_BASE}/${provider}.json`;
    const resp = await fetch(url);

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);
    }

    const data = await resp.json() as Record<string, any>;
    const result: SyncResult = { provider, total: 0, created: 0, updated: 0, errors: [] };

    for (const [modelName, modelData] of Object.entries(data)) {
      if (modelName === 'default') continue;

      result.total++;

      try {
        const parsed = this.parseModel(modelName, provider, modelData as any);
        const existing = await this.modelsService.findByName(parsed.name);

        if (existing) {
          // 更新价格等字段
          Object.assign(existing, parsed);
          await this.modelsService.upsertModels([existing]);
          result.updated++;
        } else {
          await this.modelsService.upsertModels([parsed]);
          result.created++;
        }
      } catch (err: any) {
        result.errors.push(`${modelName}: ${err.message}`);
      }
    }

    return result;
  }

  /** 解析 Portkey 模型数据为 Model entity */
  private parseModel(modelName: string, provider: string, data: any): Partial<any> {
    const pricing = data?.pricing_config?.pay_as_you_go;
    const inputPrice = pricing?.request_token?.price;
    const outputPrice = pricing?.response_token?.price;

    // 价格换算：cents per token → $/1M tokens
    // Portkey 价格单位是 cents per token
    // $/1M tokens = (cents / 100) * 1_000_000 = cents * 10_000
    const priceInput = inputPrice != null ? inputPrice * 10_000 : null;
    const priceOutput = outputPrice != null ? outputPrice * 10_000 : null;

    return {
      name: modelName,
      type: this.classifyType(modelName),
      provider,
      priceInput,
      priceOutput,
      maxContext: null,   // Portkey 不提供上下文长度
      description: null,  // Portkey 不提供描述
      features: null,     // Portkey 不提供 features
      status: 1,
    };
  }

  /** 根据模型名称推断类型 */
  private classifyType(name: string): string {
    const lower = name.toLowerCase();

    if (lower.includes('embedding') || lower.includes('embed')) {
      return 'embedding';
    }
    if (lower.includes('dall-e') || lower.includes('stable-diffusion') ||
        lower.includes('midjourney') || lower.includes('flux') ||
        lower.includes('imagen')) {
      return 'image';
    }
    if (lower.includes('whisper') || lower.includes('tts')) {
      return 'audio';
    }
    if (lower.includes('sora')) {
      return 'video';
    }

    return 'chat';
  }
}
