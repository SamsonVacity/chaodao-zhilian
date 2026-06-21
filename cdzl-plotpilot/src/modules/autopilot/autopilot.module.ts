import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AutopilotService } from './autopilot.service';
import { AutopilotController } from './autopilot.controller';
import { AutoTask } from './entities/auto-task.entity';
import { AutoRunLog } from './entities/auto-run-log.entity';
import { AutoSchedule } from './entities/auto-schedule.entity';
import { Novel } from '../novels/entities/novel.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AutoTask, AutoRunLog, AutoSchedule, Novel])],
  controllers: [AutopilotController],
  providers: [AutopilotService],
  exports: [AutopilotService],
})
export class AutopilotModule {}
