/**
 * 模型数据同步服务
 *
 * 数据源：
 * 1. Portkey-AI/models — 主流提供商定价数据
 * 2. LiteLLM Model Catalog — 2500+ 模型，补全覆盖（含国产模型）
 *
 * 同步策略：Portkey 优先，LiteLLM 只插入 Portkey 中不存在的新模型
 */
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ModelsService } from '../models/models.service';

const PORTKEY_BASE = 'https://configs.portkey.ai/pricing';
const LITELLM_API = 'https://api.litellm.ai/model_catalog';

/** 主流提供商列表（Portkey） */
const PORTKEY_PROVIDERS = [
  'openai', 'anthropic', 'google', 'deepseek', 'qwen',
  'mistral', 'meta-llama', 'cohere', 'xai',
];

interface SyncResult {
  source: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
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
  totalSkipped: number;
  totalErrors: number;
}

@Injectable()
export class SyncService implements OnModuleInit {
  private readonly logger = new Logger(SyncService.name);
  private portkeyReport: SyncReport | null = null;
  private litellmReport: SyncReport | null = null;
  private syncing = false;

  constructor(private readonly modelsService: ModelsService) {}

  /** 模块初始化后首次同步 */
  async onModuleInit() {
    this.logger.log('首次启动，执行模型数据同步...');
    await this.syncPortkey();
    await this.syncFromLiteLLM();
  }

  /** 每天凌晨 2:00 同步 Portkey */
  @Cron('0 2 * * *')
  async handlePortkeyCron() {
    this.logger.log('定时任务触发 [2:00]，开始 Portkey 同步...');
    await this.syncPortkey();
  }

  /** 每天凌晨 3:00 同步 LiteLLM（Portkey 之后，确保去重正确） */
  @Cron('0 3 * * *')
  async handleLiteLLMCron() {
    this.logger.log('定时任务触发 [3:00]，开始 LiteLLM 同步...');
    await this.syncFromLiteLLM();
  }

  /** 获取同步状态 */
  getStatus() {
    return {
      syncing: this.syncing,
      portkeyLastSync: this.portkeyReport,
      litellmLastSync: this.litellmReport,
    };
  }

  // ──────────────────────────────────────────────
  //  Portkey 同步
  // ──────────────────────────────────────────────

  /** 全量同步 Portkey 所有提供商 */
  async syncPortkey(): Promise<SyncReport> {
    if (this.syncing) {
      this.logger.warn('同步正在进行中，跳过 Portkey');
      return this.portkeyReport!;
    }

    this.syncing = true;
    const startedAt = new Date();
    const results: SyncResult[] = [];

    this.logger.log(`开始 Portkey 同步 (${PORTKEY_PROVIDERS.length} 个提供商)...`);

    for (const provider of PORTKEY_PROVIDERS) {
      try {
        const result = await this.syncPortkeyProvider(provider);
        results.push(result);
        this.logger.log(`  ✓ ${provider}: ${result.total} 模型 (${result.created} 新增, ${result.updated} 更新)`);
      } catch (err: any) {
        const errorMsg = err.message || String(err);
        this.logger.error(`  ✗ ${provider}: ${errorMsg}`);
        results.push({ source: provider, total: 0, created: 0, updated: 0, skipped: 0, errors: [errorMsg] });
      }
    }

    const finishedAt = new Date();
    this.portkeyReport = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      duration: finishedAt.getTime() - startedAt.getTime(),
      results,
      totalModels: results.reduce((s, r) => s + r.total, 0),
      totalCreated: results.reduce((s, r) => s + r.created, 0),
      totalUpdated: results.reduce((s, r) => s + r.updated, 0),
      totalSkipped: 0,
      totalErrors: results.reduce((s, r) => s + r.errors.length, 0),
    };

    this.syncing = false;
    this.logger.log(
      `Portkey 同步完成: 共 ${this.portkeyReport.totalModels} 模型, ` +
      `${this.portkeyReport.totalCreated} 新增, ${this.portkeyReport.totalUpdated} 更新, ` +
      `${this.portkeyReport.totalErrors} 错误, 耗时 ${this.portkeyReport.duration}ms`,
    );

