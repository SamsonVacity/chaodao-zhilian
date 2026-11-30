import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Token } from './token.entity';
import { TokensService } from './tokens.service';
import { TokensController } from './tokens.controller';
import { LogsModule } from '../logs/logs.module';
import { TokenEventBus } from './token-event-bus.service';

@Module({
  imports: [TypeOrmModule.forFeature([Token]), LogsModule],
  controllers: [TokensController],
  providers: [TokensService, TokenEventBus],
  exports: [TokensService, TokenEventBus],
})
export class TokensModule {}
