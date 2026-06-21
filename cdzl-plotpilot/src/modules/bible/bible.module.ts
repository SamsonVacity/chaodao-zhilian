import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BibleService } from './bible.service';
import { BibleController } from './bible.controller';
import { Character } from './entities/character.entity';
import { CharacterRelation } from './entities/character-relation.entity';
import { WorldSetting } from './entities/world-setting.entity';
import { Location } from './entities/location.entity';
import { Timeline } from './entities/timeline.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Character, CharacterRelation, WorldSetting, Location, Timeline, Novel])],
  controllers: [BibleController],
  providers: [BibleService],
  exports: [BibleService],
})
export class BibleModule {}
