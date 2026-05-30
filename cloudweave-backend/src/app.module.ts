import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsModule } from './projects/projects.module';
import { ChaptersModule } from './chapters/chapters.module';
import { OutlinesModule } from './outlines/outlines.module';
import { CharactersModule } from './characters/characters.module';
import { WorldbuildingModule } from './worldbuilding/worldbuilding.module';
import { AiModule } from './ai/ai.module';
import { PipelineModule } from './pipeline/pipeline.module';
import { ExportModule } from './export/export.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    // 全局配置
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),

    // 数据库连接（复用超导智联 PostgreSQL）
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('DB_HOST', '100.90.144.106'),
        port: config.get<number>('DB_PORT', 5433),
        username: config.get('DB_USERNAME', 'superlink'),
        password: config.get('DB_PASSWORD', ''),
        database: config.get('DB_DATABASE', 'superlink'),
        autoLoadEntities: true,
        synchronize: true, // 开发阶段自动同步 schema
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
    HealthModule,
  ],
})
export class AppModule {}
