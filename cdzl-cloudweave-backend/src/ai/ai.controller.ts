import { Controller, Get, Post, Body, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { AiService } from './ai.service';
import { AgentService } from './agent.service';
import { PromptsService } from './prompts/prompts.service';
import { ModelKeysClientService } from '../model-keys-client/model-keys-client.service';
import { GenerateDto } from './dto/generate.dto';
import { ChatDto } from './dto/chat.dto';
import { AgentGenerateDto } from './dto/agent-generate.dto';

@ApiTags('AI 模型')
@Controller('ai')
@ApiBearerAuth()
export class AiController {
  constructor(
    private readonly service: AiService,
    private readonly agentService: AgentService,
    private readonly prompts: PromptsService,
    private readonly modelKeysClient: ModelKeysClientService,
  ) {}

  @Get('models')
  @ApiOperation({ summary: '获取已注册的模型列表（本地适配器）' })
  @ApiResponse({ status: 200, description: '模型列表' })
  getModels() {
    return this.service.getModels();
  }

  @Get('available-models')
  @ApiOperation({ summary: '获取可用模型列表（聚合主后端 API Key 配置，供前端下拉框使用）' })
  @ApiResponse({ status: 200, description: '可用模型列表 [{ providerName, modelName, baseUrl, isActive }]' })
  async getAvailableModels() {
    return this.modelKeysClient.getAvailableModels();
  }

  @Get('prompts')
  @ApiOperation({ summary: '获取可用 Prompt 模板列表' })
  @ApiResponse({ status: 200, description: '模板列表' })
  getPrompts() {
    return this.prompts.listTemplates();
  }

  @Post('generate')
  @ApiOperation({ summary: 'AI 文本生成' })
  @ApiResponse({ status: 200, description: '生成结果' })
  @ApiResponse({ status: 400, description: '模型不可用或调用失败' })
  async generate(@Body() dto: GenerateDto) {
    return this.service.generate(dto.model || this.service.getDefaultModel(), {
      prompt: dto.prompt,
      systemPrompt: dto.systemPrompt,
      maxTokens: dto.maxTokens,
      temperature: dto.temperature,
    });
  }

  @Post('agent/generate')
  @ApiOperation({ summary: '统一 Agent 生成接口' })
  @ApiResponse({ status: 200, description: '生成结果 { content, type }' })
  @ApiResponse({ status: 400, description: '参数错误或 AI 调用失败' })
  async agentGenerate(@Body() dto: AgentGenerateDto) {
    return this.agentService.generate(dto);
  }

  @Post('chat')
  @ApiOperation({ summary: 'AI 流式聊天（SSE）' })
  @ApiResponse({ status: 200, description: 'SSE 流式响应' })
  async chat(@Body() dto: ChatDto, @Res() res: Response) {
    const model = dto.model || this.service.getDefaultModel();

    // 构建 messages 数组（标准格式）
    const systemPrompt = dto.systemPrompt || '你是一位专业的小说写作助手，请直接输出内容，不要额外解释。';

    // 组装完整 prompt：上下文 + 对话历史 + 当前消息
    let fullPrompt = dto.prompt;
    if (dto.context) {
      fullPrompt = '【上下文信息】\n' + dto.context + '\n\n【用户指令】' + dto.prompt;
    }

    // 对话历史作为 messages 追加
    let finalSystemPrompt = systemPrompt;
    if (dto.history && dto.history.length > 0) {
      finalSystemPrompt += '\n\n## 对话历史\n' + dto.history
        .map((m) => m.role + ': ' + m.content)
        .join('\n');
    }

    // 设置 SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    try {
      const stream = this.service.generateStream(model, {
        prompt: fullPrompt,
        systemPrompt: finalSystemPrompt,
        maxTokens: dto.maxTokens,
        temperature: dto.temperature,
      });

      for await (const chunk of stream) {
        res.write('data: ' + JSON.stringify({ content: chunk }) + '\n\n');
      }

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (err: any) {
      res.write('data: ' + JSON.stringify({ error: err.message }) + '\n\n');
      res.write('data: [DONE]\n\n');
      res.end();
    }
  }
}
