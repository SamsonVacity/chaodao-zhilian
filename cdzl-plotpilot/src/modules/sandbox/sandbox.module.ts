import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SandboxController } from './sandbox.controller';
import { SandboxService } from './sandbox.service';
import { Character } from '../bible/entities/character.entity';
import { CharacterRelation } from '../bible/entities/character-relation.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { NarrativeBeat } from '../narrative/entities/narrative-beat.entity';
import { Novel } from '../novels/entities/novel.entity';
import { BibleModule } from '../bible/bible.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Character,
      CharacterRelation,
      Chapter,
      NarrativeBeat,
      Novel,
    ]),
    BibleModule,
  ],
  controllers: [SandboxController],
  providers: [SandboxService],
  exports: [SandboxService],
})
export class SandboxModule {}
