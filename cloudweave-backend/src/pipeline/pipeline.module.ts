import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from '../projects/entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiModule } from '../ai/ai.module';
import { PipelineService } from './pipeline.service';
import { PipelineController } from './pipeline.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, Chapter, Outline, Character]),
    AiModule,
  ],
  controllers: [PipelineController],
  providers: [PipelineService],
  exports: [PipelineService],
})
export class PipelineModule {}
