import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ability } from './ability.entity';
import { Channel } from '../channels/channel.entity';
import { CustomModel } from '../models/custom-model.entity';
import { AbilitiesService } from './abilities.service';
import { ChannelMetricsService } from '../common/channel-metrics.service';
import { CacheModule } from '../cache/cache.module';
import { ChannelHealthModule } from '../channels/channel-health.module';
import { RatesModule } from '../rates/rates.module';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Ability, Channel, CustomModel]), CacheModule, ChannelHealthModule, RatesModule],
  providers: [AbilitiesService, ChannelMetricsService],
  exports: [AbilitiesService, ChannelMetricsService],
})
export class AbilitiesModule {}
