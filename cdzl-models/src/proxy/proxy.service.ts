import { Injectable, Logger, BadRequestException, ServiceUnavailableException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { CustomModel } from '../models/custom-model.entity';
import { Log } from '../logs/log.entity';
import { Token, TokenStatus, RoutingStrategy } from '../tokens/token.entity';
import { AbilitiesService, RoutingContext } from '../abilities/abilities.service';
import { MonitorService } from '../monitor/monitor.service';
import { TokensService } from '../tokens/tokens.service';
import { RatesService } from '../rates/rates.service';
import { ChannelMetricsService } from '../common/channel-metrics.service';
import { LogsBufferService, sanitizeTag, TAG_HEADER } from '../logs/logs-buffer.service';
import { WebhooksService, WebhookEvent } from '../webhooks/webhooks.service';
import { CryptoService } from '../common/crypto.service';
import { RateLimiterService } from '../tokens/rate-limiter.service';
import { getDefaultBaseUrl, normalizeBaseUrl } from '../common/providers';
import { fetchProxy } from '../common/outbound-proxy';
import { Request, Response } from 'express';
import { appendModelUsage, usageContext } from './model-usage';
import { checkModelBudget } from './model-budget';

interface ProxyRequest {
  model: string;
  messages?: any[];
  stream?: boolean;
  max_tokens?: number;
  [key: string]: any;
}

const MAX_RETRIES = 3;
const IMAGE_MAX_ATTEMPTS = 4;
// 本地推理长文（分集大纲 + 全批分集地图、剧本等）单次流式生成经常超过 5 分钟。
// 旧值写死 300000ms 会把正常吐字的流硬掐断，客户端收到无结束标记的 EOF。
const STREAM_TIMEOUT_MS = Math.max(60000, Number(process.env.MODEL_STREAM_TIMEOUT_MS) || 20 * 60 * 1000);
const NONSTREAM_TIMEOUT_MS = Math.max(60000, Number(process.env.MODEL_NONSTREAM_TIMEOUT_MS) || 10 * 60 * 1000);

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(CustomModel)
    private readonly customModelRepo: Repository<CustomModel>,
    @InjectRepository(Log)
    private readonly logRepo: Repository<Log>,
    private readonly abilitiesService: AbilitiesService,
    private readonly monitorService: MonitorService,
    private readonly tokensService: TokensService,
    private readonly ratesService: RatesService,
    private readonly metricsService: ChannelMetricsService,
    private readonly logsBufferService: LogsBufferService,
    private readonly webhooksService: WebhooksService,
    private readonly cryptoService: CryptoService,
    private readonly rateLimiterService: RateLimiterService,
  ) {}

  async chatCompletions(req: Request, res: Response) {
    return this.handleProxy(req, res, 'chat');
  }

  async embeddings(req: Request, res: Response) {
    return this.handleProxy(req, res, 'embedding');
  }

  async imagesGenerations(req: Request, res: Response) {
    return this.handleProxy(req, res, 'image');
  }

  /** 图片编辑（multipart：image + prompt，OpenAI /images/edits） */
  async imagesEdits(req: Request, res: Response) {
    return this.handleMultipartImage(req, res, 'edits');
  }

  /** 图片变体（multipart：image，OpenAI /images/variations） */
  async imagesVariations(req: Request, res: Response) {
    return this.handleMultipartImage(req, res, 'variations');
  }

  async audioHandler(req: Request, res: Response, type: 'transcriptions' | 'translations' | 'speech') {
    return this.handleAudioProxy(req, res, type);
  }

  async modelsList(req: Request, res: Response) {
    const token = (req as any).token as Token | undefined;
    const group = (req as any).group || 'default';

    let models = await this.abilitiesService.getGroupModels(group);

    // 令牌限定了「可用模型」时，只返回它能调用的真实模型（不列对外虚拟名，
    // 也不列其它渠道的模型），不然调用方 /v1/models 会看到本令牌调不了的模型。
    const allowed = this.parseModelList(token?.models);
    if (token && allowed.length > 0) {
      models = allowed.filter((m) => models.includes(m));
    }

    // 附带「模型管理」里的元数据（类型 / 上下文 / 最大输出 / 计费 / 描述），
    // 让下游（如墨枢 PlotPilot 的 AI 控制台）拉取模型时就能展示这些信息。
    // 标准 OpenAI 字段（id/object/created/owned_by）保持不变，额外字段向后兼容。
    const metaByName = await this.loadModelManagementMeta(models);

    res.json({
      object: 'list',
      data: models.map((id) => ({
        id,
        object: 'model',
        created: 0,
        owned_by: 'cdzl',
        ...(metaByName.get(id) || {}),
      })),
    });
  }

  /**
   * 读取 custom_models（模型管理唯一权威来源）里这些模型的元数据。
   * 任何异常都只降级为「无元数据」，不影响模型 id 列表本身。
   */
  private async loadModelManagementMeta(
    models: string[],
  ): Promise<Map<string, Record<string, any>>> {
    const out = new Map<string, Record<string, any>>();
    if (!models.length) return out;

    const num = (value: any): number => {
      const n = Number(value);
      return Number.isFinite(n) ? n : 0;
    };

    try {
      const rows = await this.customModelRepo.find({ where: { name: In(models) } });
      for (const row of rows) {
        const meta: Record<string, any> = {};
        if (row.type) meta.type = row.type;
        if (num(row.contextWindow) > 0) meta.context_window = num(row.contextWindow);
        if (num(row.maxOutput) > 0) meta.max_output = num(row.maxOutput);
        if (row.supportStream !== undefined && row.supportStream !== null) {
          meta.support_stream = !!row.supportStream;
        }
        if (row.description) meta.description = row.description;

        const pricing: Record<string, any> = {};
        const input = num(row.cacheMissPrice); // 缓存未命中 = 常规输入价
        const output = num(row.outputPrice);
        const cacheHit = num(row.cacheHitPrice);
        const image = num(row.imagePrice);
        if (input > 0) pricing.input = input;
        if (output > 0) pricing.output = output;
        if (cacheHit > 0) pricing.cache_hit = cacheHit;
        if (image > 0) pricing.image = image;
        if (Object.keys(pricing).length > 0) {
          pricing.currency = row.currency || 'USD';
          meta.pricing = pricing;
        }
        out.set(row.name, meta);
      }
    } catch (e: any) {
      this.logger.warn(`modelsList: 读取模型管理元数据失败: ${e?.message || e}`);
    }
    return out;
  }

  /**
   * 解析模型列表：支持 JSON 数组 和 逗号分隔
   */
  private parseModelList(raw: string | null | undefined): string[] {
    if (!raw) return [];
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((m: any) => String(m).trim()).filter(Boolean);
      } catch {
        try {
          const parsed = JSON.parse(trimmed.replace(/'/g, '"'));
          if (Array.isArray(parsed)) return parsed.map((m: any) => String(m).trim()).filter(Boolean);
        } catch { /* fallback */ }
      }
    }
    return trimmed.split(',').map((m) => m.trim()).filter(Boolean);
  }

  /**
   * Model budget admission, checked before any upstream dispatch.
   * It only measures while the usage ledger is on, and only for linked accounts.
   */
  private async enforceModelBudget(token: Token, type: string, body: ProxyRequest, estimatedTokens: number): Promise<void> {
    if (process.env.MODEL_USAGE_LEDGER !== 'enabled' || !token.linkedUserId) return;
    const unit = type === 'image' ? 'images' : 'tokens';
    const needed = type === 'image'
      ? Math.max(1, Math.floor(Number((body as any).n) || 1))
      : Math.max(1, estimatedTokens);
    let check;
    try {
      check = await checkModelBudget(this.logRepo.manager, {owner: token.linkedUserId, unit, needed});
    } catch (error: any) {
      // Best effort, matching usage logging: never take the gateway down over a budget read.
      this.logger.warn(`模型额度检查失败: ${error?.message || error}`);
      check = {available:false, allowed:true, used:'0', capacity:'0', remaining:'0'};
    }
    if (!check.allowed) {
      throw new HttpException(
        `模型调用额度不足：已用 ${check.used}，上限 ${check.capacity}，剩余 ${check.remaining}`,
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private async handleProxy(req: Request, res: Response, type: string) {
    const token = (req as any).token as Token;
    const body = req.body as ProxyRequest;
    // 来源标签：调用方在 X-CDZL-Tag 里说明「哪个应用/项目/阶段」，用量日志据此归账
    const tag = sanitizeTag(req.headers[TAG_HEADER]);
    const metering = usageContext(tag, req.headers['x-cdzl-task']);

    if (!body.model) {
      throw new BadRequestException('请指定模型名称');
    }

    // 解析令牌允许的模型列表
    const allowedModels = this.parseModelList(token.models);
    const isVirtual = !!(token.modelName && body.model === token.modelName);

    // 虚拟模型名：尝试所有允许的模型（支持 Auto 多模型路由）
    // 否则：仅用请求中的模型名
    const searchModels: string[] = (isVirtual && allowedModels.length > 0)
      ? allowedModels
      : [body.model];

    // 模型权限检查
    if (allowedModels.length > 0 && !isVirtual && !allowedModels.includes(body.model)) {
      throw new ForbiddenException(`此令牌无权访问模型 ${body.model}，允许的模型: ${allowedModels.join(', ')}`);
    }

    // 速率限制预检
    const estimatedTokens = this.estimatePromptTokens(body.messages as any[]);
    const rateCheck = this.rateLimiterService.checkRateLimit(
      token.id,
      token.rpmLimit || 0,
      token.tpmLimit || 0,
      estimatedTokens,
    );
    if (!rateCheck.allowed) {
      throw new HttpException(rateCheck.reason || '请求过于频繁，请稍后重试', HttpStatus.TOO_MANY_REQUESTS);
    }

    await this.enforceModelBudget(token, type, body, estimatedTokens);

    const isStream = body.stream === true;
    const group = (req as any).group || 'default';
    // 用于日志的原始模型名（用户请求的 model）
    const logModel = body.model;

    const startTime = Date.now();
    const triedChannels = new Set<number>();
    let lastError: Error | null = null;
    let lastChannel: Channel | null = null;
    let lastStatusCode = 500;

    // 多层重试（含策略降级）
    // 降级链：auto → least-busy → weighted-random
    // 图片非 429 的 4xx（参数/密钥错误）仍立即放弃；429 限流（未扣费）允许换渠道或退避后重试，
    // 避免免费池 RPS 稍一并发就被直接包成 503 丢回给用户。
    const maxAttempts = type === 'image' ? IMAGE_MAX_ATTEMPTS : MAX_RETRIES;
    let strategyOverride: RoutingStrategy | null = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      // 策略降级：首次用原策略，第1次失败降级到 least-busy，第2次失败降级到 weighted-random
      let effectiveStrategy: RoutingStrategy;
      if (strategyOverride) {
        effectiveStrategy = strategyOverride;
      } else {
        effectiveStrategy = (token.routingStrategy || RoutingStrategy.WEIGHTED_RANDOM) as RoutingStrategy;
      }

      const context: RoutingContext | undefined =
        effectiveStrategy === RoutingStrategy.AUTO
          ? {
              estimatedTokens,
              isStream,
              largeRequestTokenThreshold: token.largeRequestTokenThreshold || undefined,
              loadThreshold: token.loadThreshold || undefined,
            }
          : undefined;

      let channel: Channel | null = null;
      let selectedModel = '';

      // Auto 策略：跨模型收集所有候选渠道，合并池统一选择
      if (effectiveStrategy === RoutingStrategy.AUTO && searchModels.length > 1) {
        const autoResult = await this.abilitiesService.pickAutoChannelAcrossModels(
          group, searchModels, context!, triedChannels,
        );
        if (autoResult && autoResult.channel) {
          channel = autoResult.channel;
          selectedModel = autoResult.model;
        }
      } else {
        // 其他策略：逐模型遍历，找到第一个有渠道的
        for (const sm of searchModels) {
          channel = await this.abilitiesService.getRandomSatisfiedChannel(
            group, sm, effectiveStrategy, attempt > 0, context,
          );
          if (channel) {
            selectedModel = sm;
            break;
          }
        }
      }

      if (!channel) {
        // 候选渠道都因 429 被试过时，清空已试集合允许换权重再试一轮（受 maxAttempts 上限约束）
        if (lastStatusCode === 429 && attempt + 1 < maxAttempts) {
          triedChannels.clear();
          continue;
        }
        break;
      }
      // 注意：单渠道或候选耗尽时路由可能再次返回同一个已试渠道，不能 continue 空转烧掉重试次数；
      // 退避已在 429 / 失败分支完成，这里正常发起请求。
      triedChannels.add(channel.id);

      const resolvedModel = this.applyModelMapping(channel, selectedModel);

      this.metricsService.incrementConcurrency(channel.id);
      this.metricsService.recordRequest(channel.id);

      try {
        this.logger.log(
          `[${type}] ${logModel} (→${selectedModel}) → channel #${channel.id} (${channel.name}) resolved: ${resolvedModel}`,
        );

        const url = this.buildProxyUrl(channel, type);
        const headers = this.buildProxyHeaders(channel, body);
        const proxyBody = { ...body, model: resolvedModel };

        // 裁剪 max_tokens 到安全范围 [1, 65536]，兼容不同上游 API 的限制
        if (proxyBody.max_tokens !== undefined) {
          const mt = Number(proxyBody.max_tokens);
          if (mt < 1) proxyBody.max_tokens = 1;
          else if (mt > 65536) proxyBody.max_tokens = 65536;
        }

        if (isStream) {
          this.rateLimiterService.recordRequest(token.id, estimatedTokens);
          await this.streamProxy(channel, url, headers, proxyBody, res, token, logModel, type, tag, metering);
        } else {
          const result = await this.nonStreamProxy(channel, url, headers, proxyBody);
          const latency = Date.now() - startTime;
          await this.channelRepo.update(channel.id, {
            responseTime: latency,
            testTime: Math.floor(Date.now() / 1000),
          });
          this.monitorService.recordSuccess(channel.id);
          // 记录滑动窗口指标（非流式）
          this.metricsService.recordOutcome(channel.id, true, latency);
          const totalTokens = result?.usage?.total_tokens || 0;
          if (totalTokens > 0) {
            this.metricsService.recordTokens(channel.id, totalTokens);
          }
          this.rateLimiterService.recordRequest(token.id, totalTokens || estimatedTokens);
          await this.recordLog(token, logModel, type, result, latency, true, undefined, tag, proxyBody, false, metering);
          this.webhooksService.trigger(WebhookEvent.REQUEST_SUCCESS, {
            model: logModel, channel: channel.name, latency, tokens: totalTokens,
          });
          res.json(result);
        }
        this.metricsService.decrementConcurrency(channel.id);
        return;
      } catch (error: any) {
        lastError = error;
        lastChannel = channel;
        this.metricsService.decrementConcurrency(channel.id);
        const statusCode = error.statusCode || 500;
        lastStatusCode = statusCode;
        this.logger.warn(
          `Channel #${channel.id} ${channel.name} failed: ${error.message}, attempt ${attempt + 1}/${maxAttempts}`,
        );
        // 记录滑动窗口指标（失败）
        this.metricsService.recordOutcome(channel.id, false);
        if (this.monitorService.shouldDisableChannel(statusCode, error.message)) {
          await this.monitorService.recordFailure(channel.id);
          this.webhooksService.trigger(WebhookEvent.CHANNEL_DISABLED, {
            channelId: channel.id, channelName: channel.name, statusCode, error: error.message,
          });
        }

        // 【429 限流单独处理】429 不是参数错：是上游 RPS/TPM 窗口满了，请求并未生成计费。
        // 优先换其它渠道；只有单渠道或重选渠道时先退避（尊重 Retry-After），等窗口恢复再重试。
        if (statusCode === 429) {
          if (attempt + 1 >= maxAttempts) break;
          if (!isStream && (res.writableEnded || res.destroyed)) break;
          if (isStream && (res.headersSent || res.writableEnded || res.destroyed)) {
            if (!res.writableEnded && !res.destroyed) res.end();
            break;
          }
          const retryAfterSec = Number((error as any).retryAfter) || 0;
          const baseMs = type === 'image' ? 4000 : 2000;
          const waitMs = retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 30000)
            : Math.min(baseMs * Math.pow(2, Math.max(0, attempt)), 15000);
          this.logger.warn(
            `Channel #${channel.id} 上游限流 429，退避 ${(waitMs / 1000).toFixed(1)}s 后重试（剩余尝试 ${maxAttempts - attempt - 1} 次）`,
          );
          await this.sleep(waitMs);
          continue;
        }

        // 【不重试的错误】除 429 外的 4xx 是请求本身的问题（密钥错、模型名错、余额不足、
        // 参数非法），换个渠道重试也是一样的错，还白等 3 轮。
        // 只有 5xx 与网络错误才值得重试。
        if (statusCode >= 400 && statusCode < 500) {
          this.logger.warn(
            `Channel #${channel.id} ${channel.name} 返回 ${statusCode}（客户端错误，不再重试）: ${error.message}`,
          );
          break;
        }

        // 流式响应一旦已经向客户端写出任何内容（含 keepalive 或半截正文），
        // 换渠道重试只会往同一个响应里拼接第二段不同的流，甚至写到已关闭的响应上。
        if (isStream && (res.headersSent || res.writableEnded || res.destroyed)) {
          if (!res.writableEnded && !res.destroyed) res.end();
          break;
        }

        // 策略降级：auto → least-busy → weighted-random
        const originalStrategy = (token.routingStrategy || RoutingStrategy.WEIGHTED_RANDOM) as RoutingStrategy;
        if (originalStrategy === RoutingStrategy.AUTO && !strategyOverride) {
          strategyOverride = RoutingStrategy.LEAST_BUSY;
          this.logger.log(`策略降级: auto → least-busy (attempt ${attempt + 1})`);
        } else if (strategyOverride === RoutingStrategy.LEAST_BUSY) {
          strategyOverride = RoutingStrategy.WEIGHTED_RANDOM;
          this.logger.log(`策略降级: least-busy → weighted-random (attempt ${attempt + 1})`);
        }
      }
    }

    const latency = Date.now() - startTime;
    await this.recordLog(token, logModel, type, null, latency, false, lastError?.message, tag, body, false, metering, lastStatusCode);
    this.webhooksService.trigger(WebhookEvent.REQUEST_FAILED, {
      model: logModel, error: lastError?.message,
    });
    // 【错误透传】上游的真实原因与真实状态码必须带给调用方。
    // 上游 429 就回 429（调用方据此做限流退避），401/403 就回 401/403，不再一律包成 503 掩盖原因。
    // 但不能把上游密钥之类的敏感信息原样带出去，所以做长度截断。
    if (isStream && (res.writableEnded || res.destroyed)) {
      return;
    }
    const errStatus = lastStatusCode >= 400 && lastStatusCode <= 599 ? lastStatusCode : HttpStatus.SERVICE_UNAVAILABLE;
    throw new HttpException(
      this.describeModelFailure(logModel, lastError, lastChannel),
      errStatus,
    );
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 把底层网络错误（undici 的 fetch failed / EHOSTUNREACH 等）翻译成人能看懂、知道怎么处理的提示。
   * 非网络类错误（上游返回的 4xx/5xx 正文）保留原始 detail，方便定位参数或额度问题。
   */
  private describeModelFailure(logModel: string, lastError: any, channel: Channel | null): string {
    const rawMsg = lastError?.message || '';
    const cause = lastError?.cause || {};
    const netCode: string = cause.code || lastError?.code || '';

    // 非网络层抛错（如 HTTP 400/401/500 上游正文）照旧透传，不吞掉具体原因
    const isNetworkErr =
      rawMsg === 'fetch failed' ||
      !!netCode ||
      /connect timeout|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|ETIMEDOUT/i.test(rawMsg);

    if (!isNetworkErr) {
      const detail = rawMsg.slice(0, 300);
      return detail
        ? `模型 ${logModel} 调用失败：${detail}`
        : `模型 ${logModel} 服务暂时不可用，请稍后重试`;
    }

    const chName = channel?.name || '上游';
    let addr = '';
    try {
      const u = new URL(channel?.baseUrl || '');
      addr = u.port ? `${u.hostname}:${u.port}` : u.hostname;
    } catch {
      addr = (channel?.baseUrl || '').slice(0, 60);
    }
    const where = addr ? `渠道「${chName}」（${addr}）` : `渠道「${chName}」`;
    const tail = '请确认该渠道服务已启动且网络可达，或切换其他可用模型。';

    switch (netCode) {
      case 'EHOSTUNREACH':
      case 'ENETUNREACH':
        return `${where}网络不可达：目标主机可能未开机或未接入局域网（${netCode}）。${tail}`;
      case 'ECONNREFUSED':
        return `${where}拒绝连接：目标机器在线但推理端口未开放，服务可能未启动或端口填错（ECONNREFUSED）。${tail}`;
      case 'ENOTFOUND':
      case 'EAI_AGAIN':
        return `${where}域名解析失败（${netCode}），请检查渠道接口地址是否正确。`;
      case 'UND_ERR_CONNECT_TIMEOUT':
      case 'UND_ERR_HEADERS_TIMEOUT':
      case 'ETIMEDOUT':
        return `${where}连接超时：目标长时间无响应（可能机器未开机、模型正在冷加载或负载过高）。${tail}`;
      default:
        if (lastError?.name === 'TimeoutError' || lastError?.name === 'AbortError' || /timeout/i.test(rawMsg)) {
          return `${where}请求超时：上游长时间未返回结果（可能模型正在加载或负载过高）。${tail}`;
        }
        return `${where}网络连接失败${netCode ? `（${netCode}）` : ''}：无法与上游服务建立通信。${tail}`;
    }
  }

  private async handleAudioProxy(
    req: Request,
    res: Response,
    audioType: 'transcriptions' | 'translations' | 'speech',
  ) {
    const token = (req as any).token as Token;
    const body = req.body;
    const model = body?.model || 'whisper-1';
    const group = (req as any).group || 'default';

    const channel = await this.abilitiesService.getRandomSatisfiedChannel(group, model);
    if (!channel) {
      throw new ServiceUnavailableException(`音频模型 ${model} 暂无可用渠道`);
    }

    const baseUrl = normalizeBaseUrl(channel.baseUrl || getDefaultBaseUrl(channel.type));
    const endpoint = audioType === 'speech'
      ? '/v1/audio/speech'
      : `/v1/audio/${audioType}`;

    try {
      const contentType = req.headers['content-type'] || '';

      if (contentType.includes('multipart/form-data')) {
        const formData = new FormData();

        for (const [key, value] of Object.entries(body)) {
          if (key === 'file' && value instanceof Buffer) {
            const filename = (req as any).file?.originalname || 'audio.wav';
            const mimeType = (req as any).file?.mimetype || 'audio/wav';
            const blob = new Blob([value], { type: mimeType });
            formData.append('file', blob, filename);
          } else if (key !== 'file') {
            formData.append(key, String(value));
          }
        }

        if ((req as any).file) {
          const file = (req as any).file;
          const blob = new Blob([file.buffer], { type: file.mimetype });
          formData.append('file', blob, file.originalname);
        }

        const apiKey = this.cryptoService.decrypt(channel.key);
        const resp = await fetchProxy(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${apiKey}` },
          body: formData,
          signal: AbortSignal.timeout(300000),
        });

        if (!resp.ok) {
          const errText = await resp.text();
          throw Object.assign(new Error(`HTTP ${resp.status}: ${errText}`), { statusCode: resp.status });
        }

        const buffer = await resp.arrayBuffer();
        res.setHeader('Content-Type', resp.headers.get('content-type') || 'application/octet-stream');
        res.send(Buffer.from(buffer));
      } else {
        const proxyBody = { ...body };
        delete proxyBody.stream;

        const apiKey = this.cryptoService.decrypt(channel.key);
        const resp = await fetchProxy(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(proxyBody),
          signal: AbortSignal.timeout(300000),
        });

        if (!resp.ok) {
          const errText = await resp.text();
          throw Object.assign(new Error(`HTTP ${resp.status}: ${errText}`), { statusCode: resp.status });
        }

        const buffer = await resp.arrayBuffer();
        res.setHeader('Content-Type', resp.headers.get('content-type') || 'application/octet-stream');
        res.send(Buffer.from(buffer));
      }
    } catch (error: any) {
      this.logger.error(`Audio proxy failed: ${error.message}`);
      throw new ServiceUnavailableException(`音频服务暂时不可用，请稍后重试`);
    }
  }

  private async nonStreamProxy(
    channel: Channel,
    url: string,
    headers: Record<string, string>,
    body: any,
  ): Promise<any> {
    const resp = await fetchProxy(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(NONSTREAM_TIMEOUT_MS),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      const retryAfter = Number(resp.headers.get('retry-after')) || 0;
      throw Object.assign(new Error(`HTTP ${resp.status}: ${errText}`), { statusCode: resp.status, retryAfter });
    }

    const parsed = await resp.json();
    return this.applyThinkingFallback(parsed);
  }

  /**
   * 【思考型模型兜底】qwen3 等模型默认开思考模式：正文放在
   * reasoning / reasoning_content，content 返回空字符串。
   * 上游直接透传的话，调用方拿到的就是一片空白（"接口通了但没输出"）。
   * 这里在 content 为空、reasoning 有内容时，用 reasoning 补上正文。
   */
  private applyThinkingFallback(result: any): any {
    if (!result || !Array.isArray(result.choices)) return result;
    for (const choice of result.choices) {
      const msg = choice?.message;
      if (!msg) continue;
      const content = typeof msg.content === 'string' ? msg.content : '';
      if (content.trim()) continue;
      const reasoning = msg.reasoning_content ?? msg.reasoning;
      if (typeof reasoning === 'string' && reasoning.trim()) {
        msg.content = reasoning;
        this.logger.warn(
          `思考型模型正文为空，已用 reasoning 兜底（model=${msg.model || 'unknown'}）`,
        );
      }
    }
    return result;
  }

  private async streamProxy(
    channel: Channel,
    url: string,
    headers: Record<string, string>,
    body: any,
    res: Response,
    token: Token,
    model: string,
    type: string = 'chat',
    tag: string | null = null,
    context = usageContext(tag),
  ): Promise<void> {
    const streamStartTime = Date.now();
    let firstTokenLatency = 0;
    let gotFirstChunk = false;

    // 【计费修复】流式默认拿不到 usage：ollama 等上游不在流里回 usage 字段，
    // 于是 totalTokens 恒为 0 → 令牌额度不扣、日志 token 数为 0。
    // 做法：① 请求上游时带上 stream_options.include_usage（OpenAI 兼容上游会回）
    //      ② 仍拿不到时，用「估算的 prompt + 实际输出的字符数」兜底估算。
    const upstreamBody = { ...body };
    if (upstreamBody.stream_options === undefined) {
      upstreamBody.stream_options = { include_usage: true };
    }

    const resp = await fetchProxy(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(upstreamBody),
      signal: AbortSignal.timeout(STREAM_TIMEOUT_MS),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw Object.assign(new Error(`HTTP ${resp.status}: ${errText}`), { statusCode: resp.status });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    const reader = resp.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let totalTokens = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let outputChars = 0;
    // 【思考型模型兜底】流式里 delta.content 可能全程为空，正文在
    // delta.reasoning_content / delta.reasoning。先收集，
    // 到了 [DONE] 时若确认全程没产出过正文，再补发一条 content 事件。
    let pendingReasoning = '';
    let emittedContent = false;
    let lineBuffer = '';
    let sawDoneOrStop = false;
    let streamFailure: Error | null = null;

    const keepaliveInterval = setInterval(() => {
      if (!res.destroyed) {
        res.write(': keepalive\n\n');
      }
    }, 15000);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // 记录首 token 延迟（替代硬编码 responseTime=0）
        if (!gotFirstChunk) {
          firstTokenLatency = Date.now() - streamStartTime;
          gotFirstChunk = true;
        }

        const chunk = decoder.decode(value, { stream: true });

        // 逐行转发（保留原始格式），这样才能在 [DONE] 之前插入补发事件。
        // lineBuffer 跨 chunk 累积，避免一个 SSE 事件被 TCP 分包切断时解析失败。
        lineBuffer += chunk;
        const lines = lineBuffer.split('\n');
        lineBuffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed === 'data:[DONE]' || trimmed === 'data: [DONE]') {
            sawDoneOrStop = true;
            // 到这里上游流结束了 —— 若全程没有正文，把思考内容作为正文补发一次
            if (!emittedContent && pendingReasoning.trim()) {
              const patch = {
                id: `chatcmpl-thinking-${Date.now()}`,
                object: 'chat.completion.chunk',
                created: Math.floor(Date.now() / 1000),
                model,
                choices: [{
                  index: 0,
                  delta: { content: pendingReasoning },
                  finish_reason: null,
                }],
              };
              res.write(`data: ${JSON.stringify(patch)}\n\n`);
              this.logger.warn(
                `思考型模型流式正文为空，已用 reasoning 兜底（model=${model}）`,
              );
              emittedContent = true;
              outputChars += pendingReasoning.length;
            }
            res.write(`${line}\n`);
            continue;
          }

          res.write(`${line}\n`);

          if (line.startsWith('data:')) {
            let json: any = null;
            try {
              json = JSON.parse(line.slice(5).trim());
            } catch { /* 非完整 JSON 行忽略 */ }
            if (json && typeof json === 'object') {
              if (json.error) {
                const em = typeof json.error === 'string'
                  ? json.error
                  : (json.error.message || JSON.stringify(json.error));
                throw new Error(String(em).slice(0, 300));
              }
              if (json.usage) {
                if (json.usage.prompt_tokens) promptTokens = json.usage.prompt_tokens;
                if (json.usage.completion_tokens) completionTokens = json.usage.completion_tokens;
                if (json.usage.total_tokens) totalTokens = json.usage.total_tokens;
              }
              const choices = json.choices || [];
              for (const c of choices) {
                if (c && c.finish_reason) sawDoneOrStop = true;
                const content = c?.delta?.content;
                if (typeof content === 'string' && content.length > 0) {
                  outputChars += content.length;
                  emittedContent = true;
                }
                const reasoning = c?.delta?.reasoning_content ?? c?.delta?.reasoning;
                if (typeof reasoning === 'string' && reasoning.length > 0) {
                  pendingReasoning += reasoning;
                }
              }
              if (json.type === 'message_stop' || (json.type === 'message_delta' && json.delta?.stop_reason)) {
                sawDoneOrStop = true;
              }
            }
          }
        }
      }
    } catch (e: any) {
      streamFailure = e instanceof Error ? e : new Error(String(e));
    } finally {
      clearInterval(keepaliveInterval);
      // 流未正常收尾时显式下发错误事件，绝不能无提示地干净 EOF（否则调用方会把半截稿当完整稿落盘）。
      if ((streamFailure || !sawDoneOrStop) && !res.writableEnded && !res.destroyed) {
        const msg = (
          streamFailure?.message || '上游流提前结束（未收到结束标记），疑似网关超时或上游连接中断'
        ).slice(0, 300);
        try {
          res.write(`data: ${JSON.stringify({ error: { message: msg, type: 'upstream_incomplete_stream' } })}\n\n`);
        } catch { /* 客户端已断开 */ }
      }
      if (!res.writableEnded) res.end();
    }

    if (streamFailure) {
      throw streamFailure;
    }
    if (!sawDoneOrStop) {
      throw new Error('上游流提前结束（未收到结束标记），本次结果按失败处理');
    }

    // [BUG FIX] 流式请求：使用首 token 延迟替代硬编码 0
    await this.channelRepo.update(channel.id, {
      responseTime: firstTokenLatency || 0,
      testTime: Math.floor(Date.now() / 1000),
    });
    this.monitorService.recordSuccess(channel.id);
    // 记录滑动窗口指标
    this.metricsService.recordOutcome(
      channel.id,
      true,
      firstTokenLatency || undefined,
    );
    if (totalTokens > 0) {
      this.metricsService.recordTokens(channel.id, totalTokens);
    }

    // 【计费修复】上游没回 usage 时用估算兜底，否则额度不扣、日志 token 为 0。
    // 估算口径：prompt 按文本字符折算，多模态图片/音频按固定值计
    //（不能把 base64 长度当字符，否则一张图 >30 万 token，直接把额度扣穿）。
    let billedPrompt = promptTokens;
    let billedCompletion = completionTokens;
    const estimated = !totalTokens;
    if (!totalTokens) {
      billedPrompt = billedPrompt || this.estimatePromptTokens(body.messages as any[]);
      billedCompletion = billedCompletion || Math.ceil(outputChars / 4);
      totalTokens = billedPrompt + billedCompletion;
    }
    await this.recordLog(
      token,
      model,
      type,
      {
        usage: {
          prompt_tokens: billedPrompt,
          completion_tokens: billedCompletion,
          total_tokens: totalTokens,
        },
      },
      firstTokenLatency || Date.now() - streamStartTime,
      true,
      undefined,
      tag,
      undefined,
      estimated,
      context,
    );
  }

  /**
   * multipart 图片接口（edits / variations）
   *
   * Express 的 JSON body parser 不会消费 multipart，所以这里直接读原始字节，
   * 只从表单里取 model / n，再把整段 body 原样转给上游（不改任何二进制内容）。
   */
  private async handleMultipartImage(req: Request, res: Response, kind: 'edits' | 'variations') {
    const token = (req as any).token as Token;
    const tag = sanitizeTag(req.headers[TAG_HEADER]);
    const context = usageContext(tag, req.headers['x-cdzl-task']);
    const startedAt = Date.now();

    const raw = await this.readRequestBody(req);
    if (raw.length === 0) {
      throw new BadRequestException('请求体为空，请使用 multipart/form-data 上传');
    }

    const model = this.extractMultipartField(raw, 'model');
    if (!model) {
      throw new BadRequestException('multipart 表单缺少 model 字段');
    }

    const allowedModels = this.parseModelList(token.models);
    if (allowedModels.length > 0 && !allowedModels.includes(model)) {
      throw new ForbiddenException(
        `此令牌无权访问模型 ${model}，允许的模型: ${allowedModels.join(', ')}`,
      );
    }

    const group = (req as any).group || 'default';
    const strategy = (token.routingStrategy || RoutingStrategy.WEIGHTED_RANDOM) as RoutingStrategy;
    const channel = await this.abilitiesService.getRandomSatisfiedChannel(
      group,
      model,
      strategy,
      false,
    );
    if (!channel) {
      throw new ServiceUnavailableException(`模型 ${model} 没有可用渠道`);
    }

    const url = this.buildProxyUrl(channel, kind === 'edits' ? 'image-edit' : 'image-variation');
    const headers = this.buildProxyHeaders(channel, {});
    const contentType = String(req.headers['content-type'] || '');
    if (contentType) headers['Content-Type'] = contentType;

    this.metricsService.incrementConcurrency(channel.id);
    this.metricsService.recordRequest(channel.id);

    try {
      const upstream = await fetchProxy(url, {
        method: 'POST',
        headers,
        body: raw as any,
        signal: AbortSignal.timeout(300000),
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      const upstreamContentType = upstream.headers.get('content-type') || '';
      let json: any = null;
      if (upstreamContentType.includes('json')) {
        try {
          json = JSON.parse(buf.toString('utf8'));
        } catch {
          // 上游回的不是合法 JSON：按原文返回
        }
      }

      const latency = Date.now() - startedAt;
      await this.recordLog(
        token,
        model,
        'image',
        json,
        latency,
        upstream.ok,
        upstream.ok ? undefined : buf.toString('utf8').slice(0, 300),
        tag,
        { n: this.extractMultipartField(raw, 'n') },
        false, context,
        upstream.status,
      );
      this.metricsService.recordOutcome(channel.id, upstream.ok, latency);

      if (upstream.ok) {
        await this.channelRepo.update(channel.id, {
          responseTime: latency,
          testTime: Math.floor(Date.now() / 1000),
        });
      }

      res.status(upstream.status);
      if (upstreamContentType) res.setHeader('content-type', upstreamContentType);
      res.end(buf);
    } catch (error: any) {
      await this.recordLog(
        token,
        model,
        'image',
        null,
        Date.now() - startedAt,
        false,
        error?.message,
        tag,
        {},
        false, context,
        error?.statusCode || 503,
      );
      throw new ServiceUnavailableException(
        `图片${kind === 'edits' ? '编辑' : '变体'}请求失败：${error?.message || '上游不可达'}`,
      );
    } finally {
      this.metricsService.decrementConcurrency(channel.id);
    }
  }

  /** 读取原始请求体（multipart 用），上限 64MB */
  private readRequestBody(req: Request, maxBytes = 64 * 1024 * 1024): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          reject(new BadRequestException('上传内容过大（上限 64MB）'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', (err) => reject(err));
    });
  }

  /** 从 multipart 原文里取普通字段（model / n），不解析文件部分 */
  private extractMultipartField(body: Buffer, field: string): string | undefined {
    // 【踩坑】用 utf8 解码二进制会丢字节、且旧正则会贪婪跨行：
    //   name="model"\r\n(?:[^\r\n]*\r\n)*\r\n([^\r\n]*)
    // 里的 (?:...)* 会把 value 行、boundary 行一路吃下去，最后取到图片二进制里的片段
    // （实测 model 被解析成 "�PNG"，触发「令牌无权访问模型」误报）。
    // 改用 latin1 做字节无损映射，value 非贪婪匹配到下一个 boundary 为止，取完再按 utf8 还原。
    const text = body.toString('latin1');
    const re = new RegExp(
      `name="${field}"[^\\r\\n]*\\r\\n(?:[^\\r\\n]+\\r\\n)*\\r\\n([\\s\\S]*?)\\r\\n--`,
      'i',
    );
    const hit = text.match(re);
    if (!hit?.[1]) return undefined;
    const value = Buffer.from(hit[1], 'latin1').toString('utf8').trim();
    return value || undefined;
  }

  private buildProxyUrl(channel: Channel, type: string): string {
    const rawBaseUrl = normalizeBaseUrl(channel.baseUrl || getDefaultBaseUrl(channel.type));
    const baseUrl = rawBaseUrl.endsWith('/v1') ? rawBaseUrl : `${rawBaseUrl}/v1`;
    switch (type) {
      case 'chat': return `${baseUrl}/chat/completions`;
      case 'embedding': return `${baseUrl}/embeddings`;
      case 'image': return `${baseUrl}/images/generations`;
      case 'image-edit': return `${baseUrl}/images/edits`;
      case 'image-variation': return `${baseUrl}/images/variations`;
      default: return `${baseUrl}/chat/completions`;
    }
  }

  private buildProxyHeaders(channel: Channel, body: any): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (channel.key) {
      const apiKey = this.cryptoService.decrypt(channel.key);
      if (channel.type === 'anthropic') {
        // 未启用：网关只做 OpenAI 兼容转发，没有 /v1/messages 协议适配，选它必然 404。
        // 渠道类型已改为从模型列表自动推导，UI 不再提供该选项；此处仅留作历史数据兼容。
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else {
        // OpenAI 兼容（含 Gemini 的 OpenAI 兼容端点、各类中转）
        headers['Authorization'] = `Bearer ${apiKey}`;
      }
    }

    return headers;
  }

  private applyModelMapping(channel: Channel, originalModel: string): string {
    if (!channel.modelMapping) return originalModel;

    try {
      const mapping = JSON.parse(channel.modelMapping);
      if (typeof mapping === 'object' && mapping[originalModel]) {
        this.logger.log(`Model mapped: ${originalModel} → ${mapping[originalModel]}`);
        return mapping[originalModel];
      }
    } catch {
      // ignore
    }

    return originalModel;
  }

  private async recordLog(
    token: Token,
    model: string,
    type: string,
    result: any,
    latencyMs: number,
    success: boolean,
    errorMessage?: string,
    tag: string | null = null,
    requestBody?: any,
    estimated = false,
    context = usageContext(tag),
    statusCode?: number,
  ) {
    try {
      const promptTokens = result?.usage?.prompt_tokens || 0;
      const completionTokens = result?.usage?.completion_tokens || 0;
      const totalTokens = result?.usage?.total_tokens || (promptTokens + completionTokens);

      let cost = 0;
      let imageCount = 0;
      let quotaCost = 0;
      let ratedCost: number | null = null;

      if (type === 'image') {
        // 图片接口没有 token usage：按「张数 × 模型单价」计费，
        // 并按「张数 × 每张额度」扣令牌额度（imageQuota=0 则不扣）。
        imageCount = success ? this.countImages(requestBody, result) : 0;
        if (imageCount > 0) {
          try {
            const modelRow = await this.customModelRepo.findOne({ where: { name: model } });
            const unitPrice = Number(modelRow?.imagePrice) || 0;
            const quotaPerImage = Number(modelRow?.imageQuota) || 0;
            cost = unitPrice * imageCount;
            if (modelRow?.imagePrice != null && Number.isFinite(Number(modelRow.imagePrice)) && Array.isArray(result?.data)) {
              ratedCost = unitPrice * result.data.length;
            }
            quotaCost = quotaPerImage * imageCount;
          } catch {
            // 模型没登记或查不到价格：记 0，不影响日志落库
          }
        }
      } else {
        const rate = await this.ratesService.findRate(model);
        cost = this.ratesService.calculateCost(model, promptTokens, completionTokens, rate);
        if (rate) ratedCost = cost;
      }

      if (process.env.MODEL_USAGE_LEDGER === 'enabled' && token?.linkedUserId) {
        try {
          const requestedSize = String((requestBody as any)?.size ?? '').trim();
          await appendModelUsage(this.logRepo.manager, {
            context, owner: token.linkedUserId, model, kind: type, success, result, estimated, cost: ratedCost,
            spec: type === 'image' && /^\d{1,5}x\d{1,5}$/.test(requestedSize) ? requestedSize : null,
          });
        } catch {
          this.logger.warn('模型用量记录写入失败，继续原有日志与额度处理');
        }
      }
      this.logsBufferService.add({
        tokenId: token?.id,
        tokenName: token?.name || 'unknown',
        model,
        type,
        promptTokens,
        completionTokens,
        totalTokens,
        imageCount,
        cost: Math.round(cost * 10000) / 10000,
        latencyMs,
        statusCode: statusCode || (success ? 200 : 500),
        success,
        errorMessage,
        ...(tag ? { tag } : {}),
      });

      if (token && success) {
        // 图片接口的 usage 是上游附带信息（不代表计费单位），
        // 额度只按「张数 × 每张额度」扣，避免和 token 重复计费。
        if (type !== 'image' && totalTokens > 0) {
          await this.tokensService.incrementUsage(token.id, totalTokens);
        }
        if (quotaCost > 0) await this.tokensService.incrementUsage(token.id, quotaCost);
      }
    } catch (error) {
      this.logger.error(`Failed to record log: ${error}`);
    }
  }

  /**
   * 估算 prompt token（上游不回 usage 时用于速率限制与计费兜底）。
   *
   * 【多模态】messages[].content 可以是数组：
   *   [{type:'text',text:'…'}, {type:'image_url',image_url:{url:'data:image/png;base64,…'}}]
   * 以前直接 JSON.stringify(messages).length / 3，等于把 base64 当文本算 ——
   * 一张 300KB 的图会估出 10 万+ token，轻则 429，重则把令牌额度扣穿。
   * 这里只按文本字符折算，媒体按 OpenAI 的量级给固定值（image low=85，其余≈340，音频≈1000）。
   */
  private estimatePromptTokens(messages: any[]): number {
    if (!Array.isArray(messages)) return 0;
    let chars = 0;
    let media = 0;
    for (const msg of messages) {
      if (!msg || typeof msg !== 'object') continue;
      const content = (msg as any).content;
      if (typeof content === 'string') {
        chars += content.length;
        continue;
      }
      if (!Array.isArray(content)) {
        // tool_calls / function_call / 纯文本之外的结构，保守按 JSON 长度折算
        chars += JSON.stringify(msg).length;
        continue;
      }
      for (const part of content) {
        const t = String(part?.type || '').toLowerCase();
        if (t === 'text') {
          chars += String(part?.text ?? '').length;
        } else if (t.includes('image')) {
          const detail = part?.image_url?.detail ?? part?.detail;
          media += detail === 'low' ? 85 : 340;
        } else if (t.includes('audio') || t.includes('video')) {
          media += 1000;
        } else {
          chars += JSON.stringify(part).length;
        }
      }
    }
    return Math.ceil(chars / 3) + media;
  }

  /** 图片张数：优先取响应里的 data 长度，其次请求里的 n，兜底 1 张 */
  private countImages(requestBody: any, result: any): number {
    const fromResult = Array.isArray(result?.data) ? result.data.length : 0;
    const n = Number(requestBody?.n);
    const fromRequest = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    const count = Math.max(fromResult, fromRequest);
    return count > 0 ? count : 1;
  }
}
