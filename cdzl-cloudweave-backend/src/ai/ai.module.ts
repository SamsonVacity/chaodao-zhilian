import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeepSeekAdapter } from './adapters/deepseek.adapter';
import { OpenAiAdapter } from './adapters/openai.adapter';
import { MiniMaxAdapter } from './adapters/minimax.adapter';
import { MiMoAdapter } from './adapters/mimo.adapter';
import { PromptsModule } from './prompts/prompts.module';
import { ModelKeysClientModule } from '../model-keys-client/model-keys-client.module';
import { Project } from '../projects/entities/project.entity';
import { WorldSetting } from '../worldbuilding/entities/world-setting.entity';
import { Character } from '../characters/entities/character.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { AiService } from './ai.service';
import { AgentService } from './agent.service';
import { AiController } from './ai.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, WorldSetting, Character, Outline, Chapter]),
    PromptsModule,
    ModelKeysClientModule,
  ],
  controllers: [AiController],
  providers: [DeepSeekAdapter, OpenAiAdapter, MiniMaxAdapter, MiMoAdapter, AiService, AgentService],
  exports: [AiService, AgentService, PromptsModule],
})
export class AiModule {}
