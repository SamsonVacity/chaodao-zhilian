import { Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

/**
 * AES-256-GCM 加密服务
 *
 * 环境变量：
 * - ENCRYPTION_KEY: 加密主密钥（至少 32 字符）
 * - ENCRYPTION_SALT: scrypt 派生盐值（可选，默认 'cdzl-models-salt'）
 *
 * 加密格式: base64(iv + authTag + ciphertext)
 */
@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name);
  private readonly key: Buffer;
  private readonly enabled: boolean;

  constructor() {
    const secret = process.env.ENCRYPTION_KEY || '';
    if (secret.length < 32) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('生产环境必须设置至少 32 字符的 ENCRYPTION_KEY');
      }
      this.logger.warn('ENCRYPTION_KEY 未设置或长度不足 32，API Key 将以明文存储');
      this.key = Buffer.alloc(32);
      this.enabled = false;
    } else {
      const salt = process.env.ENCRYPTION_SALT || 'cdzl-models-salt';
      this.key = scryptSync(secret, salt, 32);
      this.enabled = true;
      this.logger.log('AES-256-GCM 加密已启用');
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  encrypt(plaintext: string): string {
    if (!this.enabled || !plaintext) return plaintext;

    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);

    let encrypted = cipher.update(plaintext, 'utf8');
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const authTag = cipher.getAuthTag();

    const result = Buffer.concat([iv, authTag, encrypted]);
    return result.toString('base64');
  }

  decrypt(ciphertext: string): string {
    if (!this.enabled || !ciphertext) return ciphertext;

    try {
      const buffer = Buffer.from(ciphertext, 'base64');

      if (buffer.length < 28) return ciphertext;

      const iv = buffer.subarray(0, 12);
      const authTag = buffer.subarray(12, 28);
      const encrypted = buffer.subarray(28);

      const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
      decipher.setAuthTag(authTag);

      let decrypted = decipher.update(encrypted);
      decrypted = Buffer.concat([decrypted, decipher.final()]);

      return decrypted.toString('utf8');
    } catch {
      return ciphertext;
    }
  }

  isEncrypted(value: string): boolean {
    if (!value || value.length < 28) return false;
    try {
      const buffer = Buffer.from(value, 'base64');
      return buffer.length >= 28;
    } catch {
      return false;
    }
  }
}
