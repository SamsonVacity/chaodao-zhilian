import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { ProxyController } from './proxy.controller';
import { ProxyService } from './proxy.service';
import { TokenAuthMiddleware } from './proxy.middleware';
import { TokensModule } from '../tokens/tokens.module';
import { RatesModule } from '../rates/rates.module';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, Token, Log]), TokensModule, RatesModule],
  controllers: [ProxyController],
  providers: [ProxyService, TokenAuthMiddleware],
})
export class ProxyModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TokenAuthMiddleware)
      .forRoutes(
        'v1/chat/completions',
        'v1/embeddings',
        'v1/models',
        'v1/images/generations',
        'v1/audio/transcriptions',
        'v1/audio/translations',
        'v1/audio/speech',
      );
  }
}
