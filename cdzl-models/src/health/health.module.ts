import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { HealthController } from './health.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, Token, Log])],
  controllers: [HealthController],
})
export class HealthModule {}
