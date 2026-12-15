import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomModel, CustomModelStatus } from './custom-model.entity';
import { ProviderLabel } from './provider-label.entity';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { AbilitiesService } from '../abilities/abilities.service';

@Injectable()
export class CustomModelService {
  private readonly logger = new Logger(CustomModelService.name);

  constructor(
    @InjectRepository(CustomModel)
    private readonly modelRepo: Repository<CustomModel>,
    @InjectRepository(ProviderLabel)
    private readonly providerLabelRepo: Repository<ProviderLabel>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(Token)
    private readonly tokenRepo: Repository<Token>,
    private readonly abilitiesService: AbilitiesService,
  ) {}

  async findAll(params?: {
    page?: number;
    pageSize?: number;
    query?: string;
    type?: string;
    baseUrl?: string;
    status?: number;
  }): Promise<{ data: CustomModel[]; total: number; page: number; pageSize: number }> {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 200);
    const qb = this.modelRepo.createQueryBuilder('model');

    if (params?.query) {
      qb.andWhere('(model.name LIKE :q OR model."baseUrl" LIKE :q OR model.description LIKE :q)', {
        q: `%${params.query}%`,
      });
    }
    if (params?.type) {
      qb.andWhere('model.type = :type', { type: params.type });
    }
    if (params?.baseUrl) {
      qb.andWhere('model."baseUrl" = :baseUrl', { baseUrl: params.baseUrl });
    }
    if (params?.status !== undefined) {
      qb.andWhere('model.status = :status', { status: params.status });
    }

    qb.orderBy('model.sortOrder', 'DESC').addOrderBy('model.id', 'DESC');
    qb.skip((page - 1) * pageSize).take(pageSize);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async findOne(id: number): Promise<CustomModel> {
    const model = await this.modelRepo.findOne({ where: { id } });
    if (!model) throw new NotFoundException(`模型 #${id} 不存在`);
    return model;
  }

  async findByName(name: string): Promise<CustomModel | null> {
    return this.modelRepo.findOne({ where: { name } });
  }

  async create(data: Partial<CustomModel>): Promise<CustomModel> {
    // 检查重名
    if (data.name) {
      const existing = await this.findByName(data.name);
      if (existing) {
        throw new Error(`模型 "${data.name}" 已存在`);
      }
    }

    const model = this.modelRepo.create({ source: 'manual', ...data });
    const saved = await this.modelRepo.save(model);
    this.logger.log(`创建自定义模型: ${saved.name} (${saved.baseUrl})`);

    // 新登记的模型可能让原本被白名单拦住的渠道恢复路由
    await this.refreshAffectedChannels([saved.name]);

    return saved;
  }

  async update(id: number, data: Partial<CustomModel>): Promise<CustomModel> {
    const model = await this.findOne(id);
    const oldName = model.name;

    // 名称变更时检查重名
    if (data.name && data.name !== model.name) {
      const existing = await this.findByName(data.name);
      if (existing) {
        throw new Error(`模型 "${data.name}" 已存在`);
      }
    }

    Object.assign(model, data);
    const saved = await this.modelRepo.save(model);
    this.logger.log(`更新自定义模型: ${saved.name} (ID: ${saved.id})`);

    // 名称变更时，同步渠道与令牌里的引用
    if (data.name && data.name !== oldName) {
      await this.syncChannelsAfterRename(oldName, data.name);
      await this.syncTokensAfterRename(oldName, data.name);
      await this.refreshAffectedChannels([oldName, data.name]);
    } else {
      // 即使没改名，baseUrl / status 变化也会影响白名单与路由
      await this.refreshAffectedChannels([saved.name]);
    }

    return saved;
  }

