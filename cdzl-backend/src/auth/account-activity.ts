import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import type { DataSource, EntityManager } from 'typeorm';
import { deviceSummary } from './device-summary';

type LoginContext = { ip?: string; userAgent?: string; method: 'password' | 'mfa' };
type QueryPort = Pick<EntityManager, 'query'>;

/** Supply the application DataSource via a Nest factory provider. */
export class AccountActivity {
  constructor(private readonly db: DataSource) {}

  private metadata(context: LoginContext) {
    const { browser, os } = deviceSummary(context.userAgent);
    const ip = context.ip?.trim();
    return [browser, os, ip && isIP(ip) ? ip : null];
  }

  private async event(db: QueryPort, owner: string, result: 'success' | 'failure', context: LoginContext) {
    await db.query(`INSERT INTO account_login_events
      (id, user_id, result, method, browser, os, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [randomUUID(), owner, result, context.method, ...this.metadata(context)]);
  }

  failure(owner: string, context: LoginContext) {
    return this.event(this.db, owner, 'failure', context);
  }

  // A registration may start a session without representing a password login.
  async start(owner: string, family: string, expiresAt: Date, context?: LoginContext) {
    await this.db.transaction(async tx => {
      await tx.query(`INSERT INTO account_browser_sessions
        (id, user_id, family_id, expires_at, browser, os, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [randomUUID(), owner, family, expiresAt, ...this.metadata(context ?? { method: 'password' })]);
      if (context) await this.event(tx, owner, 'success', context);
    });
  }

  // A missing row is distinguishable from a revoked row for legacy sessions.
  // Only a verified pre-migration credential may use the legacy enrollment path.
  async state(owner: string, family: string): Promise<'missing' | 'active' | 'inactive'> {
    const rows = await this.db.query(`SELECT revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP AS active
      FROM account_browser_sessions WHERE user_id = $1 AND family_id = $2`, [owner, family]);
    if (!rows.length) return 'missing';
    return rows[0].active === true ? 'active' : 'inactive';
  }

  // Recheck the row in the UPDATE, not just before signing a replacement token.
  // Never clear revoked_at or recreate a missing row from a normal rotation.
  async renew(owner: string, family: string, expiresAt: Date): Promise<boolean> {
    const rows = await this.db.query(`WITH renewed AS (
      UPDATE account_browser_sessions SET last_seen_at = CURRENT_TIMESTAMP,
        expires_at = GREATEST(expires_at, $3::timestamptz)
      WHERE user_id = $1 AND family_id = $2 AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP RETURNING 1
    ) SELECT 1 FROM renewed`, [owner, family, expiresAt]);
    return rows.length === 1;
  }

  /** Use the caller's transaction so account changes and session revocation commit together. */
  static async revokeAll(tx: QueryPort, owner: string): Promise<void> {
    if (!owner?.trim()) throw new Error('Missing session owner');
    await tx.query(`UPDATE account_browser_sessions SET revoked_at = CURRENT_TIMESTAMP
      WHERE user_id = $1 AND revoked_at IS NULL`, [owner]);
  }

  // Logout and server-side invalidation are idempotent, including expired rows.
  async end(owner: string, family: string): Promise<void> {
    await this.db.query(`UPDATE account_browser_sessions SET revoked_at = CURRENT_TIMESTAMP
      WHERE user_id = $1 AND family_id = $2 AND revoked_at IS NULL`, [owner, family]);
  }

  async history(owner: string, page: number, limit: number) {
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new RangeError('Invalid page');
    const rows = await this.db.query(`SELECT id, occurred_at AS "occurredAt", result, method, browser, os, ip
      FROM account_login_events WHERE user_id = $1
      ORDER BY occurred_at DESC, id DESC LIMIT $2 OFFSET $3`, [owner, limit + 1, (page - 1) * limit]);
    return { items: rows.slice(0, limit), page, limit, hasMore: rows.length > limit };
  }

  async sessions(owner: string, currentFamily: string | null) {
    return this.db.query(`SELECT id, browser, os, ip, created_at AS "createdAt",
      last_seen_at AS "lastSeenAt", expires_at AS "expiresAt",
      COALESCE(family_id = $2::uuid, false) AS "current"
      FROM account_browser_sessions WHERE user_id = $1 AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP ORDER BY "current" DESC, last_seen_at DESC, id DESC`,
      [owner, currentFamily]);
  }

  // The internal family identifier is for the server-side blacklist only.
  async revokeOther(owner: string, currentFamily: string, publicId: string): Promise<string | null> {
    if (!currentFamily) return null;
    const rows = await this.db.query(`WITH revoked AS (
      UPDATE account_browser_sessions AS target SET revoked_at = CURRENT_TIMESTAMP
      WHERE target.user_id = $1 AND target.id = $2 AND target.family_id <> $3
        AND target.revoked_at IS NULL AND target.expires_at > CURRENT_TIMESTAMP
        AND EXISTS (SELECT 1 FROM account_browser_sessions AS self
          WHERE self.user_id = $1 AND self.family_id = $3 AND self.revoked_at IS NULL
            AND self.expires_at > CURRENT_TIMESTAMP)
      RETURNING target.family_id
    ) SELECT family_id FROM revoked`, [owner, publicId, currentFamily]);
    return rows[0]?.family_id ?? null;
  }
}
