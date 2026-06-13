import { Injectable, Logger, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { Log } from '../logs/log.entity';
import { Token, TokenStatus } from '../tokens/token.entity';
import { AbilitiesService } from '../abilities/abilities.service';
import { MonitorService } from '../monitor/monitor.service';
import { TokensService } from '../tokens/tokens.service';
import { RatesService } from '../rates/rates.service';
import { ChannelMetricsService } from '../common/channel-metrics.service';
import { getDefaultBaseUrl } from '../common/providers';
import { Request, Response } from 'express';

interface ProxyRequest {
  model: string;
  messages?: any[];
  stream?: boolean;
  [key: string]: any;
}

/** 单次重试最多尝试的渠道数 */
const MAX_RETRIES = 3;

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(Log)
    private readonly logRepo: Repository<Log>,
    private readonly abilitiesService: AbilitiesService,
    private readonly monitorService: MonitorService,
    private readonly tokensService: TokensService,
    private readonly ratesService: RatesService,
    private readonly metricsService: ChannelMetricsService,
  ) {}

  // ═══════════════════════════════════════════════════════════════
  //  公开端点
  // ═══════════════════════════════════════════════════════════════

  /** 聊天补全 */
  async chatCompletions(req: Request, res: Response) {
    return this.handleProxy(req, res, 'chat');
  }

  /** 向量嵌入 */
  async embeddings(req: Request, res: Response) {
    return this.handleProxy(req, res, 'embedding');
  }

  /** 图片生成 */
  async imagesGenerations(req: Request, res: Response) {
    return this.handleProxy(req, res, 'image');
  }

  /** 音频转录/翻译/语音合成 */
  async audioHandler(req: Request, res: Response, type: 'transcriptions' | 'translations' | 'speech') {
    return this.handleAudioProxy(req, res, type);
  }

  /** 模型列表（聚合所有渠道的模型） */
  async modelsList(req: Request, res: Response) {
    const token = (req as any).token as Token;
    const group = (req as any).group || 'default';

    const models = await this.abilitiesService.getGroupModels(group);
    res.json({
      object: 'list',
      data: models.map((id) => ({ id, object: 'model', created: 0, owned_by: 'cdzl' })),
    });
  }

  // ═══════════════════════════════════════════════════════════════
  //  核心代理逻辑
  // ═══════════════════════════════════════════════════════════════

  private async handleProxy(req: Request, res: Response, type: string) {
    const token = (req as any).token as Token;
    const body = req.body as ProxyRequest;

    if (!body.model) {
      throw new BadRequestException('model is required');
    }

    const isStream = body.stream === true;
    const group = (req as any).group || 'default';
    const originalModel = body.model;

    const startTime = Date.now();
    const triedChannels = new Set<number>();
    let lastError: Error | null = null;

    // 最多重试 MAX_RETRIES 次
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      // 模型映射：若渠道配置了 modelMapping，将用户请求模型映射为实际模型
      const channel = await this.abilitiesService.getRandomSatisfiedChannel(
        group,
        originalModel,
        attempt > 0,
      );

      if (!channel) {
        break; // 没有可用渠道
      }

      if (triedChannels.has(channel.id)) continue;
      triedChannels.add(channel.id);

      // 应用模型映射
      const resolvedModel = this.applyModelMapping(channel, originalModel);

      // 并发追踪 +1 + RPM 记录
      this.metricsService.incrementConcurrency(channel.id);
      this.metricsService.recordRequest(channel.id);

      try {
        this.logger.log(
          `[${type}] ${originalModel} → channel #${channel.id} (${channel.name}) resolved: ${resolvedModel}`,
        );

        const url = this.buildProxyUrl(channel, type);
        const headers = this.buildProxyHeaders(channel, body);

        const proxyBody = { ...body, model: resolvedModel };

        if (isStream) {
          await this.streamProxy(channel, url, headers, proxyBody, res, token, originalModel);
        } else {
          const result = await this.nonStreamProxy(channel, url, headers, proxyBody);
          const latency = Date.now() - startTime;
          // 更新渠道响应时间
          await this.channelRepo.update(channel.id, {
            responseTime: latency,
            testTime: Math.floor(Date.now() / 1000),
          });
          this.monitorService.recordSuccess(channel.id);
          // 记录 token 使用量到 TPM
          const totalTokens = result?.usage?.total_tokens || 0;
          if (totalTokens > 0) {
            this.metricsService.recordTokens(channel.id, totalTokens);
          }
          await this.recordLog(token, originalModel, type, result, latency, true);
          res.json(result);
        }
        // 并发追踪 -1
        this.metricsService.decrementConcurrency(channel.id);
        return;
      } catch (error: any) {
        lastError = error;
        // 并发追踪 -1
        this.metricsService.decrementConcurrency(channel.id);
        this.logger.warn(
          `Channel #${channel.id} ${channel.name} failed: ${error.message}, attempt ${attempt + 1}/${MAX_RETRIES}`,
        );

        // 判断是否触发自动禁用
        const statusCode = error.statusCode || 500;
        if (this.monitorService.shouldDisableChannel(statusCode, error.message)) {
          await this.monitorService.recordFailure(channel.id);
        }
      }
    }

    // 全部失败
    const latency = Date.now() - startTime;
    await this.recordLog(token, originalModel, type, null, latency, false, lastError?.message);
    throw new ServiceUnavailableException(
      `All channels failed for model: ${originalModel}. Last error: ${lastError?.message}`,
    );
  }

  /** 音频代理（支持 JSON 和 multipart/form-data） */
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
      throw new ServiceUnavailableException(`No available channel for audio model: ${model}`);
    }

    const baseUrl = channel.baseUrl || getDefaultBaseUrl(channel.type);
    const endpoint = audioType === 'speech'
      ? '/v1/audio/speech'
      : `/v1/audio/${audioType}`;

    try {
      const contentType = req.headers['content-type'] || '';
      
      if (contentType.includes('multipart/form-data')) {
        // multipart/form-data 格式（文件上传）
        const formData = new FormData();
        
        // 复制所有字段
        for (const [key, value] of Object.entries(body)) {
          if (key === 'file' && value instanceof Buffer) {
            // 处理文件字段
            const filename = (req as any).file?.originalname || 'audio.wav';
            const mimeType = (req as any).file?.mimetype || 'audio/wav';
            const blob = new Blob([value], { type: mimeType });
            formData.append('file', blob, filename);
          } else if (key !== 'file') {
            formData.append(key, String(value));
          }
        }

        // 如果有 multer 解析的文件
        if ((req as any).file) {
          const file = (req as any).file;
          const blob = new Blob([file.buffer], { type: file.mimetype });
          formData.append('file', blob, file.originalname);
        }

        const resp = await fetch(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${channel.key}`,
          },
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
        // JSON 格式（OpenAI 兼容）
        const proxyBody = { ...body };
        delete proxyBody.stream;

        const resp = await fetch(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${channel.key}`,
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
      throw new ServiceUnavailableException(`Audio proxy failed: ${error.message}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  //  请求转发
  // ═══════════════════════════════════════════════════════════════

  /** 非流式请求 */
  private async nonStreamProxy(
    channel: Channel,
    url: string,
    headers: Record<string, string>,
    body: any,
  ): Promise<any> {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw Object.assign(new Error(`HTTP ${resp.status}: ${errText}`), { statusCode: resp.status });
    }

    return resp.json();
  }

  /** 流式请求 (SSE) */
  private async streamProxy(
    channel: Channel,
    url: string,
    headers: Record<string, string>,
    body: any,
    res: Response,
    token: Token,
    model: string,
  ): Promise<void> {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(300000),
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

    // Keepalive 心跳：每 15 秒发送一个注释行，防止连接超时
    const keepaliveInterval = setInterval(() => {
      if (!res.destroyed) {
        res.write(': keepalive\n\n');
      }
    }, 15000);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        res.write(chunk);

        // 从流中解析 token 用量
        for (const line of chunk.split('\n')) {
          if (line.startsWith('data: ') && line !== 'data: [DONE]') {
            try {
              const json = JSON.parse(line.slice(6));
              if (json.usage?.total_tokens) {
                totalTokens = json.usage.total_tokens;
              }
            } catch { /* ignore */ }
          }
        }
      }
    } finally {
      clearInterval(keepaliveInterval);
      res.end();
    }

    // 更新渠道统计 + TPM 记录
    await this.channelRepo.update(channel.id, {
      responseTime: 0,
      testTime: Math.floor(Date.now() / 1000),
    });
    this.monitorService.recordSuccess(channel.id);
    if (totalTokens > 0) {
      this.metricsService.recordTokens(channel.id, totalTokens);
    }
    await this.recordLog(token, model, 'chat', { usage: { total_tokens: totalTokens } }, 0, true);
  }

  // ═══════════════════════════════════════════════════════════════
  //  工具方法
  // ═══════════════════════════════════════════════════════════════

  /** 构造代理 URL */
  private buildProxyUrl(channel: Channel, type: string): string {
    const baseUrl = channel.baseUrl || getDefaultBaseUrl(channel.type);
    switch (type) {
      case 'chat': return `${baseUrl}/v1/chat/completions`;
      case 'embedding': return `${baseUrl}/v1/embeddings`;
      case 'image': return `${baseUrl}/v1/images/generations`;
      default: return `${baseUrl}/v1/chat/completions`;
    }
  }

  /** 构造代理请求头 */
  private buildProxyHeaders(channel: Channel, body: any): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (channel.key) {
      // 根据渠道类型选择鉴权方式
      if (channel.type === 'anthropic') {
        headers['x-api-key'] = channel.key;
        headers['anthropic-version'] = '2023-06-01';
      } else if (channel.type === 'google' || channel.type === 'gemini' || channel.type === 'palm') {
        // Google 用特殊的鉴权方式，此处走 OpenAI 兼容端点
        headers['Authorization'] = `Bearer ${channel.key}`;
      } else {
        headers['Authorization'] = `Bearer ${channel.key}`;
      }
    }

    return headers;
  }

  /** 应用模型映射 */
  private applyModelMapping(channel: Channel, originalModel: string): string {
    if (!channel.modelMapping) return originalModel;

    try {
      const mapping = JSON.parse(channel.modelMapping);
      if (typeof mapping === 'object' && mapping[originalModel]) {
        this.logger.log(`Model mapped: ${originalModel} → ${mapping[originalModel]}`);
        return mapping[originalModel];
      }
    } catch {
      // 映射格式错误，忽略
    }

    return originalModel;
  }

  /** 记录请求日志 */
  private async recordLog(
    token: Token,
    model: string,
    type: string,
    result: any,
    latencyMs: number,
    success: boolean,
    errorMessage?: string,
  ) {
    try {
      const promptTokens = result?.usage?.prompt_tokens || 0;
      const completionTokens = result?.usage?.completion_tokens || 0;
      const totalTokens = result?.usage?.total_tokens || (promptTokens + completionTokens);

      // 计算费用
      const rate = await this.ratesService.findRate(model);
      const cost = this.ratesService.calculateCost(model, promptTokens, completionTokens, rate);

      await this.logRepo.save(this.logRepo.create({
        tokenId: token?.id,
        tokenName: token?.name || 'unknown',
        model,
        type,
        promptTokens,
        completionTokens,
        totalTokens,
        cost: Math.round(cost * 10000) / 10000,
        latencyMs,
        statusCode: success ? 200 : 500,
        success,
        errorMessage,
      }));

      // 更新令牌使用量（扣减配额）
      if (token && success && totalTokens > 0) {
        await this.tokensService.incrementUsage(token.id, totalTokens);
      }
    } catch (error) {
      this.logger.error(`Failed to record log: ${error}`);
    }
  }
}