  async remove(id: number): Promise<void> {
    const model = await this.findOne(id);
    const modelName = model.name;

    // 先记下引用了该模型的渠道，等 models 字段清理完再重建它们的 Ability
    const affected = await this.findChannelsUsing([modelName]);

    await this.modelRepo.remove(model);
    this.logger.log(`删除自定义模型: ${modelName} (ID: ${id})`);

    // 同步移除渠道与令牌中的引用
    await this.syncChannelsAfterDelete(modelName);
    await this.syncTokensAfterDelete(modelName);

    await this.abilitiesService.invalidateWhitelist();
    for (const ch of affected) {
      const fresh = await this.channelRepo.findOne({ where: { id: ch.id } });
      if (fresh) await this.abilitiesService.rebuildAbilities(fresh);
    }
    if (affected.length > 0) {
      this.logger.warn(`已重建 ${affected.length} 个渠道的 Ability（模型 "${modelName}" 已删除）`);
    }
  }

  async toggleStatus(id: number): Promise<CustomModel> {
    const model = await this.findOne(id);
    model.status = model.status === CustomModelStatus.ENABLED
      ? CustomModelStatus.DISABLED
      : CustomModelStatus.ENABLED;
    const saved = await this.modelRepo.save(model);
    this.logger.log(`模型状态: ${saved.name} -> ${saved.status === 1 ? '启用' : '禁用'}`);

    // 启用/禁用直接影响白名单，必须重建引用它的渠道
    await this.refreshAffectedChannels([saved.name]);

    return saved;
  }

  /**
   * 提供商统计：按 Base URL 分组。
   * 返回 name/label 用于展示（品牌名或主机名），baseUrl 用于筛选（前端把它作为 provider 参数回传，
   * 与 findAll 的 baseUrl 精确匹配保持一致），不再把整条 Base URL 当提供商名直接展示。
   */
  async getProviderStats(): Promise<
    { name: string; label: string; baseUrl: string; count: number }[]
  > {
    const rows = await this.modelRepo
      .createQueryBuilder('model')
      .select('model."baseUrl"', 'baseUrl')
      .addSelect('COUNT(1)', 'count')
      .where('model.status = :status', { status: 1 })
      .groupBy('model."baseUrl"')
      .orderBy('count', 'DESC')
      .getRawMany<{ baseUrl: string; count: string }>();

    const overrides = await this.providerLabelRepo.find();
    const overrideMap = new Map(overrides.map((o) => [o.baseUrl, o.label]));

    return rows.map((row) => {
      const label = overrideMap.get(row.baseUrl) || this.providerLabel(row.baseUrl);
      return {
        name: label,
        label,
        baseUrl: row.baseUrl,
        count: Number(row.count) || 0,
      };
    });
  }

  /**
   * 修改提供商的显示名称（按 Base URL 生效，影响该 Base URL 下全部模型）。
   * label 留空/空白时删除覆盖，恢复默认推导名。
   */
  async setProviderLabel(
    baseUrl: string | undefined,
    label: string | undefined,
  ): Promise<{ baseUrl: string; label: string }> {
    const rawBaseUrl = (baseUrl || '').trim();
    if (!rawBaseUrl) {
      throw new BadRequestException('baseUrl 不能为空');
    }
    const exists = await this.modelRepo.count({ where: { baseUrl: rawBaseUrl } });
    if (!exists) {
      throw new NotFoundException(`未找到 Base URL 为 ${rawBaseUrl} 的模型`);
    }

    const trimmed = (label || '').trim();
    if (!trimmed) {
      await this.providerLabelRepo.delete({ baseUrl: rawBaseUrl });
      return { baseUrl: rawBaseUrl, label: this.providerLabel(rawBaseUrl) };
    }
    if (trimmed.length > 60) {
      throw new BadRequestException('提供商名称最长 60 个字符');
    }

    await this.providerLabelRepo.upsert(
      { baseUrl: rawBaseUrl, label: trimmed },
      ['baseUrl'],
    );
    this.logger.log(`提供商显示名: ${rawBaseUrl} -> ${trimmed}`);
    return { baseUrl: rawBaseUrl, label: trimmed };
  }

