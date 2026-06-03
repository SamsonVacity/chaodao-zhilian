import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Project } from '../projects/entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiModule } from '../ai/ai.module';
import { CommonModule } from '../common/common.module';
import { PipelineService } from './pipeline.service';
import {
  ConceptStage,
  CharacterStage,
  OutlineStage,
  DraftStage,
  ReviseStage,
  PolishStage,
  CompileStage,
} from './stages';
import { PipelineController } from './pipeline.controller';
import { DraftProcessor, ReviseProcessor, PolishProcessor } from './processors';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, Chapter, Outline, Character]),
    BullModule.registerQueue(
      { name: 'draft', defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 } } },
      { name: 'revise', defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 } } },
      { name: 'polish', defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 } } },
    ),
    AiModule,
    CommonModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET', 'superlink2026jwt'),
        signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', '24h') },
      }),
    }),
  ],
  controllers: [PipelineController],
  providers: [
    ConceptStage,
    CharacterStage,
    OutlineStage,
    DraftStage,
    ReviseStage,
    PolishStage,
    CompileStage,PipelineService, DraftProcessor, ReviseProcessor, PolishProcessor],
  exports: [PipelineService],
})
export class PipelineModule {}
