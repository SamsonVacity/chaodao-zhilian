import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';
import { AbilitiesService } from './abilities.service';
import { ChannelMetricsService } from '../common/channel-metrics.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Ability, Channel])],
  providers: [AbilitiesService, ChannelMetricsService],
  exports: [AbilitiesService, ChannelMetricsService],
})
export class AbilitiesModule {}
