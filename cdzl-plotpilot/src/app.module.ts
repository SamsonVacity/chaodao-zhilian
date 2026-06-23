import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { NovelsModule } from './modules/novels/novels.module';
import { ChaptersModule } from './modules/chapters/chapters.module';
import { LlmModule } from './modules/llm/llm.module';
import { BibleModule } from './modules/bible/bible.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { PlanningModule } from './modules/planning/planning.module';
import { GenerationModule } from './modules/generation/generation.module';
import { AutopilotModule } from './modules/autopilot/autopilot.module';
import { VectorModule } from './modules/vector/vector.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { PropsModule } from './modules/props/props.module';
import { EvolutionModule } from './modules/evolution/evolution.module';
import { MemoryModule } from './modules/memory/memory.module';
import { CheckpointModule } from './modules/checkpoint/checkpoint.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { CodexModule } from './modules/codex/codex.module';
import { ManuscriptModule } from './modules/manuscript/manuscript.module';
import { NarrativeModule } from './modules/narrative/narrative.module';
import { AnalystModule } from './modules/analyst/analyst.module';
import { ReaderModule } from './modules/reader/reader.module';
import { SnapshotModule } from './modules/snapshot/snapshot.module';
import { WorkbenchModule } from './modules/workbench/workbench.module';
import { TaxonomyModule } from './modules/taxonomy/taxonomy.module';
import { GovernanceModule } from './modules/governance/governance.module';
import { BlueprintModule } from './modules/blueprint/blueprint.module';
import { AuditModule } from './modules/audit/audit.module';
import { WorldModule } from './modules/world/world.module';
import { VoiceModule } from './modules/voice/voice.module';
import { StructureModule } from './modules/structure/structure.module';
import { AntiAiModule } from './modules/anti-ai/anti-ai.module';
import { ConfluenceModule } from './modules/confluence/confluence.module';
import { SandboxModule } from './modules/sandbox/sandbox.module';
import { WorldlineModule } from './modules/worldline/worldline.module';
import { ChroniclesModule } from './modules/chronicles/chronicles.module';
import { ChapterElementModule } from './modules/chapter-element/chapter-element.module';
import { MacroRefactorModule } from './modules/macro-refactor/macro-refactor.module';

@Module({
  imports: [
    // 环境变量配置
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // TypeORM 连接 PostgreSQL
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST', '192.168.31.168'),
        port: configService.get<number>('DB_PORT', 5433),
        username: configService.get<string>('DB_USERNAME', 'superlink'),
        password: configService.get<string>('DB_PASSWORD', ''),
        database: configService.get<string>('DB_DATABASE', 'superlink'),
        autoLoadEntities: true,
        synchronize: false,
        logging: false,
      }),
    }),

    // JWT 模块（与 cdzl-backend 共用同一密钥）
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET') || '',
        signOptions: {
          expiresIn: configService.get<string>('JWT_EXPIRES_IN', '24h') || '24h',
        },
      } as any),
    }),

    // 业务模块
    AuthModule,
    NovelsModule,
    ChaptersModule,
    LlmModule,
    BibleModule,
    KnowledgeModule,
    PlanningModule,
    GenerationModule,
    AutopilotModule,
    VectorModule,
    PropsModule,
    EvolutionModule,
    MemoryModule,
    CheckpointModule,
    WorkflowsModule,
    OnboardingModule,
    CodexModule,
    ManuscriptModule,
    NarrativeModule,
    AnalystModule,
    ReaderModule,
    SnapshotModule,
    WorkbenchModule,
    TaxonomyModule,
    GovernanceModule,
    BlueprintModule,
    AuditModule,
    WorldModule,
    VoiceModule,
    StructureModule,
    ConfluenceModule,
    SandboxModule,
    WorldlineModule,
    AntiAiModule,
    ChroniclesModule,
    ChapterElementModule,
    MacroRefactorModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
