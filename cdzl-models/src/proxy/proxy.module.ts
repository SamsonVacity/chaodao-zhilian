import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { Webhook } from '../webhooks/webhook.entity';
import { ProxyController } from './proxy.controller';
import { ProxyService } from './proxy.service';
import { ProxyGateway } from './proxy.gateway';
import { TokenAuthMiddleware } from './proxy.middleware';
import { TokensModule } from '../tokens/tokens.module';
import { RatesModule } from '../rates/rates.module';
import { LogsBufferService } from '../logs/logs-buffer.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { CryptoService } from '../common/crypto.service';
import { RateLimiterService } from '../tokens/rate-limiter.service';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, Token, Log, Webhook]), TokensModule, RatesModule],
  controllers: [ProxyController],
  providers: [
    ProxyService,
    ProxyGateway,
    TokenAuthMiddleware,
    LogsBufferService,
    WebhooksService,
    CryptoService,
    RateLimiterService,
  ],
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
