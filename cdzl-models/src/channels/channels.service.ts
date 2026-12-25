import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { fetchProxy, isLocalHostname } from '../common/outbound-proxy';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from './channel.entity';
import { Log } from '../logs/log.entity';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';
import { AbilitiesService } from '../abilities/abilities.service';
import { CryptoService } from '../common/crypto.service';
import { ChannelHealthService } from './channel-health.service';
import { getDefaultBaseUrl, normalizeBaseUrl } from '../common/providers';
import { lookupProviderModelMeta, providerKeyFromBaseUrl } from './provider-model-meta';

/** 上游 /v1/models 解析出的单个模型（元数据尽量补全，缺失不影响使用） */
export interface UpstreamModelInfo {
  id: string;
  name?: string;
  /** chat | image | audio | video | embedding | multimodal */
  type: string;
  description?: string;
  contextWindow?: number;
  maxOutput?: number;
  /** 输入价格（$/1M tokens） */
  cacheMissPrice?: number;
  /** 输出价格（$/1M tokens） */
  outputPrice?: number;
  /** 图片单价（每张，计费货币） */
  imagePrice?: number;
  inputModalities?: string[];
  outputModalities?: string[];
}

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
    @InjectRepository(Log)
    private readonly logRepo: Repository<Log>,
    private readonly abilitiesService: AbilitiesService,
    private readonly cryptoService: CryptoService,
    private readonly channelHealthService: ChannelHealthService,
  ) {}

  /**
   * 手动「测试连接」写一条使用日志（type='test'）
   * 渠道测试本身是一次真实的上游调用，以前只写 channel_health_logs，
   * 使用日志页看不到，容易被误认为「测试没跑」。这里补一条可追溯的记录，
   * 失败不影响测试结果（写日志出错只告警）。
   */
  private async recordTestLog(params: {
    channel: Channel;
    model: string;
    latencyMs: number;
    statusCode?: number;
    success: boolean;
    errorMessage?: string;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  }): Promise<void> {
    try {
      const promptTokens = Number(params.usage?.prompt_tokens) || 0;
      const completionTokens = Number(params.usage?.completion_tokens) || 0;
      await this.logRepo.save(
        this.logRepo.create({
          type: 'test',
          tokenName: `渠道测试：${params.channel.name}`.slice(0, 100),
          model: params.model,
          promptTokens,
          completionTokens,
          totalTokens: Number(params.usage?.total_tokens) || promptTokens + completionTokens,
          cost: 0,
          latencyMs: params.latencyMs,
          statusCode: params.statusCode,
          success: params.success,
          errorMessage: params.errorMessage ? String(params.errorMessage).slice(0, 500) : undefined,
          tag: 'channel:test',
        }),
      );
    } catch (err) {
      this.logger.warn(`写入渠道测试日志失败: ${(err as Error)?.message}`);
    }
  }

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
    let models: string[] = [];
    try { models = JSON.parse(channel.models || '[]'); } catch { /* ignore */ }
    // 优先挑一个对话模型测，避免 models[0] 恰好是图片/视频/embedding 模型打 /chat/completions 必败
    const testModel = models.find((m) => this.inferTypeFromId(m) === 'chat') || models[0] || 'gpt-4o-mini';

    const rawBaseUrl = normalizeBaseUrl(channel.baseUrl || getDefaultBaseUrl(channel.type));
    const baseUrl = rawBaseUrl.endsWith('/v1') ? rawBaseUrl : `${rawBaseUrl}/v1`;
    const testUrl = `${baseUrl}/chat/completions`;
    let isLocal = channel.type === 'local';
    try { isLocal = isLocal || isLocalHostname(new URL(testUrl).hostname); } catch { /* 地址异常会在 fetch 报错 */ }
    const apiKey = this.cryptoService.decrypt(channel.key);

    // 一次性点击内部自动消化瞬时故障：429 资源池限流退避重试、网络抖动短退避、本地冷加载放宽单次超时。
    // 总预算 75s（前端该接口超时放宽到 90s，避免前端 15s 先超时误判失败）。鉴权/参数类 4xx 绝不重试。
    const TOTAL_BUDGET_MS = 75000;
    const sleepsFor429 = [4000, 8000, 12000, 16000];
    const sleepsFor5xx = [2000, 4000, 8000];
    const sleepsForNet = [1500, 3000, 5000];
    let httpRetries = 0;
    let timeoutCount = 0;
    let netRetries = 0;
    let attempts = 0;

    type Outcome = {
      ok: boolean;
      status?: number;
      latency: number;
      errorMessage?: string;
      usage?: any;
      kind?: 'http' | 'timeout' | 'network' | 'other';
    };
    let last: Outcome = { ok: false, latency: 0, errorMessage: '未知错误', kind: 'other' };

    for (let attempt = 1; attempt <= 8; attempt++) {
      const elapsed = Date.now() - startTime;
      if (attempt > 1 && elapsed >= TOTAL_BUDGET_MS - 2000) break;
      attempts = attempt;
      const attemptTimeoutMs = Math.min(isLocal ? 45000 : 20000, Math.max(5000, TOTAL_BUDGET_MS - elapsed));

      try {
        const t0 = Date.now();
        const response = await fetchProxy(testUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: testModel,
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 16,
          }),
          signal: AbortSignal.timeout(attemptTimeoutMs),
        });
        const latency = Date.now() - t0;

        if (response.ok) {
          let usage: any = null;
          try {
            const payload: any = await response.json();
            usage = payload?.usage || null;
          } catch { /* 非 JSON 或空响应，忽略 */ }
          last = { ok: true, status: response.status, latency, usage };
        } else {
          const errorText = await response.text();
          let errorMessage = `HTTP ${response.status}`;
          try {
            const errorJson = JSON.parse(errorText);
            if (errorJson.error?.message) errorMessage = errorJson.error.message;
            else if (errorJson.message) errorMessage = errorJson.message;
            else if (errorJson.error) {
              errorMessage = typeof errorJson.error === 'string' ? errorJson.error : JSON.stringify(errorJson.error);
            }
          } catch {
            errorMessage = errorText.substring(0, 200) || errorMessage;
          }
          if (response.status === 404) {
            errorMessage = `${errorMessage}（找不到这个接口路径，请检查渠道的接口地址：填到域名或到 /v1 即可）`;
          }
          last = { ok: false, status: response.status, latency, errorMessage, kind: 'http' };
        }
      } catch (error: any) {
        const latency = Date.now() - startTime;
        const rawMsg = error instanceof Error ? error.message : '未知错误';
        const causeCode = error?.cause?.code ? String(error.cause.code) : '';
        const isTimeout = error?.name === 'TimeoutError' || error?.name === 'AbortError' || /timeout|aborted/i.test(rawMsg);

        let errMsg = rawMsg;
        if (isTimeout) {
          errMsg = `连接超时（单次等待 ${Math.round(attemptTimeoutMs / 1000)}s 无响应${isLocal ? '，本地模型可能正在冷加载或显卡繁忙' : ''}）`;
        } else if (rawMsg.includes('ECONNREFUSED') || causeCode === 'ECONNREFUSED') {
          errMsg = '连接被拒绝，请检查地址是否正确';
        } else if (rawMsg.includes('ETIMEDOUT') || causeCode === 'ETIMEDOUT') {
          errMsg = '连接超时，请检查网络或地址';
        } else if (rawMsg.includes('ENOTFOUND') || causeCode === 'ENOTFOUND') {
          errMsg = '域名无法解析，请检查地址';
        } else if (rawMsg.includes('fetch failed')) {
          errMsg = `连接中断或网络异常（fetch failed${causeCode ? `：${causeCode}` : ''}）`;
        }
        // 只有真正可能自愈的连接类错误才重试；域名不存在/拒绝连接/证书错误属于配置或网络硬错误，直接报
        const transientNet = !/ENOTFOUND|ECONNREFUSED|CERT|SSL/i.test(`${rawMsg} ${causeCode}`)
          && /fetch failed|ECONNRESET|EPIPE|socket|UND_ERR|terminated|other side closed/i.test(`${rawMsg} ${causeCode}`);
        last = {
          ok: false,
          latency,
          errorMessage: errMsg,
          kind: isTimeout ? 'timeout' : transientNet ? 'network' : 'other',
        };
      }

      if (last.ok) break;

      let delayMs = 0;
      if (last.kind === 'http' && last.status === 429) {
        if (httpRetries < sleepsFor429.length) delayMs = sleepsFor429[httpRetries++];
      } else if (last.kind === 'http' && last.status && [500, 502, 503, 504].includes(last.status)) {
        if (httpRetries < sleepsFor5xx.length) delayMs = sleepsFor5xx[httpRetries++];
      } else if (last.kind === 'timeout') {
        const maxTimeouts = isLocal ? 2 : 1;
        if (timeoutCount < maxTimeouts && Date.now() - startTime < 40000) {
          timeoutCount++;
          delayMs = 2000;
        }
      } else if (last.kind === 'network') {
        if (netRetries < sleepsForNet.length) delayMs = sleepsForNet[netRetries++];
      }

      if (!delayMs) break;
      const remaining = TOTAL_BUDGET_MS - (Date.now() - startTime);
      if (remaining - delayMs < 3000) break;
      this.logger.log(
        `Channel #${channel.id} test transient failure (${last.status || last.kind}): ${last.errorMessage}, retry after ${delayMs}ms`,
      );
      await new Promise((r) => setTimeout(r, delayMs));
    }

    const totalMs = Date.now() - startTime;
    const retried = attempts > 1;
    const latency = last.latency || totalMs;

    if (last.ok) {
      channel.testResult = JSON.stringify({ success: true, latency, testedAt: new Date().toISOString() });
      channel.testTime = Math.floor(Date.now() / 1000);
      channel.responseTime = latency;
      await this.channelRepo.save(channel);

      const healthStatus = latency < 2000 ? 'good' : latency < 5000 ? 'warning' : 'bad';
      await this.channelHealthService.recordHealthCheck({
        channelId: channel.id,
        channelName: channel.name,
        status: healthStatus,
        responseTime: latency,
        success: true,
        checkType: 'manual',
      });
      await this.recordTestLog({
        channel,
        model: testModel,
        latencyMs: latency,
        statusCode: last.status,
        success: true,
        usage: last.usage,
      });

      const message = retried
        ? `连接成功 (${latency}ms，自动重试 ${attempts - 1} 次后通过，总耗时 ${(totalMs / 1000).toFixed(1)}s)`
        : `连接成功 (${latency}ms)`;
      return { success: true, message, latency };
    }

    let errorMessage = last.errorMessage || '连接失败';
    if (last.status === 429) {
      errorMessage = `上游限流 (HTTP 429)：${errorMessage}（免费资源池每分钟额度被占满）`;
    }
    if (retried) {
      errorMessage = `${errorMessage}［已自动重试 ${attempts - 1} 次仍失败，总耗时 ${(totalMs / 1000).toFixed(1)}s］`;
    }

    channel.testResult = JSON.stringify({ success: false, error: errorMessage, testedAt: new Date().toISOString() });
    await this.channelRepo.save(channel);
    await this.channelHealthService.recordHealthCheck({
      channelId: channel.id,
      channelName: channel.name,
      status: 'bad',
      responseTime: latency,
      success: false,
      errorMessage,
      checkType: 'manual',
    });
    await this.recordTestLog({
      channel,
      model: testModel,
      latencyMs: latency,
      statusCode: last.status,
      success: false,
      errorMessage,
    });

    return { success: false, message: errorMessage };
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
    items: UpstreamModelInfo[];
    count: number;
    latencyMs: number;
    error?: { code: string; message: string; hint: string };
  }> {
    const startTime = Date.now();
    const fail = (code: string, message: string, hint: string) => ({
      ok: false,
      models: [] as string[],
      items: [] as UpstreamModelInfo[],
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
      const items = this.buildUpstreamModels(payload, providerKeyFromBaseUrl(normalized));
      if (items.length === 0) {
        return fail('empty', '接口返回成功但没有解析到模型名', '返回格式可能不兼容，请手动填写');
      }
      return {
        ok: true,
        models: items.map((m) => m.id),
        items,
        count: items.length,
        latencyMs,
      };
    } catch (err: any) {
      const name = err?.name || '';
      const msg = err?.message || '';
      if (name === 'TimeoutError' || name === 'AbortError' || /timeout/i.test(msg)) {
        return fail('timeout', '请求超时（8s）', '8 秒内没有响应，请检查地址或网络（服务器上访问外网需走代理）');
      }
      return fail('network_error', msg || '未知错误', '网络不可达，请检查地址或网络');
    }
  }

  /**
   * 兼容 OpenAI(data[].id) / Anthropic(data[].id) / Gemini(models[].name) / 裸数组，
   * 并尽可能带出每个模型的类型、上下文、价格与描述。
   */
  private buildUpstreamModels(payload: any, providerKey: string): UpstreamModelInfo[] {
    const arr = Array.isArray(payload)
      ? payload
      : (payload?.data ?? payload?.models ?? payload?.result ?? payload?.list);
    if (!Array.isArray(arr)) return [];

    const byId = new Map<string, UpstreamModelInfo>();
    for (const raw of arr) {
      let id = '';
      let item: any = null;
      if (typeof raw === 'string') {
        id = raw;
      } else if (raw && typeof raw === 'object') {
        id = String(raw.id ?? raw.name ?? raw.model ?? '');
        item = raw;
      }
      id = id.trim().replace(/^models\//, '');
      if (!id) continue;

      const inputMods = this.pickModalities(
        item?.input_modalities ?? item?.architecture?.input_modalities,
      );
      const outputMods = this.pickModalities(
        item?.output_modalities ?? item?.architecture?.output_modalities,
      );
      const meta = lookupProviderModelMeta(providerKey, id);
      // 以上游真实 modalities 为准；内置元数据只在「上游没给模态信息」时兜底。
      // 否则内置表里写死的 chat 会把多模态模型压回对话。
      const type = this.inferUpstreamType(item, inputMods, outputMods, id, meta?.type);

      const info: UpstreamModelInfo = {
        id,
        name: typeof item?.name === 'string' && item.name.trim() ? item.name.trim() : undefined,
        type,
        description:
          this.clampText(item?.description) ||
          this.clampText(item?.desc) ||
          meta?.description,
        contextWindow: this.toPositiveInt(
          item?.context_length ?? item?.context_window ?? item?.max_context_length,
        ),
        maxOutput: this.toPositiveInt(
          item?.max_output_length ?? item?.max_output_tokens ?? item?.max_completion_tokens,
        ),
        inputModalities: inputMods.length ? inputMods : undefined,
        outputModalities: outputMods.length ? outputMods : undefined,
      };

      const pricing = item?.pricing || {};
      const inputPrice = this.pricePerMillion(
        pricing.prompt ?? pricing.input ?? pricing.cache_miss ?? pricing.input_price,
      );
      const outputPrice = this.pricePerMillion(
        pricing.completion ?? pricing.output ?? pricing.output_price,
      );
      if (inputPrice !== undefined) info.cacheMissPrice = inputPrice;
      if (outputPrice !== undefined) info.outputPrice = outputPrice;

      const imagePrice = this.pricePerImage(pricing.image ?? pricing.image_price);
      if (imagePrice !== undefined) info.imagePrice = imagePrice;

      byId.set(id, info);
    }
    return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
  }

  private pickModalities(v: any): string[] {
    if (Array.isArray(v)) {
      return v.map((m) => String(m).trim().toLowerCase()).filter(Boolean);
    }
    if (typeof v === 'string') {
      return v.split(/[,|]/).map((m) => m.trim().toLowerCase()).filter(Boolean);
    }
    return [];
  }

  /** 由 output/input modalities 推断模型类型；缺字段时退回按模型 ID 关键词猜 */
  private inferUpstreamType(
    item: any,
    inputMods: string[],
    outputMods: string[],
    id: string,
    metaType?: string,
  ): string {
    // 少数网关会直接给能力字段
    const declared = String(item?.capability ?? item?.category ?? '').toLowerCase();
    if (declared.includes('embedding')) return 'embedding';

    if (outputMods.some((m) => m.includes('image'))) return 'image';
    if (outputMods.some((m) => m.includes('video'))) return 'video';
    if (outputMods.some((m) => m.includes('audio') || m.includes('speech'))) return 'audio';
    if (
      outputMods.some((m) => m.includes('embed')) ||
      inputMods.some((m) => m.includes('embed'))
    ) {
      return 'embedding';
    }

    const multiInput = inputMods.some((m) =>
      ['image', 'audio', 'video'].some((k) => m.includes(k)),
    );
    // 【2026-12-14】网关只转发 chat/completions，所以「能看图/听音、输出文本」的模型
    // 依然可路由；但类型必须如实标成「多模态」，不能再一律记成「对话」——
    // 否则模型列表里全是 chat，看不出谁支持传图/传音频。
    // 类型只用于展示、筛选与计费归类，不参与路由（路由按模型名 + 渠道白名单）。
    if (multiInput) return 'multimodal';
    // 纯文本输出：chat
    if (outputMods.length > 0) {
      return 'chat';
    }

    // 上游没给任何模态信息：内置厂商元数据 > ID 关键词 > 兜底对话
    return metaType || this.inferTypeFromId(id);
  }

  private inferTypeFromId(id: string): string {
    const s = (id || '').toLowerCase();
    if (/(embed|bge-|gte-|text-embedding|e5-)/.test(s)) return 'embedding';
    if (
      /(dall-?e|flux|stable-diffusion|seedream|cogview|imagen|kolors|(^|[-_])u1(\.|[-_]|$)|(^|[-_/])image([-_]|$))/.test(s)
    ) {
      return 'image';
    }
    if (/(sora|kling|veo|video|wan2|hunyuan-video)/.test(s)) return 'video';
    if (/(tts|asr|whisper|speech|audio)/.test(s)) return 'audio';
    if (/(vl|vision|omni|multimodal)/.test(s)) return 'multimodal';
    return 'chat';
  }

  /** 价格统一成 $/1M tokens：小于 0.01 的视为按 token 计价（OpenRouter 风格） */
  private pricePerMillion(v: any): number | undefined {
    if (v === null || v === undefined || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number(String(v).trim());
    if (!Number.isFinite(n) || n < 0) return undefined;
    if (n === 0) return 0;
    return n < 0.01 ? Number((n * 1_000_000).toFixed(6)) : Number(n.toFixed(6));
  }

  /** 图片单价：按张计，不再做 token 折算 */
  private pricePerImage(v: any): number | undefined {
    if (v === null || v === undefined || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number(String(v).trim());
    if (!Number.isFinite(n) || n < 0) return undefined;
    return Number(n.toFixed(6));
  }

  private toPositiveInt(v: any): number | undefined {
    if (v === null || v === undefined || v === '') return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return Math.round(n);
  }

  private clampText(v: any): string | undefined {
    if (typeof v !== 'string') return undefined;
    const s = v.trim();
    if (!s) return undefined;
    return s.length > 500 ? `${s.slice(0, 500)}…` : s;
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
