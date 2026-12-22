import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from './password-utils';
import { validatePassword } from './password-validator';
import { AccountActivity } from './account-activity';

/** 密码重置链接有效期30 分钟；邮箱验证链接24 小时。 */
const RESET_TTL_MS = 30 * 60 * 1000;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RAW_TOKEN_RE = /^[0-9a-f]{64}$/;

/**
 * 账号找回：密码重置与邮箱验证。
 *
 * 邮件走合成通道——全部写进 mail_outbox，不读任何 SMTP 凭据、不建立外发连接；
 * 测试与运维直接查这张表就能看到信。令牌只存 sha256，明文只出现在出箱信里，
 * 且用过即废、过期即废。
 */
@Injectable()
export class AccountRecoveryService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private digest(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private normalizeEmail(input: unknown): string {
    const address = String(input ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(address) || address.length > 255) {
      throw new BadRequestException('请填写有效的邮箱地址');
    }
    return address;
  }

  /** 发一封信；只落库，不外发。 */
  private async deliver(recipient: string, subject: string, body: string, purpose: string): Promise<void> {
    await this.db.query(
      `INSERT INTO mail_outbox (id, recipient, subject, body, purpose)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), recipient, subject, body, purpose]);
  }

  /**
   * 签发一次性令牌。库里只存哈希、还原不出明文，所以重复申请时只能把旧的
   * 作废再签发新的（后一封生效、旧链接随之失效），同时避免反复点击撑爆表。
   */
  private async issue(userId: string, purpose: string, email: string, ttlMs: number): Promise<string> {
    const existing = await this.db.query(
      `SELECT token_hash FROM auth_tokens
       WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`,
      [userId, purpose]);
    if (existing?.length) {
      await this.db.query(
        `UPDATE auth_tokens SET used_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`, [userId, purpose]);
    }
    const token = randomBytes(32).toString('hex');
    await this.db.query(
      `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, email, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' milliseconds')::interval)`,
      [randomUUID(), userId, purpose, this.digest(token), email, String(ttlMs)]);
    return token;
  }

  /** 消费一枚令牌：条件更新保证只可能成功一次。 */
  private async consume(token: unknown, purpose: string, userId?: string) {
    const raw = String(token ?? '').trim().toLowerCase();
    if (!RAW_TOKEN_RE.test(raw)) throw new UnauthorizedException('链接无效或已过期');
    const found = await this.db.query(
      `SELECT id, user_id AS "userId", email FROM auth_tokens
       WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()`,
      [this.digest(raw), purpose]);
    const row = found?.[0];
    if (!row || (userId && row.userId !== userId)) {
      throw new UnauthorizedException('链接无效或已过期');
    }
    const consumed = await this.db.query(
      `UPDATE auth_tokens SET used_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND used_at IS NULL RETURNING id`, [row.id]);
    if (!consumed?.length) throw new UnauthorizedException('链接无效或已过期');
    return row;
  }

  /**
   * 申请密码重置。邮箱不存在也返回成功——否则这个接口就成了账号枚举工具。
   * 只有确实存在且未注销、未停用的账号才会收到信。
   */
  async requestPasswordReset(email: unknown): Promise<{ sent: true }> {
    const address = this.normalizeEmail(email);
    const users = await this.db.query(
      `SELECT id FROM users
       WHERE lower(email) = $1 AND "deletedAt" IS NULL AND "isActive" = true
       LIMIT 1`,
      [address]);
    const user = users?.[0];
    if (user) {
      const token = await this.issue(user.id, 'password_reset', address, RESET_TTL_MS);
      await this.deliver(address, '重置你的超导智联密码',
        `请在 30 分钟内使用下面的链接重置密码：\n\n/reset-password?token=${token}\n\n` +
        `如果不是你本人操作，忽略这封邮件即可，你的密码不会改变。`,
        'password_reset');
    }
    return { sent: true };
  }

  /** 用一次性令牌设置新密码；成功后该账号的续期与全部会话立即失效。 */
  async resetPassword(token: unknown, newPassword: unknown): Promise<{ message: string }> {
    const validation = validatePassword(String(newPassword ?? ''));
    if (!validation.valid) throw new BadRequestException(validation.errors.join('；'));
    const row = await this.consume(token, 'password_reset');
    await this.db.query(
      `UPDATE users SET password = $1, "refreshToken" = NULL WHERE id = $2`,
      [hashPassword(String(newPassword)), row.userId]);
    await AccountActivity.revokeAll(this.db, row.userId);
    return { message: '密码已重置，请用新密码登录' };
  }

  /** 给当前账号的邮箱发验证信。 */
  async sendEmailVerification(userId: string): Promise<{ sent: true }> {
    if (!userId) throw new UnauthorizedException('缺少登录身份');
    const rows = await this.db.query(
      `SELECT email FROM users WHERE id = $1 AND "deletedAt" IS NULL`, [userId]);
    const email = rows?.[0]?.email;
    if (!email) throw new BadRequestException('账号没有邮箱，无法发送验证邮件');
    const address = String(email).trim().toLowerCase();
    const token = await this.issue(userId, 'email_verify', address, VERIFY_TTL_MS);
    await this.deliver(address, '验证你的邮箱',
      `请在 24 小时内使用下面的链接完成邮箱验证：\n\n/verify-email?token=${token}`,
      'email_verify');
    return { sent: true };
  }

  /** 用一次性令牌完成邮箱验证。 */
  async verifyEmail(userId: string, token: unknown): Promise<{ message: string }> {
    if (!userId) throw new UnauthorizedException('缺少登录身份');
    await this.consume(token, 'email_verify', userId);
    return { message: '邮箱已验证' };
  }

  /** 当前账号的邮箱与验证状态。 */
  async emailStatus(userId: string): Promise<{ email: string | null; verified: boolean }> {
    if (!userId) throw new UnauthorizedException('缺少登录身份');
    const rows = await this.db.query(
      `SELECT email FROM users WHERE id = $1 AND "deletedAt" IS NULL`, [userId]);
    const email = rows?.[0]?.email ?? null;
    if (!email) return { email: null, verified: false };
    const verified = await this.db.query(
      `SELECT 1 FROM auth_tokens
       WHERE user_id = $1 AND purpose = 'email_verify' AND used_at IS NOT NULL
         AND lower(email) = lower($2)
       LIMIT 1`,
      [userId, String(email)]);
    return { email: String(email), verified: !!verified?.length };
  }
}
