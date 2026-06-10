import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { MonitorService } from './monitor.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Channel])],
  providers: [MonitorService],
  exports: [MonitorService],
})
export class MonitorModule {}
