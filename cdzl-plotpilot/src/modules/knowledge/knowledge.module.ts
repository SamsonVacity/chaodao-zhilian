import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeController } from './knowledge.controller';
import { Triple } from './entities/triple.entity';
import { ChapterSummary } from './entities/chapter-summary.entity';
import { KnowledgeNote } from './entities/knowledge-note.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Triple, ChapterSummary, KnowledgeNote, Novel])],
  controllers: [KnowledgeController],
  providers: [KnowledgeService],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
