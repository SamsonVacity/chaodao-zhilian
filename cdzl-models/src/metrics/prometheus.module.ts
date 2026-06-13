import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { PrometheusController } from './prometheus.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, Token, Log])],
  controllers: [PrometheusController],
})
export class PrometheusModule {}
