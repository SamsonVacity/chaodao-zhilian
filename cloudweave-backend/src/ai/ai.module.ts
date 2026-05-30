import { Module } from '@nestjs/common';
import { DeepSeekAdapter } from './adapters/deepseek.adapter';
import { OpenAiAdapter } from './adapters/openai.adapter';
import { MiniMaxAdapter } from './adapters/minimax.adapter';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';

@Module({
  controllers: [AiController],
  providers: [DeepSeekAdapter, OpenAiAdapter, MiniMaxAdapter, AiService],
  exports: [AiService],
})
export class AiModule {}
