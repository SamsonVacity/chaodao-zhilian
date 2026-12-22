import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { CustomModel } from '../models/custom-model.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { Webhook } from '../webhooks/webhook.entity';
import { ProxyController } from './proxy.controller';
import { OpenAiCompatController } from './openai-compat.controller';
import { ModelBudgetController } from './model-budget.controller';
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
  imports: [TypeOrmModule.forFeature([Channel, CustomModel, Token, Log, Webhook]), TokensModule, RatesModule],
  controllers: [ProxyController, OpenAiCompatController, ModelBudgetController],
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
      .forRoutes(ProxyController, OpenAiCompatController);
  }
}
