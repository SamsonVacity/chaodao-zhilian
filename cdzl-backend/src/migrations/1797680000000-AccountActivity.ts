import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Additive only: no login events are inferred from existing accounts or tokens. */
export class AccountActivity1797680000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // id is a public, opaque selector. family_id is internal and never a response field.
    await queryRunner.query(`
      CREATE TABLE account_browser_sessions (
        id uuid PRIMARY KEY,
        user_id text NOT NULL,
        family_id uuid NOT NULL UNIQUE,
        browser varchar(40),
        os varchar(40),
        ip varchar(64),
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        CONSTRAINT account_session_distinct_ids CHECK (id <> family_id)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX account_session_owner_recent
      ON account_browser_sessions (user_id, last_seen_at DESC, id DESC)
      WHERE revoked_at IS NULL
    `);
    await queryRunner.query(`
      CREATE TABLE account_login_events (
        id uuid PRIMARY KEY,
        user_id text NOT NULL,
        occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        result varchar(8) NOT NULL CHECK (result IN ('success', 'failure')),
        method varchar(8) NOT NULL CHECK (method IN ('password', 'mfa')),
        browser varchar(40),
        os varchar(40),
        ip varchar(64)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX account_login_owner_recent
      ON account_login_events (user_id, occurred_at DESC, id DESC)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE account_login_events');
    await queryRunner.query('DROP TABLE account_browser_sessions');
  }
}
