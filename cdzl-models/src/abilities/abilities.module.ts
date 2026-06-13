import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';
import { AbilitiesService } from './abilities.service';
import { ChannelMetricsService } from '../common/channel-metrics.service';
import { CacheModule } from '../cache/cache.module';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Ability, Channel]), CacheModule],
  providers: [AbilitiesService, ChannelMetricsService],
  exports: [AbilitiesService, ChannelMetricsService],
})
export class AbilitiesModule {}
