import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';

// Entities
import { LlmProfile } from './entities/llm-profile.entity';
import { LlmConfigMeta } from './entities/llm-config-meta.entity';
import { EmbeddingConfig } from './entities/embedding-config.entity';
import { PromptTemplate } from './entities/prompt-template.entity';
import { PromptNode } from './entities/prompt-node.entity';
import { PromptVersion } from './entities/prompt-version.entity';
import { PromptWorkflow } from './entities/prompt-workflow.entity';
import { PromptBinding } from './entities/prompt-binding.entity';
import { VariableRegistry } from './entities/variable-registry.entity';

// Profiles
import { LlmProfilesController } from './profiles/profiles.controller';
import { LlmProfilesService } from './profiles/profiles.service';

// Config
import { LlmConfigController } from './config/config.controller';
import { LlmConfigService } from './config/config.service';

// Prompts
import { PromptsController } from './prompts/prompts.controller';
import { PromptsService } from './prompts/prompts.service';

// Variables
import { VariablesController } from './variables/variables.controller';
import { VariablesService } from './variables/variables.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      LlmProfile,
      LlmConfigMeta,
      EmbeddingConfig,
      PromptTemplate,
      PromptNode,
      PromptVersion,
      PromptWorkflow,
      PromptBinding,
      VariableRegistry,
    ]),
  ],
  controllers: [
    LlmProfilesController,
    LlmConfigController,
    PromptsController,
    VariablesController,
  ],
  providers: [
    LlmProfilesService,
    LlmConfigService,
    PromptsService,
    VariablesService,
  ],
  exports: [
    LlmProfilesService,
    LlmConfigService,
    PromptsService,
    VariablesService,
  ],
})
export class LlmModule {}
