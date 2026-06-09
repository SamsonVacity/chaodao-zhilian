import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChannelsModule } from './channels/channels.module';
import { TokensModule } from './tokens/tokens.module';
import { ModelsModule } from './models/models.module';
import { LogsModule } from './logs/logs.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { SyncModule } from './sync/sync.module';
import { ProxyModule } from './proxy/proxy.module';
import { Channel } from './channels/channel.entity';
import { Token } from './tokens/token.entity';
import { Model } from './models/model.entity';
import { Log } from './logs/log.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.dev', '.env'] }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'better-sqlite3',
        database: config.get<string>('DB_PATH', './data/cdzl-models.db'),
        entities: [Channel, Token, Model, Log],
        synchronize: true, // 开发阶段自动同步表结构
        logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
      }),
    }),
    ChannelsModule,
    TokensModule,
    ModelsModule,
    LogsModule,
    DashboardModule,
    SyncModule,
    ProxyModule,
  ],
})
export class AppModule {}
