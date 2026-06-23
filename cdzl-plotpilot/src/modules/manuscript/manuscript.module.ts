import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ManuscriptService } from './manuscript.service';
import { ManuscriptController } from './manuscript.controller';
import { ManuscriptIndex } from './entities/manuscript-index.entity';
import { BibleProp } from './entities/bible-prop.entity';
import { ChapterEntityMention } from './entities/chapter-entity-mention.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Character } from '../bible/entities/character.entity';
import { Location } from '../bible/entities/location.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ManuscriptIndex,
      BibleProp,
      ChapterEntityMention,
      Novel,
      Chapter,
      Character,
      Location,
    ]),
  ],
  controllers: [ManuscriptController],
  providers: [ManuscriptService],
  exports: [ManuscriptService],
})
export class ManuscriptModule {}
