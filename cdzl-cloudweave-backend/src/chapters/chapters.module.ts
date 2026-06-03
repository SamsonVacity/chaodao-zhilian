import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Chapter } from './entities/chapter.entity';
import { Project } from '../projects/entities/project.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiModule } from '../ai/ai.module';
import { ChaptersService } from './chapters.service';
import { ChaptersController } from './chapters.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Chapter, Project, Outline, Character]), AiModule],
  controllers: [ChaptersController],
  providers: [ChaptersService],
  exports: [ChaptersService],
})
export class ChaptersModule {}
