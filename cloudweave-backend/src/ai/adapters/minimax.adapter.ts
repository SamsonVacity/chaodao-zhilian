import { Injectable, Logger } from '@nestjs/common';
import { ModelKeysClientService } from '../../model-keys-client/model-keys-client.service';
import { AiAdapter, AiRequest, AiResponse } from './ai.adapter';

@Injectable()
export class MiniMaxAdapter implements AiAdapter {
  readonly modelName = 'minimax';
  private readonly logger = new Logger(MiniMaxAdapter.name);

  constructor(private keysClient: ModelKeysClientService) {}

  async generate(req: AiRequest): Promise<AiResponse> {
    const start = Date.now();
    const messages: any[] = [];
    if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
    messages.push({ role: 'user', content: req.prompt });

    const keyInfo = await this.keysClient.getApiKey('minimax');
    const apiKey = keyInfo?.apiKey || '';
    const baseUrl = keyInfo?.baseUrl || 'https://api.minimax.chat/v1';

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'MiniMax-Text-01',
        messages,
        max_tokens: req.maxTokens || 2000,
        temperature: req.temperature ?? 0.8,
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!resp.ok) {
      const err = await resp.text();
      this.logger.error(`MiniMax API error: ${resp.status} ${err}`);
      throw new Error(`MiniMax API error: ${resp.status}`);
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
