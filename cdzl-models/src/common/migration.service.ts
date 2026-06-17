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
