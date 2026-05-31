import { Module } from '@nestjs/common';
import { DeepSeekAdapter } from './adapters/deepseek.adapter';
import { OpenAiAdapter } from './adapters/openai.adapter';
import { MiniMaxAdapter } from './adapters/minimax.adapter';
import { MiMoAdapter } from './adapters/mimo.adapter';
import { PromptsModule } from './prompts/prompts.module';
import { ModelKeysClientModule } from '../model-keys-client/model-keys-client.module';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';

@Module({
  imports: [PromptsModule, ModelKeysClientModule],
  controllers: [AiController],
  providers: [DeepSeekAdapter, OpenAiAdapter, MiniMaxAdapter, MiMoAdapter, AiService],
  exports: [AiService, PromptsModule],
})
export class AiModule {}
