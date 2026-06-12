import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ChannelsModule } from './channels/channels.module';
import { TokensModule } from './tokens/tokens.module';
import { ModelsModule } from './models/models.module';
import { LogsModule } from './logs/logs.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { SyncModule } from './sync/sync.module';
import { ProxyModule } from './proxy/proxy.module';
import { AbilitiesModule } from './abilities/abilities.module';
import { MonitorModule } from './monitor/monitor.module';
import { RatesModule } from './rates/rates.module';
import { CouponsModule } from './coupons/coupons.module';
import { InvitesModule } from './invites/invites.module';
import { AdminModule } from './admin/admin.module';
import { CacheModule } from './cache/cache.module';
import { Channel } from './channels/channel.entity';
import { Token } from './tokens/token.entity';
import { Model } from './models/model.entity';
import { Log } from './logs/log.entity';
import { Ability } from './abilities/ability.entity';
import { Rate } from './rates/rate.entity';
import { Coupon } from './coupons/coupon.entity';
import { Invite } from './invites/invite.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.dev', '.env'] }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'better-sqlite3',
        database: config.get<string>('DB_PATH', './data/cdzl-models.db'),
        entities: [Channel, Token, Model, Log, Ability, Rate, Coupon, Invite],
        synchronize: true,
        logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
      }),
    }),
    ScheduleModule.forRoot(),
    ChannelsModule,
    TokensModule,
    ModelsModule,
    LogsModule,
    DashboardModule,
    SyncModule,
    ProxyModule,
    AbilitiesModule,
    MonitorModule,
    RatesModule,
    CouponsModule,
    InvitesModule,
    AdminModule,
    CacheModule,
  ],
})
export class AppModule {}
