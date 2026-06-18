import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class MigrationService implements OnModuleInit {
  private readonly logger = new Logger(MigrationService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onModuleInit() {
    await this.runMigrations();
  }

  private async runMigrations() {
    const dbType = this.dataSource.options.type;
    if (dbType === 'postgres') {
      await this.runPostgresMigrations();
    } else if (dbType === 'better-sqlite3') {
      await this.runSqliteMigrations();
    }
  }

  private async runPostgresMigrations() {
    const queries = [
      // custom_models: 添加 supportedModels 字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'custom_models' AND column_name = 'supportedModels'
        ) THEN
          ALTER TABLE custom_models ADD COLUMN "supportedModels" jsonb DEFAULT '[]';
          RAISE NOTICE 'Added column supportedModels to custom_models';
        END IF;
      END$$;`,
      // models: 添加 baseUrl 字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'models' AND column_name = 'baseUrl'
        ) THEN
          ALTER TABLE models ADD COLUMN "baseUrl" varchar(500);
          RAISE NOTICE 'Added column baseUrl to models';
        END IF;
      END$$;`,
      // models: 添加 supportedModels 字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'models' AND column_name = 'supportedModels'
        ) THEN
          ALTER TABLE models ADD COLUMN "supportedModels" jsonb DEFAULT '[]';
          RAISE NOTICE 'Added column supportedModels to models';
        END IF;
      END$$;`,
      // channel_health_logs: 添加 errorMessage 字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'channel_health_logs' AND column_name = 'errorMessage'
        ) THEN
          ALTER TABLE channel_health_logs ADD COLUMN "errorMessage" TEXT;
          RAISE NOTICE 'Added column errorMessage to channel_health_logs';
        END IF;
      END$$;`,
      // models: 添加渠道类型字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'models' AND column_name = 'channelType'
        ) THEN
          ALTER TABLE models ADD COLUMN "channelType" varchar(50) DEFAULT 'openai';
          RAISE NOTICE 'Added column channelType to models';
        END IF;
      END$$;`,
      // custom_models: 添加渠道类型字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'custom_models' AND column_name = 'channelType'
        ) THEN
          ALTER TABLE custom_models ADD COLUMN "channelType" varchar(50) DEFAULT 'openai';
          RAISE NOTICE 'Added column channelType to custom_models';
        END IF;
      END$$;`,
      // models: 添加缓存价格字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'models' AND column_name = 'cacheHitPrice'
        ) THEN
          ALTER TABLE models ADD COLUMN "cacheHitPrice" real DEFAULT 0;
          RAISE NOTICE 'Added column cacheHitPrice to models';
        END IF;
      END$$;`,
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'models' AND column_name = 'cacheMissPrice'
        ) THEN
          ALTER TABLE models ADD COLUMN "cacheMissPrice" real DEFAULT 0;
          RAISE NOTICE 'Added column cacheMissPrice to models';
        END IF;
      END$$;`,
      // models: 添加货币字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'models' AND column_name = 'currency'
        ) THEN
          ALTER TABLE models ADD COLUMN "currency" varchar(10) DEFAULT 'USD';
          RAISE NOTICE 'Added column currency to models';
        END IF;
      END$$;`,
      // custom_models: 添加缓存价格字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'custom_models' AND column_name = 'cacheHitPrice'
        ) THEN
          ALTER TABLE custom_models ADD COLUMN "cacheHitPrice" real DEFAULT 0;
          RAISE NOTICE 'Added column cacheHitPrice to custom_models';
        END IF;
      END$$;`,
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'custom_models' AND column_name = 'cacheMissPrice'
        ) THEN
          ALTER TABLE custom_models ADD COLUMN "cacheMissPrice" real DEFAULT 0;
          RAISE NOTICE 'Added column cacheMissPrice to custom_models';
        END IF;
      END$$;`,
      // custom_models: 添加货币字段
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'custom_models' AND column_name = 'currency'
        ) THEN
          ALTER TABLE custom_models ADD COLUMN "currency" varchar(10) DEFAULT 'USD';
          RAISE NOTICE 'Added column currency to custom_models';
        END IF;
      END$$;`,
      // tokens: 添加 routingStrategy 字段（路由策略从 Channel 迁移至 Token）
      `DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'tokens' AND column_name = 'routingStrategy'
        ) THEN
          ALTER TABLE tokens ADD COLUMN "routingStrategy" varchar(32) DEFAULT 'weighted-random';
          RAISE NOTICE 'Added column routingStrategy to tokens';
        END IF;
      END$$;`,

      // 迁移原有价格数据到缓存未命中字段（保留 inputPrice 和 outputPrice 作为缓存未命中价格）
      `DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'models' AND column_name = 'inputPrice'
        ) THEN
          UPDATE models SET "cacheMissPrice" = "inputPrice" WHERE "cacheMissPrice" = 0 AND "inputPrice" > 0;
          RAISE NOTICE 'Migrated inputPrice to cacheMissPrice in models';
        END IF;
      END$$;`,
      `DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'custom_models' AND column_name = 'inputPrice'
        ) THEN
          UPDATE custom_models SET "cacheMissPrice" = "inputPrice" WHERE "cacheMissPrice" = 0 AND "inputPrice" > 0;
          RAISE NOTICE 'Migrated inputPrice to cacheMissPrice in custom_models';
        END IF;
      END$$;`,
    ];

    for (const query of queries) {
      try {
        await this.dataSource.query(query);
      } catch (e: any) {
        this.logger.warn(`Migration skip: ${e.message}`);
      }
    }
  }

  private async runSqliteMigrations() {
    const sqliteMigrations = [
      {
        check: `SELECT * FROM pragma_table_info('custom_models') WHERE name = 'supportedModels'`,
        alter: `ALTER TABLE custom_models ADD COLUMN "supportedModels" TEXT DEFAULT '[]'`,
        label: 'supportedModels to custom_models',
      },
      {
        check: `SELECT * FROM pragma_table_info('models') WHERE name = 'baseUrl'`,
        alter: `ALTER TABLE models ADD COLUMN "baseUrl" TEXT`,
        label: 'baseUrl to models',
      },
      {
        check: `SELECT * FROM pragma_table_info('models') WHERE name = 'supportedModels'`,
        alter: `ALTER TABLE models ADD COLUMN "supportedModels" TEXT DEFAULT '[]'`,
        label: 'supportedModels to models',
      },
      {
        check: `SELECT * FROM pragma_table_info('channel_health_logs') WHERE name = 'errorMessage'`,
        alter: `ALTER TABLE channel_health_logs ADD COLUMN "errorMessage" TEXT`,
        label: 'errorMessage to channel_health_logs',
      },
      {
        check: `SELECT * FROM pragma_table_info('models') WHERE name = 'channelType'`,
        alter: `ALTER TABLE models ADD COLUMN "channelType" TEXT DEFAULT 'openai'`,
        label: 'channelType to models',
      },
      {
        check: `SELECT * FROM pragma_table_info('custom_models') WHERE name = 'channelType'`,
        alter: `ALTER TABLE custom_models ADD COLUMN "channelType" TEXT DEFAULT 'openai'`,
        label: 'channelType to custom_models',
      },
      {
        check: `SELECT * FROM pragma_table_info('models') WHERE name = 'cacheHitPrice'`,
        alter: `ALTER TABLE models ADD COLUMN "cacheHitPrice" REAL DEFAULT 0`,
        label: 'cacheHitPrice to models',
      },
      {
        check: `SELECT * FROM pragma_table_info('models') WHERE name = 'cacheMissPrice'`,
        alter: `ALTER TABLE models ADD COLUMN "cacheMissPrice" REAL DEFAULT 0`,
        label: 'cacheMissPrice to models',
      },
      {
        check: `SELECT * FROM pragma_table_info('models') WHERE name = 'currency'`,
        alter: `ALTER TABLE models ADD COLUMN "currency" TEXT DEFAULT 'USD'`,
        label: 'currency to models',
      },
      {
        check: `SELECT * FROM pragma_table_info('custom_models') WHERE name = 'cacheHitPrice'`,
        alter: `ALTER TABLE custom_models ADD COLUMN "cacheHitPrice" REAL DEFAULT 0`,
        label: 'cacheHitPrice to custom_models',
      },
      {
        check: `SELECT * FROM pragma_table_info('custom_models') WHERE name = 'cacheMissPrice'`,
        alter: `ALTER TABLE custom_models ADD COLUMN "cacheMissPrice" REAL DEFAULT 0`,
        label: 'cacheMissPrice to custom_models',
      },
      {
        check: `SELECT * FROM pragma_table_info('custom_models') WHERE name = 'currency'`,
        alter: `ALTER TABLE custom_models ADD COLUMN "currency" TEXT DEFAULT 'USD'`,
        label: 'currency to custom_models',
      },
      {
        check: `SELECT * FROM pragma_table_info('tokens') WHERE name = 'routingStrategy'`,
        alter: `ALTER TABLE tokens ADD COLUMN "routingStrategy" TEXT DEFAULT 'weighted-random'`,
        label: 'routingStrategy to tokens',
      },
    ];

    for (const migration of sqliteMigrations) {
      try {
        const result = await this.dataSource.query(migration.check);
        if (result.length === 0) {
          await this.dataSource.query(migration.alter);
          this.logger.log(`Added column ${migration.label} (SQLite)`);
        }
      } catch (e: any) {
        this.logger.warn(`Migration skip: ${e.message}`);
      }
    }
  }
}
