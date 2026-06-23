import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChapterElementService } from './chapter-element.service';
import { ChapterElementController } from './chapter-element.controller';
import { ChapterElement } from './entities/chapter-element.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ChapterElement, Novel])],
  controllers: [ChapterElementController],
  providers: [ChapterElementService],
  exports: [ChapterElementService],
})
export class ChapterElementModule {}
