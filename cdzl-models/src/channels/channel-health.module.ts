import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChannelHealthLog } from './channel-health.entity';
import { ChannelHealthService } from './channel-health.service';
import { ChannelHealthController } from './channel-health.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ChannelHealthLog])],
  controllers: [ChannelHealthController],
  providers: [ChannelHealthService],
  exports: [ChannelHealthService],
})
export class ChannelHealthModule {}
