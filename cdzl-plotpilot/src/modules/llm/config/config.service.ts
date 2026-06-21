import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmConfigMeta } from '../entities/llm-config-meta.entity';
import { EmbeddingConfig } from '../entities/embedding-config.entity';

@Injectable()
export class LlmConfigService {
  constructor(
    @InjectRepository(LlmConfigMeta)
    private readonly metaRepository: Repository<LlmConfigMeta>,
    @InjectRepository(EmbeddingConfig)
    private readonly embeddingRepository: Repository<EmbeddingConfig>,
  ) {}

  // ========== Config Meta ==========

  async getAllMeta(): Promise<LlmConfigMeta[]> {
    return this.metaRepository.find();
  }

  async getMeta(key: string): Promise<LlmConfigMeta> {
    const meta = await this.metaRepository.findOne({ where: { key } });
    if (!meta) {
      throw new NotFoundException(`Config meta key "${key}" not found`);
    }
    return meta;
  }

  async setMeta(key: string, value: string): Promise<LlmConfigMeta> {
    let meta = await this.metaRepository.findOne({ where: { key } });
    if (meta) {
      meta.value = value;
    } else {
      meta = this.metaRepository.create({ key, value });
    }
    return this.metaRepository.save(meta);
  }

  async deleteMeta(key: string): Promise<void> {
    const result = await this.metaRepository.delete({ key });
    if (result.affected === 0) {
      throw new NotFoundException(`Config meta key "${key}" not found`);
    }
  }

  // ========== Embedding Config ==========

  async getEmbeddingConfig(): Promise<EmbeddingConfig> {
    const config = await this.embeddingRepository.findOne({ where: { id: 'default' } });
    if (!config) {
      throw new NotFoundException('Embedding config not found');
    }
    return config;
  }

  async updateEmbeddingConfig(
    dto: Partial<EmbeddingConfig>,
  ): Promise<EmbeddingConfig> {
    let config = await this.embeddingRepository.findOne({ where: { id: 'default' } });
    if (!config) {
      config = this.embeddingRepository.create({ id: 'default', ...dto });
    } else {
      Object.assign(config, dto);
    }
    return this.embeddingRepository.save(config);
  }
}
