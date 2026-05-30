import { Module } from '@nestjs/common';
import { DeepSeekAdapter } from './adapters/deepseek.adapter';
import { OpenAiAdapter } from './adapters/openai.adapter';
import { MiniMaxAdapter } from './adapters/minimax.adapter';
import { PromptsModule } from './prompts/prompts.module';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';

@Module({
  imports: [PromptsModule],
  controllers: [AiController],
  providers: [DeepSeekAdapter, OpenAiAdapter, MiniMaxAdapter, AiService],
  exports: [AiService, PromptsModule],
})
export class AiModule {}
