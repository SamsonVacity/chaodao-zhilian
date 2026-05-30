import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { AiService } from './ai.service';
import { PromptsService } from './prompts/prompts.service';
import { GenerateDto } from './dto/generate.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('AI 模型')
@Controller('ai')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AiController {
  constructor(
    private readonly service: AiService,
    private readonly prompts: PromptsService,
  ) {}

  @Get('models')
  @ApiOperation({ summary: '获取可用模型列表' })
  @ApiResponse({ status: 200, description: '模型列表' })
  getModels() {
    return this.service.getModels();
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
}
