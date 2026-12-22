/**
 * 超导智联主后端根模块
 *
 * 功能：组装所有子模块，配置数据库连接（支持 PostgreSQL/SQLite/MySQL）
 * 数据库：优先 PostgreSQL，其次 SQLite，最后 MySQL
 */
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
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
import { PermissionsModule } from './permissions/permissions.module';
import { AuditModule } from './audit/audit.module';
import { RolesModule } from './roles/roles.module';
import { OpenclawModule } from './openclaw/openclaw.module';
import { TerminalModule } from './terminal/terminal.module';
import { InviteCodeModule } from './invites/invite-code.module';
import { AnnouncementModule } from './announcements/announcement.module';
import { DramaModule } from './drama/drama.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MemeModule } from './meme/meme.module';
import { PreferencesModule } from './preferences/preferences.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { HealthController } from './health.controller';

@Module({
  imports: [
    // 全局限流：每 60 秒最多 100 个请求
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),

    // 加载环境变量（优先 .env.dev，其次 .env）
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.dev', '.env'] }),

    // 数据库连接配置（根据 DB_TYPE 自动选择）
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const dbType = config.get<string>('DB_TYPE', 'postgres');

        // SQLite 模式（本地开发）
        if (dbType === 'sqlite') {
          return {
            type: 'better-sqlite3',
            database: config.get<string>('DB_PATH', './data/superlink.db'),
            autoLoadEntities: true,
            synchronize: config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
            migrations: [__dirname + '/../dist/migrations/*{.js,.ts}'],
            migrationsRun: false,
            logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          } as TypeOrmModuleOptions;
        }

        // PostgreSQL 模式（生产环境）
        if (dbType === 'postgres') {
          return {
            type: 'postgres',
            host: config.get<string>('DB_HOST', ''),
            port: config.get<number>('DB_PORT', 5432),
            username: config.get<string>('DB_USERNAME', 'superlink'),
            password: config.get<string>('DB_PASSWORD', ''),
            database: config.get<string>('DB_DATABASE', 'superlink'),
            autoLoadEntities: true,
            synchronize: config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
            migrations: [__dirname + '/../dist/migrations/*{.js,.ts}'],
            migrationsRun: config.get<string>('DB_MIGRATIONS_RUN', 'false') === 'true',
            logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          } as TypeOrmModuleOptions;
        }

        // MySQL 模式（备用）
        return {
          type: 'mysql',
          host: config.get<string>('DB_HOST', 'localhost'),
          port: config.get<number>('DB_PORT', 3306),
          username: config.get<string>('DB_USERNAME', 'superlink'),
          password: config.get<string>('DB_PASSWORD', ''),
          database: config.get<string>('DB_DATABASE', 'superlink'),
          autoLoadEntities: true,
          synchronize: config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
          migrations: [__dirname + '/../dist/migrations/*{.js,.ts}'],
          migrationsRun: false,
          logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          charset: 'utf8mb4',
          timezone: '+00:00',
        } as TypeOrmModuleOptions;
      },
    }),

    // 业务模块
    AuthModule,         // 认证模块
    UsersModule,        // 用户管理模块
    ProductsModule,     // 产品管理模块
    CategoriesModule,   // 分类管理模块
    MetricsModule,      // 服务器监控模块
    ServicesModule,     // 微服务管理模块
    PermissionsModule,  // 权限管理模块
    AuditModule,        // 操作审计模块
    RolesModule,        // 角色管理模块
    OpenclawModule,     // OpenClaw 配置模块
    TerminalModule,     // 终端管理模块
    InviteCodeModule,   // 邀请码模块
    AnnouncementModule, // 公告模块
    DramaModule,        // 短剧进度看板（只读透传 sidecar）
    NotificationsModule, // 个人通知（任务中心）
    MemeModule,          // 表情工坊（用户功能 + 渲染 sidecar）
    PreferencesModule,   // 个人偏好（主题等，服务端同步）
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
