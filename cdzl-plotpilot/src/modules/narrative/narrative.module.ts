import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NarrativeService } from './narrative.service';
import { NarrativeController } from './narrative.controller';
import { NarrativeAnalysis } from './entities/narrative-analysis.entity';
import { NarrativeBeat } from './entities/narrative-beat.entity';
import { NarrativeFact } from './entities/narrative-fact.entity';
import { NarrativeDebt } from './entities/narrative-debt.entity';
import { NarrativeStateLock } from './entities/narrative-state-lock.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      NarrativeAnalysis, NarrativeBeat,
      NarrativeFact, NarrativeDebt, NarrativeStateLock,
      Novel, Chapter,
    ]),
  ],
  controllers: [NarrativeController],
  providers: [NarrativeService],
  exports: [NarrativeService],
})
export class NarrativeModule {}
