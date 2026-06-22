import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EvolutionService } from './evolution.service';
import { EvolutionController } from './evolution.controller';
import { Evolution } from './entities/evolution.entity';
import { EvolutionNode } from './entities/evolution-node.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Evolution, EvolutionNode, Novel])],
  controllers: [EvolutionController],
  providers: [EvolutionService],
  exports: [EvolutionService],
})
export class EvolutionModule {}
