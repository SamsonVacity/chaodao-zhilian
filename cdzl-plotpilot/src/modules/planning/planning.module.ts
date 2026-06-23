import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlanningService } from './planning.service';
import { PlanningController } from './planning.controller';
import { StoryNode } from './entities/story-node.entity';
import { Storyline } from './entities/storyline.entity';
import { PlotArc } from './entities/plot-arc.entity';
import { PlotPoint } from './entities/plot-point.entity';
import { Foreshadow } from './entities/foreshadow.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { User } from '../users/entities/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([StoryNode, Storyline, PlotArc, PlotPoint, Foreshadow, Novel, Chapter, User])],
  controllers: [PlanningController],
  providers: [PlanningService],
  exports: [PlanningService],
})
export class PlanningModule {}
