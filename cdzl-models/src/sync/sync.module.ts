import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ModelsModule } from '../models/models.module';
import { SyncService } from './sync.service';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ModelsModule,
  ],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
