import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { fetchProxy } from '../common/outbound-proxy';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from './channel.entity';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';
import { AbilitiesService } from '../abilities/abilities.service';
import { CryptoService } from '../common/crypto.service';
import { ChannelHealthService } from './channel-health.service';
import { getDefaultBaseUrl, normalizeBaseUrl } from '../common/providers';

/** 掩码 API Key：保留前4位和后4位，中间用 **** 替换 */
function maskKey(key: string | null): string {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return key.slice(0, 4) + '****' + key.slice(-4);
}

/** 深拷贝渠道并掩码 key 字段（先解密再掩码） */
function maskChannelKey(channel: Channel, cryptoService?: CryptoService): any {
  const copy = { ...channel };
  if (cryptoService) {
    copy.key = maskKey(cryptoService.decrypt(copy.key));
  } else {
    copy.key = maskKey(copy.key);
  }
  return copy;
}

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly abilitiesService: AbilitiesService,
    private readonly cryptoService: CryptoService,
    private readonly channelHealthService: ChannelHealthService,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number; query?: string }): Promise<{ data: any[]; total: number }> {
    const page = params?.page || 1;
    const pageSize = params?.pageSize || 20;
    const qb = this.channelRepo.createQueryBuilder('ch');
    if (params?.query) {
      qb.andWhere('ch.name LIKE :q', { q: `%${params.query}%` });
    }
    qb.orderBy('ch.priority', 'DESC').addOrderBy('ch.id', 'DESC');
    qb.skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    const crypto = this.cryptoService;
    return { data: data.map(ch => maskChannelKey(ch, crypto)), total };
  }

  async findOne(id: number, decryptKey = false): Promise<Channel> {
    const channel = await this.channelRepo.findOne({ where: { id } });
    if (!channel) throw new NotFoundException(`渠道 #${id} 不存在`);
    if (decryptKey && channel.key) {
      channel.key = this.cryptoService.decrypt(channel.key);
    }
    return channel;
  }

  /** 返回给前端的渠道详情（掩码 key） */
  async findOneMasked(id: number): Promise<any> {
    const channel = await this.findOne(id);
    return maskChannelKey(channel, this.cryptoService);
  }

  async create(dto: CreateChannelDto): Promise<any> {
    const data = { ...dto } as any;
    if (data.key && this.cryptoService.isEnabled()) {
      data.key = this.cryptoService.encrypt(data.key);
    }
    const channel = this.channelRepo.create(data);
    const saved = (await this.channelRepo.save(channel)) as unknown as Channel;
    this.logger.log(`创建渠道: ${saved.name} (ID: ${saved.id})`);

    // 自动重建 Ability；unregistered 为未在模型列表登记的模型名（白名单 warn 模式下仅提示）
    const unregistered = await this.abilitiesService.rebuildAbilities(saved);

    return { ...maskChannelKey(saved, this.cryptoService), unregistered };
  }

  async update(id: number, dto: UpdateChannelDto): Promise<any> {
    const channel = await this.findOne(id, true);
    const data = { ...dto } as any;
    if (data.key && this.cryptoService.isEnabled()) {
      data.key = this.cryptoService.encrypt(data.key);
    }
    Object.assign(channel, data);
    const saved = await this.channelRepo.save(channel);
    this.logger.log(`更新渠道: ${saved.name} (ID: ${saved.id})`);

    // 自动重建 Ability；unregistered 为未在模型列表登记的模型名
    const unregistered = await this.abilitiesService.rebuildAbilities(saved);

    return { ...maskChannelKey(saved, this.cryptoService), unregistered };
  }

  async remove(id: number): Promise<void> {
    const channel = await this.findOne(id);
    await this.channelRepo.remove(channel);
    this.logger.log(`删除渠道: ${channel.name} (ID: ${id})`);

    // 清理 Ability
    await this.abilitiesService.removeAbilities(id);
  }

  async testConnection(id: number): Promise<{ success: boolean; message: string; latency?: number }> {
    const channel = await this.findOne(id);
    const startTime = Date.now();

    try {
      const rawBaseUrl = normalizeBaseUrl(channel.baseUrl || getDefaultBaseUrl(channel.type));
      const baseUrl = rawBaseUrl.endsWith('/v1') ? rawBaseUrl : `${rawBaseUrl}/v1`;
      const testUrl = `${baseUrl}/chat/completions`;

      let models: string[] = [];
      try { models = JSON.parse(channel.models || '[]'); } catch { /* ignore */ }
      const testModel = models.length > 0 ? models[0] : 'gpt-4o-mini';

      const response = await fetchProxy(testUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.cryptoService.decrypt(channel.key)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: testModel,
          messages: [{ role: 'user', content: 'hi' }],
          max_tokens: 1,
        }),
        signal: AbortSignal.timeout(15000),
      });

      const latency = Date.now() - startTime;

      if (response.ok) {
        channel.testResult = JSON.stringify({ success: true, latency, testedAt: new Date().toISOString() });
        channel.testTime = Math.floor(Date.now() / 1000);
        channel.responseTime = latency;
        await this.channelRepo.save(channel);

        // 记录健康检查
        const healthStatus = latency < 2000 ? 'good' : latency < 5000 ? 'warning' : 'bad';
        await this.channelHealthService.recordHealthCheck({
          channelId: channel.id,
          channelName: channel.name,
          status: healthStatus,
          responseTime: latency,
          success: true,
          checkType: 'manual',
        });

        return { success: true, message: `连接成功 (${latency}ms)`, latency };
      } else {
        const errorText = await response.text();
        let errorMessage = `HTTP ${response.status}`;
        
        try {
          const errorJson = JSON.parse(errorText);
          if (errorJson.error?.message) {
            errorMessage = errorJson.error.message;
          } else if (errorJson.message) {
            errorMessage = errorJson.message;
          } else if (errorJson.error) {
            errorMessage = typeof errorJson.error === 'string' ? errorJson.error : JSON.stringify(errorJson.error);
          }
        } catch {
          // 不是 JSON，直接使用原始文本
          errorMessage = errorText.substring(0, 200);
        }
        
        // 商家只回一句「404 page not found」时，十有八九是接口地址填错，把排查方向直接告诉用户
        if (response.status === 404) {
          errorMessage = `${errorMessage}（找不到这个接口路径，请检查渠道的接口地址：填到域名或到 /v1 即可）`;
        }
        channel.testResult = JSON.stringify({ success: false, error: errorMessage, testedAt: new Date().toISOString() });
        await this.channelRepo.save(channel);

        // 记录健康检查
        await this.channelHealthService.recordHealthCheck({
          channelId: channel.id,
          channelName: channel.name,
          status: 'bad',
          responseTime: latency,
          success: false,
          errorMessage,
          checkType: 'manual',
        });

        return { success: false, message: errorMessage };
      }
    } catch (error) {
      const latency = Date.now() - startTime;
      let errMsg = error instanceof Error ? error.message : '未知错误';
      
      // 优化常见错误信息
      if (errMsg.includes('ECONNREFUSED')) {
        errMsg = '连接被拒绝，请检查地址是否正确';
      } else if (errMsg.includes('ETIMEDOUT')) {
        errMsg = '连接超时，请检查网络或地址';
      } else if (errMsg.includes('ENOTFOUND')) {
        errMsg = '域名无法解析，请检查地址';
      } else if (errMsg.includes('fetch failed')) {
        errMsg = '请求失败，请检查地址和网络';
      }
      
      channel.testResult = JSON.stringify({ success: false, error: errMsg, testedAt: new Date().toISOString() });
      await this.channelRepo.save(channel);

      // 记录健康检查
      await this.channelHealthService.recordHealthCheck({
        channelId: channel.id,
        channelName: channel.name,
        status: 'bad',
        responseTime: latency,
        success: false,
        errorMessage: errMsg,
        checkType: 'manual',
      });

      return { success: false, message: errMsg };
    }
  }

  /**
   * 从上游 GET /v1/models 拉取模型清单（不落库、不记 key）
   * 失败不抛异常，统一返回 { ok:false, error:{code,message,hint} } 供前端降级手填
   */
  async fetchUpstreamModels(params: {
    channelId?: number;
    baseUrl?: string;
    type?: string;
    key?: string;
  }): Promise<{
    ok: boolean;
    models: string[];
    count: number;
    latencyMs: number;
    error?: { code: string; message: string; hint: string };
  }> {
    const startTime = Date.now();
    const fail = (code: string, message: string, hint: string) => ({
      ok: false,
      models: [] as string[],
      count: 0,
      latencyMs: Date.now() - startTime,
      error: { code, message, hint },
    });

    let baseUrl = (params.baseUrl || '').trim();
    let type = (params.type || 'openai').trim();
    let apiKey = (params.key || '').trim();

    // 已保存的渠道：优先用库里的地址与密钥，避免前端回传明文 key
    if (params.channelId) {
      const ch = await this.findOne(Number(params.channelId), true);
      baseUrl = baseUrl || ch.baseUrl || '';
      type = ch.type || type;
      apiKey = ch.key || apiKey;
    }

    const normalized = normalizeBaseUrl(baseUrl || getDefaultBaseUrl(type));
    if (!normalized) {
      return fail('no_base_url', '未填写接口地址', '请先填写 API 地址，如 https://api.deepseek.com/v1');
    }
    const modelsUrl = normalized.endsWith('/v1') ? `${normalized}/models` : `${normalized}/v1/models`;

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) {
      if (type === 'anthropic') {
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }
    }

    try {
      const res = await fetchProxy(modelsUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(8000),
      });
      const latencyMs = Date.now() - startTime;

      if (!res.ok) {
        let detail = '';
        try { detail = (await res.text()).substring(0, 160); } catch { /* ignore */ }
        if (res.status === 401) return fail('bad_key', '接口返回 401', '密钥无效，请核对 API Key');
        if (res.status === 403) return fail('forbidden', '接口返回 403', '密钥无权访问，或被网络策略拦截');
        if (res.status === 404 || res.status === 405) {
          return fail('no_endpoint', `该地址没有 /v1/models 接口（HTTP ${res.status}）`, '这个服务不提供模型列表接口，请手动填写模型名');
        }
        return fail('http_error', `HTTP ${res.status}${detail ? `: ${detail}` : ''}`, '请检查接口地址是否填到域名或 /v1');
      }

      const payload: any = await res.json().catch(() => null);
      const models = this.extractModelIds(payload);
      if (models.length === 0) {
        return fail('empty', '接口返回成功但没有解析到模型名', '返回格式可能不兼容，请手动填写');
      }
      return { ok: true, models, count: models.length, latencyMs };
    } catch (err: any) {
      const name = err?.name || '';
      const msg = err?.message || '';
      if (name === 'TimeoutError' || name === 'AbortError' || /timeout/i.test(msg)) {
        return fail('timeout', '请求超时（8s）', '8 秒内没有响应，请检查地址或网络（服务器上访问外网需走代理）');
      }
      return fail('network_error', msg || '未知错误', '网络不可达，请检查地址或网络');
    }
  }

  /** 兼容 OpenAI(data[].id) / Anthropic(data[].id) / Gemini(models[].name) / 裸数组 */
  private extractModelIds(payload: any): string[] {
    const out = new Set<string>();
    const push = (v: any) => {
      if (typeof v !== 'string') return;
      const s = v.trim().replace(/^models\//, '');
      if (s) out.add(s);
    };
    const takeItem = (it: any) => {
      if (typeof it === 'string') return push(it);
      if (it && typeof it === 'object') push(it.id ?? it.name ?? it.model);
    };
    if (Array.isArray(payload)) {
      payload.forEach(takeItem);
    } else if (payload && typeof payload === 'object') {
      const arr = payload.data ?? payload.models ?? payload.result ?? payload.list;
      if (Array.isArray(arr)) arr.forEach(takeItem);
    }
    return Array.from(out).sort();
  }

  async testAll(): Promise<any> {
    const { data: channels } = await this.findAll();
    const CONCURRENCY = 5; // 并发数
    
    const results: any[] = [];
    const chunks: any[][] = [];
    
    // 分组
    for (let i = 0; i < channels.length; i += CONCURRENCY) {
      chunks.push(channels.slice(i, i + CONCURRENCY));
    }
    
    // 分批并行执行
    for (const chunk of chunks) {
      const chunkResults = await Promise.all(
        chunk.map(async (ch) => {
          try {
            const result = await this.testConnection(ch.id);
            return { id: ch.id, name: ch.name, ...result };
          } catch (e: any) {
            return { id: ch.id, name: ch.name, success: false, message: e.message };
          }
        })
      );
      results.push(...chunkResults);
    }
    
    return results;
  }

  private mapHttpError(statusCode: number, originalMessage: string): string {
    const httpErrors: Record<number, string> = {
      400: '请求参数有误，请检查 API Key 和配置',
      401: 'API Key 无效或已过期，请检查后重试',
      403: 'API Key 没有访问权限，请检查权限配置',
      404: '接口地址不存在，请检查 Base URL',
      429: '请求过于频繁，请稍后重试',
      500: '上游服务器内部错误，请稍后重试',
      502: '上游服务暂时不可用，请稍后重试',
      503: '上游服务维护中，请稍后重试',
      504: '上游服务响应超时，请稍后重试',
    };
    return httpErrors[statusCode] || `连接失败 (HTTP ${statusCode})`;
  }
}
