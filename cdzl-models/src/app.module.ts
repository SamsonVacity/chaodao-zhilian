import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ChannelsModule } from './channels/channels.module';
import { ChannelHealthModule } from './channels/channel-health.module';
import { TokensModule } from './tokens/tokens.module';
import { GrantsModule } from './grants/grants.module';
import { ModelsModule } from './models/models.module';
import { CustomModelModule } from './models/custom-model.module';
import { LogsModule } from './logs/logs.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ProxyModule } from './proxy/proxy.module';
import { AbilitiesModule } from './abilities/abilities.module';
import { MonitorModule } from './monitor/monitor.module';
import { RatesModule } from './rates/rates.module';
import { CouponsModule } from './coupons/coupons.module';
import { InvitesModule } from './invites/invites.module';
import { AdminModule } from './admin/admin.module';
import { CacheModule } from './cache/cache.module';
import { HealthModule } from './health/health.module';
import { PrometheusModule } from './metrics/prometheus.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { CatalogModule } from './catalog/catalog.module';
import { CryptoService } from './common/crypto.service';
import { MigrationService } from './common/migration.service';

import { Channel } from './channels/channel.entity';
import { ChannelHealthLog } from './channels/channel-health.entity';
import { Token } from './tokens/token.entity';
import { TokenGrant } from './grants/grant.entity';
import { Model } from './models/model.entity';
import { CustomModel } from './models/custom-model.entity';
import { ProviderLabel } from './models/provider-label.entity';
import { Log } from './logs/log.entity';
import { Ability } from './abilities/ability.entity';
import { Rate } from './rates/rate.entity';
import { Coupon } from './coupons/coupon.entity';
import { Invite } from './invites/invite.entity';
import { Webhook } from './webhooks/webhook.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.dev', '.env'] }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): TypeOrmModuleOptions => {
        const dbType = config.get<string>('DB_TYPE', 'postgres');

        if (dbType === 'postgres') {
          return {
            type: 'postgres',
            host: config.get<string>('DB_HOST', '127.0.0.1'),
            port: config.get<number>('DB_PORT', 5432),
            username: config.get<string>('DB_USERNAME', 'superlink'),
            password: config.get<string>('DB_PASSWORD', ''),
            database: config.get<string>('DB_DATABASE', 'superlink'),
            entities: [Channel, ChannelHealthLog, Token, TokenGrant, Model, CustomModel, ProviderLabel, Log, Ability, Rate, Coupon, Invite, Webhook],
            synchronize: config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
            migrations: [__dirname + '/../dist/migrations/*{.js,.ts}'],
            migrationsRun: config.get<string>('DB_MIGRATIONS_RUN', 'false') === 'true',
            logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          };
        }

        return {
          type: 'better-sqlite3',
          database: config.get<string>('DB_PATH', './data/cdzl-models.db'),
          entities: [Channel, ChannelHealthLog, Token, TokenGrant, Model, CustomModel, ProviderLabel, Log, Ability, Rate, Coupon, Invite, Webhook],
          synchronize: config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
          logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
        };
      },
    }),
    ScheduleModule.forRoot(),
    ChannelsModule,
    ChannelHealthModule,
    TokensModule,
    GrantsModule,
    ModelsModule,
    CustomModelModule,
    CatalogModule,
    LogsModule,
    DashboardModule,
    ProxyModule,
    AbilitiesModule,
    MonitorModule,
    RatesModule,
    CouponsModule,
    InvitesModule,
    AdminModule,
    CacheModule,
    HealthModule,
    PrometheusModule,
    WebhooksModule,
  ],
  providers: [
    CryptoService,
    MigrationService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
  exports: [CryptoService],
})
export class AppModule {}
