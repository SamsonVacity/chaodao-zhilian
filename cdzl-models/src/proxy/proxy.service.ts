import { Injectable, Logger, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from '../channels/channel.entity';
import { Log } from '../logs/log.entity';
import { Token } from '../tokens/token.entity';
import { Request, Response } from 'express';

interface ProxyRequest {
  model: string;
  messages?: any[];
  stream?: boolean;
  [key: string]: any;
}

interface ChannelRoute {
  channel: Channel;
  baseUrl: string;
  apiKey: string;
}

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(Log)
    private readonly logRepo: Repository<Log>,
    @InjectRepository(Token)
    private readonly tokenRepo: Repository<Token>,
  ) {}

  /**
   * 处理聊天补全请求
   */
  async chatCompletions(req: Request, res: Response) {
    const token = (req as any).token as Token;
    const body = req.body as ProxyRequest;

    if (!body.model) {
      throw new BadRequestException('model is required');
    }

    const isStream = body.stream === true;
    const routes = await this.findRoutes(body.model);

    if (routes.length === 0) {
      throw new ServiceUnavailableException(`No available channel for model: ${body.model}`);
    }

    const startTime = Date.now();
    let lastError: Error | null = null;

    // 按优先级尝试每个渠道
    for (const route of routes) {
      try {
        this.logger.log(`Proxying ${body.model} via channel: ${route.channel.name} (${route.channel.id})`);

        const result = await this.forwardRequest(route, '/v1/chat/completions', body, isStream, res);

        if (result !== null) {
          // 非流式：记录日志
          await this.recordLog(token, body.model, 'chat', result, Date.now() - startTime, true);
          return;
        }

        // 流式：日志已在流式处理中记录
        return;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(`Channel ${route.channel.name} failed: ${lastError.message}, trying next...`);
      }
    }

    // 所有渠道都失败
    await this.recordLog(token, body.model, 'chat', null, Date.now() - startTime, false, lastError?.message);
    throw new ServiceUnavailableException(`All channels failed for model: ${body.model}. Last error: ${lastError?.message}`);
  }

  /**
   * 处理模型列表请求
   */
  async modelsList(_req: Request, res: Response) {
    const channels = await this.channelRepo.find({
      where: { status: 1 },
      order: { priority: 'ASC' },
    });

    const modelSet = new Set<string>();
    for (const ch of channels) {
      try {
        const models = JSON.parse(ch.models || '[]');
        if (Array.isArray(models)) {
          models.forEach((m: string) => modelSet.add(m));
        }
      } catch { /* ignore */ }
    }

    const models = Array.from(modelSet).map(name => ({
      id: name,
      object: 'model',
      created: Math.floor(Date.now() / 1000),
      owned_by: 'cdzl',
    }));

    res.json({
      object: 'list',
      data: models,
    });
  }

  /**
   * 处理嵌入请求
   */
  async embeddings(req: Request, res: Response) {
    const token = (req as any).token as Token;
    const body = req.body;

    if (!body.model) {
      throw new BadRequestException('model is required');
    }

    const routes = await this.findRoutes(body.model);
    if (routes.length === 0) {
      throw new ServiceUnavailableException(`No available channel for model: ${body.model}`);
    }

    const startTime = Date.now();
    for (const route of routes) {
      try {
        const result = await this.forwardRequest(route, '/v1/embeddings', body, false, res);
        if (result !== null) {
          await this.recordLog(token, body.model, 'embedding', result, Date.now() - startTime, true);
          return;
        }
      } catch (error) {
        this.logger.warn(`Channel ${route.channel.name} failed: ${error}`);
      }
    }

    await this.recordLog(token, body.model, 'embedding', null, Date.now() - startTime, false, 'All channels failed');
    throw new ServiceUnavailableException(`All channels failed for model: ${body.model}`);
  }

  /**
   * 查找可用渠道路由（按优先级排序）
   */
  private async findRoutes(model: string): Promise<ChannelRoute[]> {
    const channels = await this.channelRepo.find({
      where: { status: 1 },
      order: { priority: 'ASC' },
    });

    const matched: ChannelRoute[] = [];

    for (const ch of channels) {
      let models: string[] = [];
      try {
        models = JSON.parse(ch.models || '[]');
      } catch { continue; }

      // 匹配模型名（精确匹配或通配符）
      if (models.includes(model) || models.includes('*')) {
        const baseUrl = ch.baseUrl || this.getDefaultBaseUrl(ch.type);
        if (baseUrl && ch.key) {
          matched.push({ channel: ch, baseUrl, apiKey: ch.key });
        }
      }
    }

    // 同优先级内随机打乱（负载均衡）
    return this.shuffleByPriority(matched);
  }

  /**
   * 同优先级内随机打乱
   */
  private shuffleByPriority(routes: ChannelRoute[]): ChannelRoute[] {
    const groups = new Map<number, ChannelRoute[]>();
    for (const r of routes) {
      const p = r.channel.priority;
      if (!groups.has(p)) groups.set(p, []);
      groups.get(p)!.push(r);
    }

    const result: ChannelRoute[] = [];
    const priorities = Array.from(groups.keys()).sort((a, b) => a - b);
    for (const p of priorities) {
      const group = groups.get(p)!;
      // Fisher-Yates shuffle
      for (let i = group.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [group[i], group[j]] = [group[j], group[i]];
      }
      result.push(...group);
    }
    return result;
  }

  /**
   * 转发请求到实际提供商
   */
  private async forwardRequest(
    route: ChannelRoute,
    path: string,
    body: any,
    isStream: boolean,
    res: Response,
  ): Promise<any> {
    const url = `${route.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${route.apiKey}`,
    };

    // Anthropic 需要特殊 header
    if (route.channel.type === 'anthropic') {
      headers['x-api-key'] = route.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      delete headers['Authorization'];
    }

    const fetchOptions: RequestInit = {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    };

    if (isStream) {
      return this.handleStreamResponse(url, fetchOptions, res, route, body);
    }

    return this.handleNormalResponse(url, fetchOptions, res, route);
  }

  /**
   * 处理普通响应
   */
  private async handleNormalResponse(url: string, options: RequestInit, res: Response, route: ChannelRoute): Promise<any> {
    const resp = await fetch(url, { ...options, signal: AbortSignal.timeout(60000) });

    if (!resp.ok) {
      const errorText = await resp.text();
      this.logger.warn(`Channel ${route.channel.name} returned ${resp.status}: ${errorText.slice(0, 200)}`);
      throw new Error(`HTTP ${resp.status}: ${errorText}`);
    }

    const data = await resp.json();
    res.status(resp.status).json(data);
    return data;
  }

  /**
   * 处理流式响应（SSE）
   */
  private async handleStreamResponse(
    url: string,
    options: RequestInit,
    res: Response,
    route: ChannelRoute,
    body: any,
  ): Promise<null> {
    const resp = await fetch(url, { ...options, signal: AbortSignal.timeout(300000) });

    if (!resp.ok) {
      const errorText = await resp.text();
      this.logger.warn(`Channel ${route.channel.name} stream error ${resp.status}: ${errorText.slice(0, 200)}`);
      throw new Error(`HTTP ${resp.status}: ${errorText}`);
    }

    // 设置 SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    const reader = resp.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let totalTokens = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        res.write(chunk);

        // 尝试解析 token 用量
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ') && line !== 'data: [DONE]') {
            try {
              const json = JSON.parse(line.slice(6));
              if (json.usage) {
                totalTokens = json.usage.total_tokens || 0;
              }
            } catch { /* ignore parse errors in stream */ }
          }
        }
      }
    } finally {
      res.end();
    }

    // 流式日志
    const token = (res.req as any).token as Token;
    await this.recordLog(token, body.model, 'chat', { usage: { total_tokens: totalTokens } }, 0, true);

    return null;
  }

  /**
   * 记录请求日志
   */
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

      await this.logRepo.save(this.logRepo.create({
        tokenId: token.id,
        tokenName: token.name,
        model,
        type,
        promptTokens,
        completionTokens,
        totalTokens,
        cost: 0, // TODO: 根据模型定价计算
        latencyMs,
        statusCode: success ? 200 : 500,
        success,
        errorMessage,
      }));

      // 更新令牌使用量
      if (success && totalTokens > 0) {
        token.usedQuota += 1;
        await this.tokenRepo.save(token);
      }
    } catch (error) {
      this.logger.error(`Failed to record log: ${error}`);
    }
  }

  /**
   * 获取默认 Base URL
   */
  private getDefaultBaseUrl(type: string): string {
    const baseUrls: Record<string, string> = {
      openai: 'https://api.openai.com',
      anthropic: 'https://api.anthropic.com',
      deepseek: 'https://api.deepseek.com',
      google: 'https://generativelanguage.googleapis.com',
      minimax: 'https://api.minimax.chat',
      xiaomi: 'https://api.xiaomi.com',
      sensenova: 'https://api.sensenova.cn',
    };
    return baseUrls[type] || '';
  }
}
