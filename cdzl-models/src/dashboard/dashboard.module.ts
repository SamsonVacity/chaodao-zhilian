import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Log } from '../logs/log.entity';
import { Token } from '../tokens/token.entity';
import { Channel } from '../channels/channel.entity';
import { Model } from '../models/model.entity';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Log, Token, Channel, Model])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
