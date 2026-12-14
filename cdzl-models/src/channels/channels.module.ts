import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from './channel.entity';
import { Log } from '../logs/log.entity';
import { ChannelsService } from './channels.service';
import { ChannelsController } from './channels.controller';
import { CryptoService } from '../common/crypto.service';
import { ChannelHealthModule } from './channel-health.module';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, Log]), ChannelHealthModule],
  controllers: [ChannelsController],
  providers: [ChannelsService, CryptoService],
  exports: [ChannelsService],
})
export class ChannelsModule {}
