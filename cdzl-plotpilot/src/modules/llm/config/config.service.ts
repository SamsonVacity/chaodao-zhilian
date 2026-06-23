import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmConfigMeta } from '../entities/llm-config-meta.entity';
import { EmbeddingConfig } from '../entities/embedding-config.entity';

@Injectable()
export class LlmConfigService {
  private readonly logger = new Logger(LlmConfigService.name);

  constructor(
    @InjectRepository(LlmConfigMeta)
    private readonly metaRepository: Repository<LlmConfigMeta>,
    @InjectRepository(EmbeddingConfig)
    private readonly embeddingRepository: Repository<EmbeddingConfig>,
  ) {}

  // ========== Config Meta ==========

  async getAllMeta(userId: string): Promise<LlmConfigMeta[]> {
    return this.metaRepository.find({ where: { userId } });
  }

  async getMeta(userId: string, key: string): Promise<LlmConfigMeta> {
    const meta = await this.metaRepository.findOne({ where: { userId, key } });
    if (!meta) {
      throw new NotFoundException(`Config meta key "${key}" not found`);
    }
    return meta;
  }

  async setMeta(userId: string, key: string, value: string): Promise<LlmConfigMeta> {
    let meta = await this.metaRepository.findOne({ where: { userId, key } });
    if (meta) {
      meta.value = value;
    } else {
      meta = this.metaRepository.create({ userId, key, value });
    }
    return this.metaRepository.save(meta);
  }

  async deleteMeta(userId: string, key: string): Promise<void> {
    const result = await this.metaRepository.delete({ userId, key });
    if (result.affected === 0) {
      throw new NotFoundException(`Config meta key "${key}" not found`);
    }
  }

  // ========== Embedding Config ==========

  async getEmbeddingConfig(userId: string): Promise<EmbeddingConfig> {
    const config = await this.embeddingRepository.findOne({ where: { userId, id: 'default' } });
    if (!config) {
      throw new NotFoundException('Embedding config not found');
    }
    return config;
  }

  async updateEmbeddingConfig(
    userId: string,
    dto: Partial<EmbeddingConfig>,
  ): Promise<EmbeddingConfig> {
    let config = await this.embeddingRepository.findOne({ where: { userId, id: 'default' } });
    if (!config) {
      config = this.embeddingRepository.create({ userId, id: 'default', ...dto });
    } else {
      Object.assign(config, dto);
    }
    return this.embeddingRepository.save(config);
  }

  // ========================================================================
  // P1 补强：LLM 配置管理增强
  // ========================================================================

  /**
   * 批量设置配置
   */
  async setMetaBatch(userId: string, entries: Record<string, string>): Promise<{ updated: number }> {
    let updated = 0;
    for (const [key, value] of Object.entries(entries)) {
      await this.setMeta(userId, key, value);
      updated++;
    }
    return { updated };
  }

  /**
   * 获取所有配置（键值对形式，方便前端使用）
   */
  async getAllMetaAsMap(userId: string): Promise<Record<string, string>> {
    const metas = await this.metaRepository.find({ where: { userId } });
    const map: Record<string, string> = {};
    for (const m of metas) {
      map[m.key] = m.value;
    }
    return map;
  }

  /**
   * 按前缀过滤配置
   */
  async getMetaByPrefix(userId: string, prefix: string): Promise<Record<string, string>> {
    const metas = await this.metaRepository.find({ where: { userId } });
    const result: Record<string, string> = {};
    for (const m of metas) {
      if (m.key.startsWith(prefix)) {
        result[m.key] = m.value;
      }
    }
    return result;
  }

  /**
   * 获取 LLM 调用配置（从配置中心组装）
   */
  async getLlmCallConfig(userId: string): Promise<{
    defaultModel: string;
    defaultTemperature: number;
    defaultMaxTokens: number;
    timeoutSeconds: number;
    retryCount: number;
  }> {
    const metas = await this.getAllMetaAsMap(userId);
    return {
      defaultModel: metas['llm.default_model'] || 'gpt-4',
      defaultTemperature: parseFloat(metas['llm.default_temperature'] || '0.7'),
      defaultMaxTokens: parseInt(metas['llm.default_max_tokens'] || '4096', 10),
      timeoutSeconds: parseInt(metas['llm.timeout_seconds'] || '60', 10),
      retryCount: parseInt(metas['llm.retry_count'] || '3', 10),
    };
  }

  /**
   * 导出配置（用于备份/迁移）
   */
  async exportConfig(userId: string): Promise<{ meta: Record<string, string>; embedding: EmbeddingConfig | null }> {
    const meta = await this.getAllMetaAsMap(userId);
    let embedding: EmbeddingConfig | null = null;
    try {
      embedding = await this.getEmbeddingConfig(userId);
    } catch {
      // embedding config may not exist
    }
    return { meta, embedding };
  }

  /**
   * 导入配置
   */
  async importConfig(userId: string, config: { meta?: Record<string, string>; embedding?: Partial<EmbeddingConfig> }): Promise<{ imported: number }> {
    let imported = 0;
    if (config.meta) {
      for (const [key, value] of Object.entries(config.meta)) {
        await this.setMeta(userId, key, value);
        imported++;
      }
    }
    if (config.embedding) {
      await this.updateEmbeddingConfig(userId, config.embedding);
      imported++;
    }
    return { imported };
  }

  /**
   * 获取写作相关配置
   */
  async getWritingConfig(userId: string): Promise<{
    defaultWordBudget: number;
    autoSaveIntervalMinutes: number;
    maxChapterLength: number;
    enableAutoForeshadow: boolean;
  }> {
    const metas = await this.getAllMetaAsMap(userId);
    return {
      defaultWordBudget: parseInt(metas['writing.default_word_budget'] || '3000', 10),
      autoSaveIntervalMinutes: parseInt(metas['writing.auto_save_interval'] || '5', 10),
      maxChapterLength: parseInt(metas['writing.max_chapter_length'] || '10000', 10),
      enableAutoForeshadow: metas['writing.auto_foreshadow'] !== 'false',
    };
  }
}
