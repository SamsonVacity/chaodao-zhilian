import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChaptersController } from './chapters.controller';
import { ChaptersService } from './chapters.service';
import { StyleAnalyzerService } from './style-analyzer.service';
import { ChapterReviewService } from './chapter-review.service';
import { Chapter } from './entities/chapter.entity';
import { ChapterDraft } from './entities/chapter-draft.entity';
import { ChapterMicroBeat } from './entities/chapter-micro-beat.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Character } from '../bible/entities/character.entity';
import { WorldSetting } from '../bible/entities/world-setting.entity';
import { User } from '../users/entities/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Chapter, ChapterDraft, ChapterMicroBeat, Novel,
      Foreshadow, Character, WorldSetting, User,
    ]),
  ],
  controllers: [ChaptersController],
  providers: [ChaptersService, StyleAnalyzerService, ChapterReviewService],
  exports: [ChaptersService, StyleAnalyzerService, ChapterReviewService],
})
export class ChaptersModule {}
