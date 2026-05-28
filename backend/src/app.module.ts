import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProductsModule } from './products/products.module';
import { CategoriesModule } from './categories/categories.module';
import { MetricsModule } from './metrics/metrics.module';
import { ServicesModule } from './services/services.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { PermissionsModule } from './permissions/permissions.module';

@Module({
  imports: [
    // 全局限流: 每60秒最多100个请求
    ThrottlerModule.forRoot([{
      ttl: 60000,
      limit: 100,
    }]),

    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.dev', '.env'],
    }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const dbType = config.get<string>('DB_TYPE', 'postgres');

        if (dbType === 'sqlite') {
          return {
            type: 'better-sqlite3',
            database: config.get<string>('DB_PATH', './data/superlink.db'),
            autoLoadEntities: true,
            synchronize: true,
            logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          } as TypeOrmModuleOptions;
        }

        if (dbType === 'postgres') {
          return {
            type: 'postgres',
            host: config.get<string>('DB_HOST', '100.90.144.106'),
            port: config.get<number>('DB_PORT', 5432),
            username: config.get<string>('DB_USERNAME', 'superlink'),
            password: config.get<string>('DB_PASSWORD', 'superlink_secret'),
            database: config.get<string>('DB_DATABASE', 'superlink'),
            autoLoadEntities: true,
            synchronize: true,
            logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          } as TypeOrmModuleOptions;
        }

        return {
          type: 'mysql',
          host: config.get<string>('DB_HOST', 'localhost'),
          port: config.get<number>('DB_PORT', 3306),
          username: config.get<string>('DB_USERNAME', 'superlink'),
          password: config.get<string>('DB_PASSWORD', 'superlink_secret'),
          database: config.get<string>('DB_DATABASE', 'superlink'),
          autoLoadEntities: true,
          synchronize: true,
          logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          charset: 'utf8mb4',
          timezone: '+00:00',
        } as TypeOrmModuleOptions;
      },
    }),

    AuthModule,
    UsersModule,
    ProductsModule,
    CategoriesModule,
    MetricsModule,
    ServicesModule,
    ApiKeysModule,
    PermissionsModule,
  ],
})
export class AppModule {}
