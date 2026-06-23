import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EvolutionService } from './evolution.service';
import { EvolutionController } from './evolution.controller';
import { Evolution } from './entities/evolution.entity';
import { EvolutionNode } from './entities/evolution-node.entity';
import { EvolutionState } from './entities/evolution-state.entity';
import { EvolutionAction } from './entities/evolution-action.entity';
import { EvolutionGateReport } from './entities/evolution-gate-report.entity';
import { Novel } from '../novels/entities/novel.entity';
import { User } from '../users/entities/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Evolution, EvolutionNode,
      EvolutionState, EvolutionAction, EvolutionGateReport,
      Novel, User,
    ]),
  ],
  controllers: [EvolutionController],
  providers: [EvolutionService],
  exports: [EvolutionService],
})
export class EvolutionModule {}
