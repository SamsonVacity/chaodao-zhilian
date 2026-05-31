import { Injectable, Logger } from '@nestjs/common';
import { ModelKeysClientService } from '../../model-keys-client/model-keys-client.service';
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

  constructor(private keysClient: ModelKeysClientService) {}

  async generate(req: AiRequest): Promise<AiResponse> {
    const start = Date.now();
    const messages: any[] = [];
    if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
    messages.push({ role: 'user', content: req.prompt });

    // 从主后端获取 Key（带 fallback 到环境变量）
    const keyInfo = await this.keysClient.getApiKey('mimo');
    const apiKey = keyInfo?.apiKey || '';
    const baseUrl = keyInfo?.baseUrl || 'https://token-plan-cn.xiaomimimo.com/v1';

    this.logger.log(`MiMo 请求: ${baseUrl}/chat/completions, model=${this.modelName}`);

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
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