  /** 由 Base URL 推导提供商展示名：已知厂商用品牌名，内网地址标「本地」，其余退回主机名 */
  private providerLabel(baseUrl: string): string {
    const raw = (baseUrl || '').trim();
    if (!raw) return '未知';

    let host = '';
    try {
      host = new URL(raw).hostname.toLowerCase();
    } catch {
      host = raw.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
    }
    if (!host) return raw;

    const knownHosts: Record<string, string> = {
      'token.sensenova.cn': 'SenseNova 商汤',
      'api.openai.com': 'OpenAI',
      'api.anthropic.com': 'Anthropic',
      'api.deepseek.com': 'DeepSeek',
      'api.moonshot.cn': '月之暗面',
      'open.bigmodel.cn': '智谱 GLM',
      'dashscope.aliyuncs.com': '阿里通义',
      'ark.cn-beijing.volces.com': '火山方舟',
      'api.minimax.chat': 'MiniMax',
      'api.mistral.ai': 'Mistral',
      'openrouter.ai': 'OpenRouter',
      'api.groq.com': 'Groq',
      'api.x.ai': 'xAI',
      'generativelanguage.googleapis.com': 'Google Gemini',
    };
    if (knownHosts[host]) return knownHosts[host];

    const knownKeywords: Array<[string, string]> = [
      ['sensenova', 'SenseNova 商汤'],
      ['openai', 'OpenAI'],
      ['anthropic', 'Anthropic'],
      ['deepseek', 'DeepSeek'],
      ['moonshot', '月之暗面'],
      ['bigmodel', '智谱 GLM'],
      ['aliyuncs', '阿里通义'],
      ['volces', '火山方舟'],
      ['minimax', 'MiniMax'],
      ['mistral', 'Mistral'],
      ['openrouter', 'OpenRouter'],
      ['googleapis', 'Google'],
      ['groq', 'Groq'],
    ];
    for (const [keyword, label] of knownKeywords) {
      if (host.includes(keyword)) return label;
    }

    const hostNoPort = host.split(':')[0];
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostNoPort) || hostNoPort === 'localhost') {
      return `本地 · ${hostNoPort}`;
    }
    return host;
  }

  // ============ 内部工具 ============

  /** 解析渠道的 models 字段（JSON 数组或逗号分隔） */
  private parseChannelModels(raw: string | null | undefined): string[] {
    const trimmed = (raw || '').trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((m: any) => String(m).trim()).filter(Boolean);
        }
      } catch {
        // 解析失败则按逗号分隔处理
      }
    }
    return trimmed.split(',').map((m) => m.trim()).filter(Boolean);
  }

  /** 找出 models 字段中精确包含任一模型名的渠道 */
  private async findChannelsUsing(names: string[]): Promise<Channel[]> {
    const targets = new Set(names.filter(Boolean));
    if (targets.size === 0) return [];
    const channels = await this.channelRepo.find();
    return channels.filter((ch) =>
      this.parseChannelModels(ch.models).some((m) => targets.has(m)),
    );
  }

  /**
   * 模型库变动后：失效白名单缓存，并重建受影响渠道的 Ability
   * （目录导入 CatalogService.importModels 也会调用）
   */
  async refreshAffectedChannels(names: string[]): Promise<void> {
    await this.abilitiesService.invalidateWhitelist();
    const channels = await this.findChannelsUsing(names);
    for (const ch of channels) {
      await this.abilitiesService.rebuildAbilities(ch);
      this.logger.log(`模型库变动，已重建渠道 "${ch.name}" (#${ch.id}) 的 Ability`);
    }
  }

  /**
   * 模型重命名时，同步更新所有引用了旧模型名的渠道 models 字段
   */
  private async syncChannelsAfterRename(oldName: string, newName: string): Promise<void> {
    const channels = await this.channelRepo
      .createQueryBuilder('ch')
      .where('ch.models LIKE :oldName', { oldName: `%${oldName}%` })
      .getMany();

    if (channels.length === 0) {
      this.logger.log(`没有渠道引用模型 "${oldName}"，跳过同步`);
      return;
    }

    for (const ch of channels) {
      if (!ch.models) continue;
      const modelList = ch.models.split(',').map(m => m.trim());
      const updated = modelList.map(m => (m === oldName ? newName : m));
      ch.models = updated.join(',');
      await this.channelRepo.save(ch);
      this.logger.log(`渠道 "${ch.name}" (#${ch.id}) 的模型已更新: ${oldName} -> ${newName}`);
    }

    this.logger.log(`共同步 ${channels.length} 个渠道的模型引用: ${oldName} -> ${newName}`);
  }

  /**
   * 模型删除时，从所有引用了该模型名的渠道 models 中移除
   */
  private async syncChannelsAfterDelete(modelName: string): Promise<void> {
    const channels = await this.channelRepo
      .createQueryBuilder('ch')
      .where('ch.models LIKE :modelName', { modelName: `%${modelName}%` })
      .getMany();

    if (channels.length === 0) {
      this.logger.log(`没有渠道引用模型 "${modelName}"，跳过同步`);
      return;
    }

    let touched = 0;
    for (const ch of channels) {
      if (!ch.models) continue;
      const modelList = ch.models.split(',').map(m => m.trim());
      const updated = modelList.filter(m => m !== modelName);
      if (updated.length !== modelList.length) {
        ch.models = updated.join(',');
        await this.channelRepo.save(ch);
        touched++;
        this.logger.warn(`渠道 "${ch.name}" (#${ch.id}) 已移除被删除的模型: ${modelName}`);
      }
    }

    this.logger.warn(`检查 ${channels.length} 个渠道，其中 ${touched} 个移除了模型 "${modelName}"`);
  }

  /**
   * 模型重命名时，同步更新所有引用了旧模型名的 Token.models 字段
   */
  private async syncTokensAfterRename(oldName: string, newName: string): Promise<void> {
    const tokens = await this.tokenRepo
      .createQueryBuilder('tk')
      .where('tk.models LIKE :oldName', { oldName: `%${oldName}%` })
      .getMany();

    if (tokens.length === 0) {
      this.logger.log(`没有令牌引用模型 "${oldName}"，跳过同步`);
      return;
    }

    for (const tk of tokens) {
      if (!tk.models) continue;
      const modelList = tk.models.split(',').map(m => m.trim());
      const updated = modelList.map(m => (m === oldName ? newName : m));
      tk.models = updated.join(',');
      await this.tokenRepo.save(tk);
      this.logger.log(`令牌 "${tk.name}" (#${tk.id}) 的模型已更新: ${oldName} -> ${newName}`);
    }

    this.logger.log(`共同步 ${tokens.length} 个令牌的模型引用: ${oldName} -> ${newName}`);
  }

  /**
   * 模型删除时，从所有引用了该模型名的 Token.models 中移除
   */
  private async syncTokensAfterDelete(modelName: string): Promise<void> {
    const tokens = await this.tokenRepo
      .createQueryBuilder('tk')
      .where('tk.models LIKE :modelName', { modelName: `%${modelName}%` })
      .getMany();

    if (tokens.length === 0) {
      this.logger.log(`没有令牌引用模型 "${modelName}"，跳过同步`);
      return;
    }

    let touched = 0;
    for (const tk of tokens) {
      if (!tk.models) continue;
      const modelList = tk.models.split(',').map(m => m.trim());
      const updated = modelList.filter(m => m !== modelName);
      if (updated.length !== modelList.length) {
        tk.models = updated.join(',');
        await this.tokenRepo.save(tk);
        touched++;
        this.logger.warn(`令牌 "${tk.name}" (#${tk.id}) 已移除被删除的模型: ${modelName}`);
      }
    }

    this.logger.warn(`检查 ${tokens.length} 个令牌，其中 ${touched} 个移除了模型 "${modelName}"`);
  }
}
