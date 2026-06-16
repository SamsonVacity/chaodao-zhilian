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
    const queries = [
      // SQLite: 检查列是否存在，如果不存在则添加
      `SELECT * FROM pragma_table_info('custom_models') WHERE name = 'supportedModels'`,
    ];

    for (let i = 0; i < queries.length; i++) {
      try {
        const result = await this.dataSource.query(queries[i]);
        if (result.length === 0) {
          // Column doesn't exist, add it
          if (i === 0) {
            await this.dataSource.query(`ALTER TABLE custom_models ADD COLUMN "supportedModels" TEXT DEFAULT '[]'`);
            this.logger.log('Added column supportedModels to custom_models (SQLite)');
          }
        }
      } catch (e: any) {
        this.logger.warn(`Migration skip: ${e.message}`);
      }
    }
  }
}
