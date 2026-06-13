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
import { Model } from '../models/model.entity';

const PORTKEY_BASE = 'https://configs.portkey.ai/pricing';
const LITELLM_API = 'https://api.litellm.ai/model_catalog';
const OPENROUTER_API = 'https://openrouter.ai/api/v1/models';

const PORTKEY_PROVIDERS = [
  'openai', 'anthropic', 'google', 'deepseek', 'qwen',
  'mistral', 'meta-llama', 'cohere', 'xai',
];

export interface SyncResult {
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
  private openrouterReport: SyncReport | null = null;
  private syncLocks = new Map<string, boolean>();

  constructor(private readonly modelsService: ModelsService) {}

  private async acquireLock(name: string): Promise<boolean> {
    if (this.syncLocks.get(name)) return false;
    this.syncLocks.set(name, true);
    return true;
  }

  private releaseLock(name: string): void {
    this.syncLocks.delete(name);
  }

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

  @Cron('0 4 * * *')
  async handleOpenRouterCron() {
    this.logger.log('定时任务 [4:00] OpenRouter 同步...');
    await this.syncFromOpenRouter();
  }

  getStatus() {
    return {
      syncing: Array.from(this.syncLocks.values()).some(v => v),
      portkeyLastSync: this.portkeyReport,
      litellmLastSync: this.litellmReport,
      openrouterLastSync: this.openrouterReport,
    };
  }

  async syncPortkey(): Promise<SyncReport> {
    if (!await this.acquireLock('portkey')) {
      this.logger.warn('Portkey 同步正在进行中，跳过');
      return this.portkeyReport!;
    }

    try {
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

      this.logger.log(
        `Portkey 同步完成: ${this.portkeyReport.totalModels} models, ${this.portkeyReport.totalCreated} new, ${this.portkeyReport.totalErrors} errors, ${this.portkeyReport.duration}ms`,
      );
      return this.portkeyReport;
    } finally {
      this.releaseLock('portkey');
    }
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
    if (!await this.acquireLock('litellm')) {
      this.logger.warn('LiteLLM 同步正在进行中，跳过');
      return this.litellmReport!;
    }

    try {
      const startedAt = new Date();
      const result: SyncResult = { source: 'litellm', total: 0, created: 0, updated: 0, skipped: 0, errors: [] };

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

      this.logger.log(
        `LiteLLM 同步完成: ${result.total} models, ${result.created} new, ${result.skipped} skipped, ${result.errors.length} errors, ${this.litellmReport.duration}ms`,
      );
      return this.litellmReport;
    } finally {
      this.releaseLock('litellm');
    }
  }

