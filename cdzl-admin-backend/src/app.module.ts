/**
 * 管理后台根模块
 *
 * 功能：组装所有子模块，配置数据库连接和全局限流
 * 数据库：PostgreSQL（NAS 服务器）
 * 端口：3100
 */
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { PermissionsModule } from './permissions/permissions.module';
import { ServicesModule } from './services/services.module';
import { AuditModule } from './audit/audit.module';
import { OpenclawModule } from './openclaw/openclaw.module';
import { ModelApiKeysModule } from './model-api-keys/model-api-keys.module';

@Module({
  imports: [
    // 全局限流：每 60 秒最多 100 个请求
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),

    // 加载 .env 环境变量
    ConfigModule.forRoot({ isGlobal: true }),

    // PostgreSQL 数据库连接配置
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): TypeOrmModuleOptions => ({
        type: 'postgres',
        host: config.get('DB_HOST', ''),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get('DB_USERNAME', 'superlink'),
        password: config.get('DB_PASSWORD', ''),
        database: config.get('DB_DATABASE', 'superlink'),
        autoLoadEntities: true,   // 自动加载实体
        synchronize: false,       // 关闭自动同步，改用 migration
        migrations: [__dirname + '/../dist/migrations/*{.js,.ts}'],
        migrationsRun: true,      // 启动时自动执行 migration
        logging: config.get('LOG_LEVEL') === 'debug',
      }),
    }),

    // 业务模块
    AuthModule,         // 认证模块（登录、JWT）
    UsersModule,        // 用户管理模块
    RolesModule,        // 角色管理模块
    PermissionsModule,  // 权限管理模块
    ServicesModule,     // 服务注册模块
    AuditModule,        // 操作审计模块
    OpenclawModule,     // OpenClaw 配置模块
    ModelApiKeysModule, // 模型 API Key 管理模块
  ],
})
export class AppModule {}
