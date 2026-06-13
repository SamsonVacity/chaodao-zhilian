import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Rate } from './rate.entity';
import { CreateRateDto, UpdateRateDto } from './dto/rate.dto';

/** 默认费率表 (每百万 token，USD) */
const DEFAULT_RATES: Array<{ model: string; inputRate: number; outputRate: number }> = [
  // OpenAI
  { model: 'gpt-4o', inputRate: 2.5, outputRate: 10.0 },
  { model: 'gpt-4o-mini', inputRate: 0.15, outputRate: 0.6 },
  { model: 'gpt-4-turbo', inputRate: 10.0, outputRate: 30.0 },
  { model: 'gpt-3.5-turbo', inputRate: 0.5, outputRate: 1.5 },
  { model: 'o1', inputRate: 15.0, outputRate: 60.0 },
  { model: 'o1-mini', inputRate: 3.0, outputRate: 12.0 },
  { model: 'o1-pro', inputRate: 150.0, outputRate: 600.0 },
  { model: 'o3', inputRate: 10.0, outputRate: 40.0 },
  { model: 'o3-mini', inputRate: 1.1, outputRate: 4.4 },
  { model: 'o4-mini', inputRate: 1.1, outputRate: 4.4 },
  { model: 'gpt-4.1', inputRate: 2.0, outputRate: 8.0 },
  { model: 'gpt-4.1-mini', inputRate: 0.4, outputRate: 1.6 },
  { model: 'gpt-4.1-nano', inputRate: 0.1, outputRate: 0.4 },
  // Anthropic
  { model: 'claude-sonnet-4-20250514', inputRate: 3.0, outputRate: 15.0 },
  { model: 'claude-3-5-sonnet', inputRate: 3.0, outputRate: 15.0 },
  { model: 'claude-3-5-haiku', inputRate: 0.8, outputRate: 4.0 },
  { model: 'claude-3-opus', inputRate: 15.0, outputRate: 75.0 },
  { model: 'claude-3-haiku', inputRate: 0.25, outputRate: 1.25 },
  // DeepSeek
  { model: 'deepseek-chat', inputRate: 0.14, outputRate: 0.28 },
  { model: 'deepseek-coder', inputRate: 0.14, outputRate: 0.28 },
  { model: 'deepseek-reasoner', inputRate: 0.55, outputRate: 2.19 },
  // Google
  { model: 'gemini-2.0-flash', inputRate: 0.1, outputRate: 0.4 },
  { model: 'gemini-2.0-pro', inputRate: 1.25, outputRate: 10.0 },
  { model: 'gemini-1.5-pro', inputRate: 3.5, outputRate: 10.5 },
  { model: 'gemini-1.5-flash', inputRate: 0.075, outputRate: 0.3 },
  // Qwen
  { model: 'qwen-turbo', inputRate: 0.06, outputRate: 0.06 },
  { model: 'qwen-plus', inputRate: 0.4, outputRate: 1.2 },
  { model: 'qwen-max', inputRate: 2.4, outputRate: 9.6 },
  { model: 'qwen3-235b-a22b', inputRate: 0.06, outputRate: 0.24 },
  // Mistral
  { model: 'mistral-large-latest', inputRate: 2.0, outputRate: 6.0 },
  { model: 'mistral-small-latest', inputRate: 0.1, outputRate: 0.3 },
];

@Injectable()
export class RatesService implements OnModuleInit {
  private readonly logger = new Logger(RatesService.name);

  constructor(
    @InjectRepository(Rate)
    private readonly rateRepo: Repository<Rate>,
  ) {}

  /** 模块初始化时插入默认费率（如表为空） */
  async onModuleInit() {
    const count = await this.rateRepo.count();
    if (count === 0) {
      const rates = DEFAULT_RATES.map((r) =>
        this.rateRepo.create({ ...r, enabled: true }),
      );
      await this.rateRepo.save(rates);
      this.logger.log(`初始化默认费率表: ${rates.length} 个模型`);
    }
  }

  async findAll(params?: { page?: number; pageSize?: number; model?: string }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 50, 200);
    const qb = this.rateRepo.createQueryBuilder('rate');
    if (params?.model) {
      qb.andWhere('rate.model LIKE :m', { m: `%${params.model}%` });
    }
    qb.orderBy('rate.model', 'ASC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async findOne(id: number): Promise<Rate> {
    const rate = await this.rateRepo.findOne({ where: { id } });
    if (!rate) throw new NotFoundException(`费率 #${id} 不存在`);
    return rate;
  }

  /**
   * 查找模型的费率
   * 优先级：指定渠道 > 指定分组 > 全局默认
   */
  async findRate(model: string, channelId?: number, group?: string): Promise<Rate | null> {
    const qb = this.rateRepo.createQueryBuilder('rate')
      .where('rate.model = :model', { model })
      .andWhere('rate.enabled = true');

    // 1. 查找指定渠道的费率
    if (channelId) {
      const channelRate = await qb.clone()
        .andWhere('rate.channelId = :channelId', { channelId })
        .getOne();
      if (channelRate) return channelRate;
    }

    // 2. 查找指定分组的费率
    if (group) {
      const groupRate = await qb.clone()
        .andWhere('rate.group = :group', { group })
        .andWhere('rate.channelId IS NULL')
        .getOne();
      if (groupRate) return groupRate;
    }

    // 3. 全局默认费率
    return qb.clone()
      .andWhere('rate.channelId IS NULL')
      .andWhere('rate.group IS NULL')
      .getOne();
  }

  /**
   * 计算请求费用 (USD)
   * cost = (inputTokens * inputRate + outputTokens * outputRate) / 1_000_000
   */
  calculateCost(
    model: string,
    inputTokens: number,
    outputTokens: number,
    rate: Rate | null,
  ): number {
    if (!rate) return 0;
    return (inputTokens * rate.inputRate + outputTokens * rate.outputRate) / 1_000_000;
  }

  async create(dto: CreateRateDto): Promise<Rate> {
    const rate = this.rateRepo.create({
      model: dto.model,
      inputRate: dto.inputRate ?? 0,
      outputRate: dto.outputRate ?? 0,
      channelId: dto.channelId ?? null,
      group: dto.group ?? null,
      remark: dto.remark ?? null,
      enabled: true,
    } as Rate);
    return this.rateRepo.save(rate as Rate);
  }

  async update(id: number, dto: UpdateRateDto): Promise<Rate> {
    const rate = await this.findOne(id);
    if (dto.inputRate !== undefined) rate.inputRate = dto.inputRate;
    if (dto.outputRate !== undefined) rate.outputRate = dto.outputRate;
    if (dto.channelId !== undefined) rate.channelId = dto.channelId;
    if (dto.group !== undefined) rate.group = dto.group;
    if (dto.enabled !== undefined) rate.enabled = dto.enabled;
    if (dto.remark !== undefined) rate.remark = dto.remark;
    return this.rateRepo.save(rate);
  }

  async remove(id: number): Promise<void> {
    const rate = await this.findOne(id);
    await this.rateRepo.remove(rate);
  }
}
