import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { JwtStrategy } from './common/strategies/jwt.strategy';
import { ProjectsModule } from './projects/projects.module';
import { ChaptersModule } from './chapters/chapters.module';
import { OutlinesModule } from './outlines/outlines.module';
import { CharactersModule } from './characters/characters.module';
import { WorldbuildingModule } from './worldbuilding/worldbuilding.module';
import { AiModule } from './ai/ai.module';
import { PipelineModule } from './pipeline/pipeline.module';
import { ExportModule } from './export/export.module';
import { RelationsModule } from './relations/relations.module';
import { AgentsModule } from './agents/agents.module';
import { HealthModule } from './health/health.module';
import { ModelKeysClientModule } from './model-keys-client/model-keys-client.module';
import { CommonModule } from './common/common.module';
import { WritingSessionsModule } from './writing-sessions/writing-sessions.module';

@Module({
  imports: [
    // 全局配置
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),

    // Passport + JWT
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET', 'superlink2026jwt'),
        signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', '24h') },
      }),
    }),

    // 数据库连接
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('DB_HOST', '192.168.31.168'),
        port: config.get<number>('DB_PORT', 5433),
        username: config.get('DB_USERNAME', 'superlink'),
        password: config.get('DB_PASSWORD', ''),
        database: config.get('DB_DATABASE', 'superlink'),
        autoLoadEntities: true,
        synchronize: true,
      }),
    }),

    // Redis / BullMQ
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        redis: {
          host: config.get('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
        },
      }),
    }),

    // 业务模块
    ProjectsModule,
    ChaptersModule,
    OutlinesModule,
    CharactersModule,
    WorldbuildingModule,
    AiModule,
    PipelineModule,
    ExportModule,
    RelationsModule,
    AgentsModule,
    HealthModule,
    ModelKeysClientModule,
    CommonModule,
    WritingSessionsModule,
  ],
  providers: [
    // JWT 策略
    JwtStrategy,
    // 全局 JWT 认证
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
