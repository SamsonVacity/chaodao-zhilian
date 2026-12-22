import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Log } from './log.entity';
import { LogsService } from './logs.service';
import { LogsBufferService } from './logs-buffer.service';
import { LogsController } from './logs.controller';
import { LogsUsageSelfController } from './logs-usage-self.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Log])],
  controllers: [LogsController, LogsUsageSelfController],
  providers: [LogsService, LogsBufferService],
  exports: [LogsService, LogsBufferService],
})
export class LogsModule {}
