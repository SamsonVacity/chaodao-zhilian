import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiAdapter, AiRequest, AiResponse } from './ai.adapter';

/**
 * 小米 MiMo 模型适配器
 * API: https://token-plan-cn.xiaomimimo.com/v1
 * 模型: mimo-v2.5-pro（推理）、mimo-v2.5（多模态）
 * 兼容 OpenAI Chat Completions 接口
 */
@Injectable()
export class MiMoAdapter implements AiAdapter {
  readonly modelName = 'mimo-v2.5-pro';
  private readonly logger = new Logger(MiMoAdapter.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(private config: ConfigService) {
    this.apiKey = this.config.get('MIMO_API_KEY', '');
    this.baseUrl = this.config.get('MIMO_BASE_URL', 'https://token-plan-cn.xiaomimimo.com/v1');
  }

  async generate(req: AiRequest): Promise<AiResponse> {
    const start = Date.now();
    const messages: any[] = [];
    if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
    messages.push({ role: 'user', content: req.prompt });

    this.logger.log(`MiMo 请求: ${this.baseUrl}/chat/completions, model=${this.modelName}`);

    const resp = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.modelName,
        messages,
        max_tokens: req.maxTokens || 2000,
        temperature: req.temperature ?? 0.8,
      }),
      signal: AbortSignal.timeout(120000),
    });

    if (!resp.ok) {
      const err = await resp.text();
      this.logger.error(`MiMo API error: ${resp.status} ${err}`);
      throw new Error(`MiMo API error: ${resp.status} ${err.slice(0, 200)}`);
    }

    const data = await resp.json() as any;
    const duration = Date.now() - start;
    const usage = data.usage || {};

    return {
      content: data.choices?.[0]?.message?.content || '',
      tokens: {
        prompt: usage.prompt_tokens || 0,
        completion: usage.completion_tokens || 0,
        total: usage.total_tokens || 0,
      },
      model: this.modelName,
      duration,
    };
  }
}