    return this.portkeyReport;
  }

  /** 同步单个 Portkey 提供商 */
  private async syncPortkeyProvider(provider: string): Promise<SyncResult> {
    const url = `${PORTKEY_BASE}/${provider}.json`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);

    const data = await resp.json() as Record<string, any>;
    const result: SyncResult = { source: provider, total: 0, created: 0, updated: 0, skipped: 0, errors: [] };

    for (const [modelName, modelData] of Object.entries(data)) {
      if (modelName === 'default') continue;
      result.total++;

      try {
        const parsed = this.parsePortkeyModel(modelName, provider, modelData as any);
        const existing = await this.modelsService.findByName(parsed.name);
        if (existing) {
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

  /** 解析 Portkey 模型数据 */
  private parsePortkeyModel(modelName: string, provider: string, data: any): Partial<any> {
    const pricing = data?.pricing_config?.pay_as_you_go;
    const inputPrice = pricing?.request_token?.price;
    const outputPrice = pricing?.response_token?.price;

    // cents per token → $/1M tokens
    const priceInput = inputPrice != null ? inputPrice * 10_000 : null;
    const priceOutput = outputPrice != null ? outputPrice * 10_000 : null;

    return {
      name: modelName,
      type: this.classifyType(modelName),
      provider,
      priceInput: priceInput ?? undefined,
      priceOutput: priceOutput ?? undefined,
      maxContext: undefined,
      description: undefined,
      features: undefined,
      status: 1,
    };
  }

  // ──────────────────────────────────────────────
  //  LiteLLM 同步
  // ──────────────────────────────────────────────

  /** 从 LiteLLM 同步模型数据，只插入 Portkey 中不存在的新模型 */
  async syncFromLiteLLM(): Promise<SyncReport> {
    if (this.syncing) {
      this.logger.warn('同步正在进行中，跳过 LiteLLM');
      return this.litellmReport!;
    }

    this.syncing = true;
    const startedAt = new Date();
    const result: SyncResult = { source: 'litellm', total: 0, created: 0, updated: 0, skipped: 0, errors: [] };

    this.logger.log('开始 LiteLLM 同步...');

    try {
      // 分页拉取 LiteLLM API（每页 500 条）
      let page = 1;
      let hasMore = true;
      const PAGE_SIZE = 500;

      while (hasMore) {
        const url = `${LITELLM_API}?page=${page}&page_size=${PAGE_SIZE}`;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);

        const body = await resp.json() as any;
        const models = body.data || [];
        hasMore = body.has_more || false;
        page++;

        this.logger.log(`LiteLLM 第 ${page - 1} 页: ${models.length} 条`);

        for (const modelData of models) {
          result.total++;

          try {
            const originalName = modelData.id || modelData.model_name;
            if (!originalName) continue;
            const provider = modelData.provider || this.extractProvider(originalName);
            const mode = modelData.mode || 'chat';

            // 去重：已有的模型跳过
            const existing = await this.modelsService.findByName(originalName);
            if (existing) {
              result.skipped++;
              continue;
            }

            // 价格换算：$/token → $/1M tokens
            const priceInput = modelData.input_cost_per_token != null ? modelData.input_cost_per_token * 1_000_000 : null;
            const priceOutput = modelData.output_cost_per_token != null ? modelData.output_cost_per_token * 1_000_000 : null;

            // 提取 features
            const features: string[] = [];
            if (modelData.supports_function_calling) features.push('function_calling');
            if (modelData.supports_vision) features.push('vision');
            if (modelData.supports_prompt_caching) features.push('prompt_caching');
            if (modelData.supports_reasoning) features.push('reasoning');

            const maxContext = modelData.max_input_tokens || undefined;

            await this.modelsService.upsertModels([{
              name: originalName,
              type: this.classifyType(originalName, mode),
              provider,
              priceInput: priceInput ?? undefined,
              priceOutput: priceOutput ?? undefined,
              maxContext,
              description: undefined,
              features: features.length > 0 ? JSON.stringify(features) : undefined,
              status: 1,
            }]);
            result.created++;
          } catch (err: any) {
            result.errors.push(`${modelData?.id || 'unknown'}: ${err.message}`);
          }
        }

        // 防止请求过快
        if (hasMore) await new Promise(r => setTimeout(r, 500));
      }
    } catch (err: any) {
      result.errors.push(`fetch failed: ${err.message}`);
    }

    const finishedAt = new Date();
    this.litellmReport = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      duration: finishedAt.getTime() - startedAt.getTime(),
      results: [result],
      totalModels: result.total,
      totalCreated: result.created,
      totalUpdated: 0,
      totalSkipped: result.skipped,
      totalErrors: result.errors.length,
    };

    this.syncing = false;
    this.logger.log(
      `LiteLLM 同步完成: 共 ${result.total} 模型, ${result.created} 新增, ` +
      `${result.skipped} 跳过(已有), ${result.errors.length} 错误, 耗时 ${this.litellmReport.duration}ms`,
    );

    return this.litellmReport;
  }

  // ──────────────────────────────────────────────
  //  工具方法
  // ──────────────────────────────────────────────

  /** 去掉 LiteLLM 模型名中的 provider 前缀 */
  private stripProviderPrefix(name: string): string {
    const parts = name.split('/');
    if (parts.length >= 2) return parts.slice(1).join('/');
    return name;
  }

  /** 从 LiteLLM 模型名中提取 provider */
  private extractProvider(name: string): string {
    const parts = name.split('/');
    return parts.length >= 2 ? parts[0] : 'unknown';
  }

  /** 根据模型名称推断类型（支持 LiteLLM mode 字段） */
  private classifyType(name: string, mode?: string): string {
    if (mode) {
      const modeMap: Record<string, string> = {
        chat: 'chat', completion: 'chat', responses: 'chat',
        embedding: 'embedding', rerank: 'embedding',
        image_generation: 'image', image_edit: 'image',
        audio_transcription: 'audio', audio_speech: 'audio',
        video_generation: 'video',
      };
      if (modeMap[mode]) return modeMap[mode];
    }

    const lower = name.toLowerCase();
    if (lower.includes('embedding') || lower.includes('embed')) return 'embedding';
    if (lower.includes('dall-e') || lower.includes('stable-diffusion') ||
        lower.includes('midjourney') || lower.includes('flux') ||
        lower.includes('imagen')) return 'image';
    if (lower.includes('whisper') || lower.includes('tts')) return 'audio';
    if (lower.includes('sora')) return 'video';
    return 'chat';
  }
}
