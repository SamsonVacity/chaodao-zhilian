import { Injectable, Logger } from '@nestjs/common';
import { ModelKeysClientService } from '../../model-keys-client/model-keys-client.service';
import { AiAdapter, AiRequest, AiResponse } from './ai.adapter';

@Injectable()
export class DeepSeekAdapter implements AiAdapter {
  readonly modelName = 'deepseek-v4';
  private readonly logger = new Logger(DeepSeekAdapter.name);

  constructor(private keysClient: ModelKeysClientService) {}

  private buildMessages(req: AiRequest): any[] {
    const messages: any[] = [];
    if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
    messages.push({ role: 'user', content: req.prompt });
    return messages;
  }

  private async getKeyAndUrl(): Promise<{ apiKey: string; baseUrl: string }> {
    const keyInfo = await this.keysClient.getApiKey('deepseek');
    return {
      apiKey: keyInfo?.apiKey || '',
      baseUrl: keyInfo?.baseUrl || 'https://api.deepseek.com/v1',
    };
  }

  async generate(req: AiRequest): Promise<AiResponse> {
    const start = Date.now();
    const messages = this.buildMessages(req);
    const { apiKey, baseUrl } = await this.getKeyAndUrl();

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages,
        max_tokens: req.maxTokens || 2000,
        temperature: req.temperature ?? 0.8,
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!resp.ok) {
      const err = await resp.text();
      this.logger.error(`DeepSeek API error: ${resp.status} ${err}`);
      throw new Error(`DeepSeek API error: ${resp.status}`);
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

  async *generateStream(req: AiRequest): AsyncIterable<string> {
    const messages = this.buildMessages(req);
    const { apiKey, baseUrl } = await this.getKeyAndUrl();

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages,
        max_tokens: req.maxTokens || 2000,
        temperature: req.temperature ?? 0.8,
        stream: true,
      }),
      signal: AbortSignal.timeout(120000),
    });

    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(`DeepSeek stream error: ${resp.status}`);
    }

    const reader = resp.body as any;
    if (!reader) throw new Error('DeepSeek stream: response body is null');

    const decoder = new TextDecoder();
    let buffer = '';

    for await (const chunk of reader) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const data = trimmed.slice(6);
        if (data === '[DONE]') return;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // skip malformed JSON lines
        }
      }
    }
  }
}
