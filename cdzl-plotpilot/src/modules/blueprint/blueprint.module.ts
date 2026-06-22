import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BlueprintController } from './blueprint.controller';
import { BlueprintService } from './blueprint.service';
import { StoryStructure } from './entities/story-structure.entity';
import { ChapterBlueprint } from './entities/chapter-blueprint.entity';
import { ActPlan } from './entities/act-plan.entity';

@Module({
  imports: [TypeOrmModule.forFeature([StoryStructure, ChapterBlueprint, ActPlan])],
  controllers: [BlueprintController],
  providers: [BlueprintService],
  exports: [BlueprintService],
})
export class BlueprintModule {}
