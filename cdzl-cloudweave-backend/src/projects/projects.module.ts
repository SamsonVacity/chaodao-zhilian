import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from './entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { WorldSetting } from '../worldbuilding/entities/world-setting.entity';
import { GenerationHistory } from './entities/generation-history.entity';
import { AgentTask } from './entities/agent-task.entity';
import { Export } from '../export/entities/export.entity';
import { CommonModule } from '../common/common.module';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';

const entities = [
  Project, Chapter, Outline, Character,
  WorldSetting, GenerationHistory, AgentTask, Export,
];

@Module({
  imports: [TypeOrmModule.forFeature(entities), CommonModule],
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
