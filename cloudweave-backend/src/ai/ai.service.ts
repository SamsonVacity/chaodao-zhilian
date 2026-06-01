import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { DeepSeekAdapter } from './adapters/deepseek.adapter';
import { OpenAiAdapter } from './adapters/openai.adapter';
import { MiniMaxAdapter } from './adapters/minimax.adapter';
import { MiMoAdapter } from './adapters/mimo.adapter';
import { AiAdapter, AiRequest, AiResponse } from './adapters/ai.adapter';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly adapters: Map<string, AiAdapter>;

  constructor(
    private deepseek: DeepSeekAdapter,
    private openai: OpenAiAdapter,
    private minimax: MiniMaxAdapter,
    private mimo: MiMoAdapter,
  ) {
    this.adapters = new Map<string, AiAdapter>([
      ['mimo-v2.5-pro', mimo],
      ['deepseek-v4', deepseek],
      ['gpt-4o', openai],
      ['minimax', minimax],
    ]);
  }

  /** 获取可用模型列表 */
  getModels() {
    return Array.from(this.adapters.keys()).map((name) => ({
      name,
      available: true,
    }));
  }

  /** 获取默认模型 */
  getDefaultModel(): string {
    return 'mimo-v2.5-pro';
  }

  /** 统一生成接口 */
  async generate(model: string, req: AiRequest): Promise<AiResponse> {
    const adapter = this.adapters.get(model);
    if (!adapter) {
      throw new BadRequestException(`不支持的模型: ${model}，可用模型: ${Array.from(this.adapters.keys()).join(', ')}`);
    }

    this.logger.log(`AI 生成请求: model=${model}, prompt=${req.prompt.slice(0, 50)}...`);

    try {
      const result = await adapter.generate(req);
      this.logger.log(`AI 生成完成: model=${model}, tokens=${result.tokens.total}, duration=${result.duration}ms`);
      return result;
    } catch (err: any) {
      this.logger.error(`AI 生成失败: model=${model}, error=${err.message}`);

      if (err.message?.includes('timeout')) {
        throw new BadRequestException(`模型 ${model} 请求超时，请稍后重试`);
      }
      if (err.message?.includes('429')) {
        throw new BadRequestException(`模型 ${model} 请求频率过高，请稍后重试`);
      }
      throw new BadRequestException(`模型 ${model} 调用失败: ${err.message}`);
    }
  }

  /** 统一流式生成接口 — 返回 AsyncIterable<string> */
  generateStream(model: string, req: AiRequest): AsyncIterable<string> {
    const adapter = this.adapters.get(model);
    if (!adapter) {
      throw new BadRequestException(`不支持的模型: ${model}，可用模型: ${Array.from(this.adapters.keys()).join(', ')}`);
    }
    if (!adapter.generateStream) {
      throw new BadRequestException(`模型 ${model} 不支持流式输出`);
    }

    this.logger.log(`AI 流式生成请求: model=${model}, prompt=${req.prompt.slice(0, 50)}...`);
    return adapter.generateStream(req);
  }
}
