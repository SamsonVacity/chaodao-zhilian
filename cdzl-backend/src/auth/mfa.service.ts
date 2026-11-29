/**
 * 两步验证（TOTP / RFC 6238）服务
 *
 * 设计要点（2026-11-29 安全加固二期）：
 * 1. 密钥用 AES-256-GCM 加密后入库，密钥材料来自 MFA_ENCRYPTION_KEY（未配置时退回 JWT_SECRET）；
 * 2. 不引入第三方 TOTP 库，按 RFC 6238 / RFC 4226 手写 HMAC-SHA1 实现，减少供应链依赖，
 *    并用 Python 的 hmac 实现逐位对齐验证过；
 * 3. 防重放：记录上一次成功验证的时间步，同一个 30 秒窗口内的码只能用一次；
 * 4. 备用码只存 SHA-256 摘要，用掉一个就从库里删一个，明文只在开启时返回一次；
 * 5. 应急开关 MFA_ENFORCE=false 时登录流程直接跳过校验（配合 /usr/local/bin/cdzl-mfa-reset）。
 */
import {
  Injectable,
  Logger,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import * as QRCode from 'qrcode';
import { UsersService } from '../users/users.service';

const ISSUER = 'CDZL';
const STEP_SECONDS = 30;
const DIGITS = 6;
/** 允许前后各一个时间步，容忍手机与服务器之间的时钟漂移 */
const DRIFT_STEPS = 1;
const RECOVERY_CODE_COUNT = 10;

const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 Base32 编码（不带 padding，认证器 App 都接受） */
function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** RFC 4648 Base32 解码，忽略空格与连字符 */
function base32Decode(str: string): Buffer {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 4226 HOTP：HMAC-SHA1 + 动态截断 */
function hotp(secret: Buffer, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter % 0x100000000, 4);
  const digest = createHmac('sha1', secret).update(msg).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

/** 备用码统一归一到「大写字母 + 数字」，再取摘要 */
function hashRecoveryCode(code: string): string {
  const normalized = String(code || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  if (!ba.length || ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export interface MfaStatus {
  enabled: boolean;
  recoveryCodesLeft: number;
}

export interface MfaVerifyResult {
  ok: boolean;
  step: number;
  reason?: 'format' | 'secret' | 'replay' | 'mismatch';
}

@Injectable()
export class MfaService {
  private readonly logger = new Logger(MfaService.name);

  constructor(private readonly usersService: UsersService) {}

  // ────────────────────────────── 密钥加解密 ──────────────────────────────

  private encryptionKey(): Buffer {
    const raw = process.env.MFA_ENCRYPTION_KEY || process.env.JWT_SECRET || '';
    if (!raw) throw new Error('MFA_ENCRYPTION_KEY 未配置，无法加解密两步验证密钥');
    return createHash('sha256').update(raw, 'utf8').digest();
  }

  private encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      ct.toString('base64'),
    ].join('.');
  }

  private decrypt(payload: string): string {
    const parts = String(payload || '').split('.');
    if (parts.length !== 3) throw new Error('两步验证密钥格式损坏');
    const [ivB64, tagB64, ctB64] = parts;
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey(),
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(ctB64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  // ────────────────────────────── TOTP ──────────────────────────────

  /** 生成 160 bit 随机密钥（Base32 32 字符，认证器 App 通用长度） */
  generateSecret(): string {
    return base32Encode(randomBytes(20));
  }

  otpauthUri(secret: string, account: string): string {
    const label = encodeURIComponent(`${ISSUER}:${account}`);
    return (
      `otpauth://totp/${label}` +
      `?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}` +
      `&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`
    );
  }

  currentStep(): number {
    return Math.floor(Date.now() / 1000 / STEP_SECONDS);
  }

  /**
   * 校验动态码。
   * @param lastStep 上一次成功验证的时间步（防重放）；传 0 表示不校验
   */
  verifyTotp(secretBase32: string, code: string, lastStep = 0): MfaVerifyResult {
    const token = String(code || '').replace(/\s/g, '');
    if (!new RegExp(`^\\d{${DIGITS}}$`).test(token)) {
      return { ok: false, step: 0, reason: 'format' };
    }
    const key = base32Decode(secretBase32);
    if (!key.length) return { ok: false, step: 0, reason: 'secret' };

    const now = this.currentStep();
    for (let d = -DRIFT_STEPS; d <= DRIFT_STEPS; d++) {
      const step = now + d;
      const expected = hotp(key, step);
      if (
        expected.length === token.length &&
        timingSafeEqual(Buffer.from(expected), Buffer.from(token))
      ) {
        if (lastStep && step <= lastStep) {
          return { ok: false, step, reason: 'replay' };
        }
        return { ok: true, step };
      }
    }
    return { ok: false, step: now, reason: 'mismatch' };
  }

  // ────────────────────────────── 备用码 ──────────────────────────────

  private generateRecoveryCodes(count = RECOVERY_CODE_COUNT): {
    plain: string[];
    hashed: string[];
  } {
    const plain: string[] = [];
    for (let i = 0; i < count; i++) {
      // 5 字节 = 40 bit 熵，8 个 Base32 字符，格式 XXXX-XXXX
      const raw = base32Encode(randomBytes(5));
      plain.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
    }
    return { plain, hashed: plain.map(hashRecoveryCode) };
  }

  private parseRecovery(raw?: string | null): string[] {
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  // ────────────────────────────── 业务方法 ──────────────────────────────

  async getStatus(userId: string): Promise<MfaStatus> {
    const user = await this.usersService.findByIdWithMfa(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    return {
      enabled: !!user.mfaEnabled && !!user.mfaSecret,
      recoveryCodesLeft: this.parseRecovery(user.mfaRecoveryCodes).length,
    };
  }

  /** 第一步：生成密钥与二维码，此时尚未开启（mfaEnabled=false） */
  async setup(userId: string, username: string) {
    const user = await this.usersService.findByIdWithMfa(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (user.mfaEnabled) {
      throw new BadRequestException('两步验证已开启，请先关闭再重新绑定');
    }

    const secret = this.generateSecret();
    const uri = this.otpauthUri(secret, username);
    await this.usersService.updateMfa(userId, {
      mfaSecret: this.encrypt(secret),
      mfaEnabled: false,
      mfaRecoveryCodes: null,
      mfaLastStep: null,
    } as any);

    const qrDataUrl = await QRCode.toDataURL(uri, {
      margin: 1,
      width: 260,
      errorCorrectionLevel: 'M',
    });
    return { secret, otpauthUri: uri, qrDataUrl };
  }

  /** 第二步：用户扫码后输入 6 位码确认，正式开启并下发备用码（明文仅此一次） */
  async enable(userId: string, code: string) {
    const user = await this.usersService.findByIdWithMfa(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (user.mfaEnabled) throw new BadRequestException('两步验证已开启');
    if (!user.mfaSecret) throw new BadRequestException('未找到待绑定的密钥，请重新获取二维码');

    let secret: string;
    try {
      secret = this.decrypt(user.mfaSecret);
    } catch (e) {
      this.logger.error(`解密两步验证密钥失败: ${(e as Error).message}`);
      throw new BadRequestException('密钥已失效，请重新获取二维码');
    }

    const result = this.verifyTotp(secret, code, 0);
    if (!result.ok) {
      throw new BadRequestException(
        result.reason === 'format'
          ? '请输入 6 位数字动态码'
          : '动态码不正确，请确认手机时间准确后重试',
      );
    }

    const { plain, hashed } = this.generateRecoveryCodes();
    await this.usersService.updateMfa(userId, {
      mfaEnabled: true,
      mfaRecoveryCodes: JSON.stringify(hashed),
      mfaLastStep: String(result.step),
    } as any);

    this.logger.log(`用户 ${user.username} 已开启两步验证`);
    return { enabled: true, recoveryCodes: plain };
  }

  /**
   * 校验动态码或备用码（登录第二步、关闭两步验证共用）。
   * 未开启时直接放行，方便调用方无脑调用。
   */
  async consume(
    userId: string,
    code: string,
  ): Promise<{ method: 'totp' | 'recovery'; remaining?: number }> {
    const user = await this.usersService.findByIdWithMfa(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (!user.mfaEnabled || !user.mfaSecret) return { method: 'totp' };

    let secret: string;
    try {
      secret = this.decrypt(user.mfaSecret);
    } catch (e) {
      this.logger.error(`解密两步验证密钥失败: ${(e as Error).message}`);
      throw new UnauthorizedException('两步验证配置已损坏，请联系管理员重置');
    }

    const normalized = String(code || '').trim();

    if (/^\d{6}$/.test(normalized)) {
      const lastStep = user.mfaLastStep ? Number(user.mfaLastStep) : 0;
      const result = this.verifyTotp(secret, normalized, lastStep);
      if (!result.ok) {
        throw new UnauthorizedException(
          result.reason === 'replay'
            ? '该动态码已使用过，请等待手机刷新出下一个码'
            : '动态码不正确',
        );
      }
      // 记录时间步，同一个码不能用第二次
      await this.usersService.updateMfa(userId, {
        mfaLastStep: String(result.step),
      } as any);
      return { method: 'totp' };
    }

    // 备用码路径
    const hashes = this.parseRecovery(user.mfaRecoveryCodes);
    const target = hashRecoveryCode(normalized);
    const idx = hashes.findIndex((h) => safeEqualHex(h, target));
    if (idx < 0) throw new UnauthorizedException('动态码或备用码不正确');

    hashes.splice(idx, 1);
    await this.usersService.updateMfa(userId, {
      mfaRecoveryCodes: JSON.stringify(hashes),
    } as any);
    this.logger.warn(
      `用户 ${user.username} 使用备用码完成验证，剩余 ${hashes.length} 个`,
    );
    return { method: 'recovery', remaining: hashes.length };
  }

  /** 关闭两步验证（调用方需先校验密码） */
  async disable(userId: string, code: string) {
    const user = await this.usersService.findByIdWithMfa(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (!user.mfaEnabled) return { enabled: false };

    await this.consume(userId, code);
    await this.usersService.updateMfa(userId, {
      mfaEnabled: false,
      mfaSecret: null,
      mfaRecoveryCodes: null,
      mfaLastStep: null,
    } as any);

    this.logger.warn(`用户 ${user.username} 已关闭两步验证`);
    return { enabled: false };
  }
}
