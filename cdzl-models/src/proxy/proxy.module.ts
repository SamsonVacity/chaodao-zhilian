import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { ProxyController } from './proxy.controller';
import { ProxyService } from './proxy.service';
import { TokenAuthMiddleware } from './proxy.middleware';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, Token, Log])],
  controllers: [ProxyController],
  providers: [ProxyService, TokenAuthMiddleware],
})
export class ProxyModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TokenAuthMiddleware)
      .forRoutes('proxy/v1/chat/completions', 'proxy/v1/embeddings');
  }
}
