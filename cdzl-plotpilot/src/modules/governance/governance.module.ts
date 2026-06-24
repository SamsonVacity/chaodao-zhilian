import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GovernanceService } from './governance.service';
import { GovernanceController } from './governance.controller';
import { NarrativeContract } from './entities/narrative-contract.entity';
import { NarrativeBudget } from './entities/narrative-budget.entity';
import { Storyline } from '../planning/entities/storyline.entity';
import { Novel } from '../novels/entities/novel.entity';
import { User } from '../users/entities/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      NarrativeContract, NarrativeBudget, Storyline,
      Novel, User,
    ]),
  ],
  controllers: [GovernanceController],
  providers: [GovernanceService],
  exports: [GovernanceService],
})
export class GovernanceModule {}
