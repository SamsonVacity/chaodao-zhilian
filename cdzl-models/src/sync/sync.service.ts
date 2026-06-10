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
import { Cron } from '@nestjs/schedule';
import { ModelsService } from '../models/models.service';

const PORTKEY_BASE = 'https://configs.portkey.ai/pricing';
const LITELLM_API = 'https://api.litellm.ai/model_catalog';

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

  async onModuleInit() {
    this.logger.log('首次启动，执行模型数据同步...');
    await this.syncPortkey();
    await this.syncFromLiteLLM();
  }

  @Cron('0 2 * * *')
  async handlePortkeyCron() {
    this.logger.log('定时任务 [2:00] Portkey 同步...');
    await this.syncPortkey();
  }

  @Cron('0 3 * * *')
  async handleLiteLLMCron() {
    this.logger.log('定时任务 [3:00] LiteLLM 同步...');
    await this.syncFromLiteLLM();
  }

  getStatus() {
    return {
      syncing: this.syncing,
      portkeyLastSync: this.portkeyReport,
      litellmLastSync: this.litellmReport,
    };
  }

  async syncPortkey(): Promise<SyncReport> {
    if (this.syncing) {
      this.logger.warn('同步正在进行中，跳过 Portkey');
      return this.portkeyReport!;
    }

    this.syncing = true;
    const startedAt = new Date();
    const results: SyncResult[] = [];

    for (const provider of PORTKEY_PROVIDERS) {
      try {
        const result = await this.syncPortkeyProvider(provider);
        results.push(result);
        this.logger.log(`  ✓ ${provider}: ${result.total} (${result.created} new, ${result.updated} updated)`);
      } catch (err: any) {
        results.push({ source: provider, total: 0, created: 0, updated: 0, skipped: 0, errors: [err.message] });
        this.logger.error(`  ✗ ${provider}: ${err.message}`);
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
      `Portkey 同步完成: ${this.portkeyReport.totalModels} models, ${this.portkeyReport.totalCreated} new, ${this.portkeyReport.totalErrors} errors, ${this.portkeyReport.duration}ms`,
    );
    return this.portkeyReport;
  }

  private async syncPortkeyProvider(provider: string): Promise<SyncResult> {
    const url = `${PORTKEY_BASE}/${provider}.json`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

    const data = await resp.json() as Record<string, any>;
    const result: SyncResult = { source: provider, total: 0, created: 0, updated: 0, skipped: 0, errors: [] };

    for (const [modelName, modelData] of Object.entries(data)) {
      if (modelName === 'default') continue;
      result.total++;
      try {
        const pricing = (modelData as any)?.pricing_config?.pay_as_you_go;
        const inputPrice = pricing?.request_token?.price;
        const outputPrice = pricing?.response_token?.price;
        const priceInput = inputPrice != null ? inputPrice * 10_000 : undefined;
        const priceOutput = outputPrice != null ? outputPrice * 10_000 : undefined;

        const existing = await this.modelsService.findByName(modelName);
        const parsed = { name: modelName, type: this.classifyType(modelName), provider, priceInput, priceOutput, status: 1 };

        if (existing) {
          Object.assign(existing, parsed);
          await this.modelsService.upsertModels([existing]);
          result.updated++;
        } else {
          await this.modelsService.upsertModels([parsed as any]);
          result.created++;
        }
      } catch (err: any) {
        result.errors.push(`${modelName}: ${err.message}`);
      }
    }
    return result;
  }

  async syncFromLiteLLM(): Promise<SyncReport> {
    if (this.syncing) {
      this.logger.warn('同步正在进行中，跳过 LiteLLM');
      return this.litellmReport!;
    }

    this.syncing = true;
    const startedAt = new Date();
    const result: SyncResult = { source: 'litellm', total: 0, created: 0, updated: 0, skipped: 0, errors: [] };

    try {
      let page = 1;
      let hasMore = true;
      const PAGE_SIZE = 500;

      while (hasMore) {
        const url = `${LITELLM_API}?page=${page}&page_size=${PAGE_SIZE}`;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

        const body = await resp.json() as any;
        const models = body.data || [];
        hasMore = body.has_more || false;
        page++;

        for (const modelData of models) {
          result.total++;
          try {
            const originalName = modelData.id || modelData.model_name;
            if (!originalName) continue;

            const existing = await this.modelsService.findByName(originalName);
            if (existing) { result.skipped++; continue; }

            const provider = modelData.provider || this.extractProvider(originalName);
            const priceInput = modelData.input_cost_per_token != null ? modelData.input_cost_per_token * 1_000_000 : undefined;
            const priceOutput = modelData.output_cost_per_token != null ? modelData.output_cost_per_token * 1_000_000 : undefined;
            const features: string[] = [];
            if (modelData.supports_function_calling) features.push('function_calling');
            if (modelData.supports_vision) features.push('vision');
            if (modelData.supports_prompt_caching) features.push('prompt_caching');
            if (modelData.supports_reasoning) features.push('reasoning');

            await this.modelsService.upsertModels([{
              name: originalName,
              type: this.classifyType(originalName, modelData.mode),
              provider,
              priceInput,
              priceOutput,
              maxContext: modelData.max_input_tokens,
              features: features.length > 0 ? JSON.stringify(features) : undefined,
              status: 1,
            }]);
            result.created++;
          } catch (err: any) {
            result.errors.push(`${modelData?.id || 'unknown'}: ${err.message}`);
          }
        }

        if (hasMore) await new Promise(r => setTimeout(r, 500));
      }
    } catch (err: any) {
      result.errors.push(`fetch: ${err.message}`);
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
      `LiteLLM 同步完成: ${result.total} models, ${result.created} new, ${result.skipped} skipped, ${result.errors.length} errors, ${this.litellmReport.duration}ms`,
    );
    return this.litellmReport;
  }

  private classifyType(name: string, mode?: string): string {
    if (mode) {
      const map: Record<string, string> = { chat: 'chat', completion: 'chat', responses: 'chat', embedding: 'embedding', rerank: 'embedding', image_generation: 'image', image_edit: 'image', audio_transcription: 'audio', audio_speech: 'audio', video_generation: 'video' };
      if (map[mode]) return map[mode];
    }
    const lower = name.toLowerCase();
    if (lower.includes('embedding') || lower.includes('embed')) return 'embedding';
    if (lower.includes('dall-e') || lower.includes('stable-diffusion') || lower.includes('midjourney') || lower.includes('flux') || lower.includes('imagen')) return 'image';
    if (lower.includes('whisper') || lower.includes('tts')) return 'audio';
    if (lower.includes('sora')) return 'video';
    return 'chat';
  }

  private extractProvider(name: string): string {
    const parts = name.split('/');
    return parts.length >= 2 ? parts[0] : 'unknown';
  }
}
