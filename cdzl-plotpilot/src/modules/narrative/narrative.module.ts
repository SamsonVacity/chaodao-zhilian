import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NarrativeService } from './narrative.service';
import { NarrativeController } from './narrative.controller';
import { NarrativeAnalysis } from './entities/narrative-analysis.entity';
import { NarrativeBeat } from './entities/narrative-beat.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';

@Module({
  imports: [TypeOrmModule.forFeature([NarrativeAnalysis, NarrativeBeat, Novel, Chapter])],
  controllers: [NarrativeController],
  providers: [NarrativeService],
  exports: [NarrativeService],
})
export class NarrativeModule {}