  /**
   * OpenRouter 模型同步
   * API: https://openrouter.ai/api/v1/models
   * 包含丰富的模型信息：描述、上下文长度、价格、能力标签
   */
  async syncFromOpenRouter(): Promise<SyncReport> {
    if (!await this.acquireLock('openrouter')) {
      this.logger.warn('OpenRouter 同步正在进行中，跳过');
      return this.openrouterReport!;
    }

    try {
      const startedAt = new Date();
      const result: SyncResult = { source: 'openrouter', total: 0, created: 0, updated: 0, skipped: 0, errors: [] };

      const resp = await fetch(OPENROUTER_API, {
        headers: { 'HTTP-Referer': 'https://cdzl.dev' },
        signal: AbortSignal.timeout(30000),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      const body = await resp.json() as any;
      const models = body.data || [];

      for (const m of models) {
        result.total++;
        try {
          const name = m.id;
          if (!name) continue;

          const existing = await this.modelsService.findByName(name);

          // 解析价格（OpenRouter 用字符串，单位 USD/token）
          const priceInput = m.pricing?.prompt ? parseFloat(m.pricing.prompt) * 1_000_000 : undefined;
          const priceOutput = m.pricing?.completion ? parseFloat(m.pricing.completion) * 1_000_000 : undefined;

          // 解析能力标签
          const features: string[] = [];
          if (m.supported_parameters?.includes('tools') || m.supported_parameters?.includes('functions')) features.push('function_calling');
          if (m.architecture?.modality?.includes('image')) features.push('vision');
          if (m.context_length >= 128000) features.push('long_context');

          // 模型描述
          const description = m.description || undefined;

          // 上下文长度
          const maxContext = m.context_length || undefined;

          if (existing) {
            // 更新：只更新空字段，不覆盖已有数据
            let changed = false;
            if (!existing.description && description) { existing.description = description; changed = true; }
            if (!existing.maxContext && maxContext) { existing.maxContext = maxContext; changed = true; }
            if (!existing.priceInput && priceInput) { existing.priceInput = priceInput; changed = true; }
            if (!existing.priceOutput && priceOutput) { existing.priceOutput = priceOutput; changed = true; }
            if (features.length > 0 && !existing.features) { existing.features = JSON.stringify(features); changed = true; }
            if (changed) {
              await this.modelsService.upsertModels([existing]);
              result.updated++;
            } else {
              result.skipped++;
            }
          } else {
            await this.modelsService.upsertModels([{
              name,
              type: this.classifyType(name),
              provider: this.extractProvider(name),
              priceInput,
              priceOutput,
              maxContext,
              description,
              features: features.length > 0 ? JSON.stringify(features) : undefined,
              status: 1,
            }]);
            result.created++;
          }
        } catch (err: any) {
          result.errors.push(`${m.id || 'unknown'}: ${err.message}`);
        }
      }

      const finishedAt = new Date();
      this.openrouterReport = {
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        duration: finishedAt.getTime() - startedAt.getTime(),
        results: [result],
        totalModels: result.total,
        totalCreated: result.created,
        totalUpdated: result.updated,
        totalSkipped: result.skipped,
        totalErrors: result.errors.length,
      };

      this.logger.log(
        `OpenRouter 同步完成: ${result.total} models, ${result.created} new, ${result.updated} updated, ${result.errors.length} errors, ${this.openrouterReport.duration}ms`,
      );
      return this.openrouterReport;
    } finally {
      this.releaseLock('openrouter');
    }
  }

  /**
   * 手动导入模型（CSV 或 JSON）
   * CSV 格式: name,type,provider,priceInput,priceOutput,maxContext,description,features
   * JSON 格式: [{ name, type, provider, ... }]
   */
  async importModels(data: string, format: 'csv' | 'json'): Promise<SyncResult> {
    const result: SyncResult = { source: `manual-${format}`, total: 0, created: 0, updated: 0, skipped: 0, errors: [] };

    try {
      let models: Partial<Model>[] = [];

      if (format === 'json') {
        models = JSON.parse(data);
        if (!Array.isArray(models)) models = [models];
      } else {
        // CSV 解析
        const lines = data.trim().split('\n');
        if (lines.length < 2) throw new Error('CSV 至少需要表头 + 1 行数据');

        const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(',').map(v => v.trim());
          const row: Record<string, string> = {};
          headers.forEach((h, idx) => { row[h] = values[idx] || ''; });

          if (!row.name) {
            result.errors.push(`行 ${i + 1}: 缺少 name`);
            continue;
          }

          models.push({
            name: row.name,
            type: row.type || this.classifyType(row.name),
            provider: row.provider || this.extractProvider(row.name),
            priceInput: row.priceinput ? parseFloat(row.priceinput) : undefined,
            priceOutput: row.priceoutput ? parseFloat(row.priceoutput) : undefined,
            maxContext: row.maxcontext ? parseInt(row.maxcontext) : undefined,
            description: row.description || undefined,
            features: row.features || undefined,
            status: 1,
          });
        }
      }

      for (const m of models) {
        result.total++;
        try {
          if (!m.name) {
            result.errors.push('缺少 name 字段');
            continue;
          }
          const existing = await this.modelsService.findByName(m.name);
          if (existing) {
            Object.assign(existing, m);
            await this.modelsService.upsertModels([existing]);
            result.updated++;
          } else {
            await this.modelsService.upsertModels([{ ...m, status: 1 }]);
            result.created++;
          }
        } catch (err: any) {
          result.errors.push(`${m.name}: ${err.message}`);
        }
      }
    } catch (err: any) {
      result.errors.push(`解析失败: ${err.message}`);
    }

    this.logger.log(`手动导入完成: ${result.total} models, ${result.created} new, ${result.updated} updated, ${result.errors.length} errors`);
    return result;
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
