import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTerminalTables1781100000000 implements MigrationInterface {
  name = 'CreateTerminalTables1781100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ssh_hosts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "hostname" character varying NOT NULL,
        "port" integer NOT NULL DEFAULT 22,
        "username" character varying NOT NULL DEFAULT 'root',
        "authType" character varying,
        "keyId" character varying,
        "passwordEncrypted" character varying,
        "groupName" character varying,
        "remark" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ssh_hosts" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ssh_keys" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "type" character varying NOT NULL DEFAULT 'ed25519',
        "publicKey" text NOT NULL,
        "privateKeyEncrypted" text,
        "fingerprint" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ssh_keys" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "ssh_keys"`);
    await queryRunner.query(`DROP TABLE "ssh_hosts"`);
  }
}
