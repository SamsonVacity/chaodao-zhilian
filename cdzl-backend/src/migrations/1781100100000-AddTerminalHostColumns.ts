import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTerminalHostColumns1781100100000 implements MigrationInterface {
  name = 'AddTerminalHostColumns1781100100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "ssh_hosts" ADD COLUMN IF NOT EXISTS "tags" text`);
    await queryRunner.query(`ALTER TABLE "ssh_hosts" ADD COLUMN IF NOT EXISTS "isFavorite" boolean DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "ssh_hosts" ADD COLUMN IF NOT EXISTS "createdBy" varchar(100)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "ssh_hosts" DROP COLUMN IF EXISTS "createdBy"`);
    await queryRunner.query(`ALTER TABLE "ssh_hosts" DROP COLUMN IF EXISTS "isFavorite"`);
    await queryRunner.query(`ALTER TABLE "ssh_hosts" DROP COLUMN IF EXISTS "tags"`);
  }
}
