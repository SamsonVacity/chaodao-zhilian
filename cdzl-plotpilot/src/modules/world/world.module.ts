import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorldController } from './world.controller';
import { WorldService } from './world.service';
import { WorldSetting } from '../bible/entities/world-setting.entity';
import { KnowledgeGraph } from './entities/knowledge-graph.entity';
import { Chronicle } from './entities/chronicle.entity';
import { CharacterCast } from './entities/character-cast.entity';

@Module({
  imports: [TypeOrmModule.forFeature([WorldSetting, KnowledgeGraph, Chronicle, CharacterCast])],
  controllers: [WorldController],
  providers: [WorldService],
  exports: [WorldService],
})
export class WorldModule {}
