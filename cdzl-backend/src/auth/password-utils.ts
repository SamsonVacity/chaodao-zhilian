import * as crypto from 'crypto';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return salt + ':' + hash;
}

export function verifyPassword(input: string, stored: string): boolean {
  if (stored.startsWith('$2')) {
    try {
      const bcrypt = require('bcryptjs');
      return bcrypt.compareSync(input, stored);
    } catch {
      return false;
    }
  }
  if (stored.includes(':')) {
    const [salt, expected] = stored.split(':');
    const computed = crypto.pbkdf2Sync(input, salt, 10000, 64, 'sha512').toString('hex');
    return computed === expected;
  }
  return false;
}

export function isBcryptHash(stored: string): boolean {
  return stored.startsWith('$2');
}
