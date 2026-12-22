import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const KEY_RE = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const MAX_VALUE_BYTES = 4096;
const MAX_KEYS = 100;

/**
 * 个人偏好的服务端存储：账号资料改动不该碰它，读写也只允许本人。
 * 表由 SQL 脚本创建，不注册实体，避免 synchronize 与脚本互相覆盖。
 */
@Injectable()
export class PreferencesService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async all(userId: string): Promise<Record<string, string>> {
    if (!userId) return {};
    let rows: any[];
    try {
      rows = await this.db.query(
        `SELECT key, value FROM user_preferences WHERE user_id = $1 ORDER BY key`, [userId]);
    } catch (error: any) {
      // 偏好表属于可选的后端新增表；没建表时读路径静默降级为空，
      // 前端会照常使用本地值，写路径仍然会报错让人发现缺表。
      if (error?.code === '42P01') return {};
      throw error;
    }
    const preferences: Record<string, string> = {};
    for (const row of rows || []) preferences[row.key] = row.value;
    return preferences;
  }

  async set(userId: string, key: string, value: string): Promise<void> {
    if (!userId) throw new BadRequestException('缺少登录身份');
    if (typeof key !== 'string' || !KEY_RE.test(key)) {
      throw new BadRequestException('偏好名只能是小写字母、数字、点、下划线或短横线，最长 64 位');
    }
    if (typeof value !== 'string') throw new BadRequestException('偏好值必须是字符串');
    if (Buffer.byteLength(value, 'utf8') > MAX_VALUE_BYTES) {
      throw new BadRequestException(`偏好值不能超过 ${MAX_VALUE_BYTES} 字节`);
    }
    const existing = await this.db.query(
      `SELECT 1 FROM user_preferences WHERE user_id = $1 AND key = $2`, [userId, key]);
    if (!(existing || []).length) {
      const counted = await this.db.query(
        `SELECT count(*)::int AS n FROM user_preferences WHERE user_id = $1`, [userId]);
      if (Number(counted?.[0]?.n) >= MAX_KEYS) {
        throw new BadRequestException(`每位用户最多保存 ${MAX_KEYS} 项偏好`);
      }
    }
    await this.db.query(`INSERT INTO user_preferences(user_id, key, value)
      VALUES ($1, $2, $3)
      ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value,
        updated_at = CURRENT_TIMESTAMP`, [userId, key, value]);
  }

  async remove(userId: string, key: string): Promise<number> {
    if (!userId) throw new BadRequestException('缺少登录身份');
    if (typeof key !== 'string' || !KEY_RE.test(key)) {
      throw new BadRequestException('偏好名不合法');
    }
    const rows = await this.db.query(
      `DELETE FROM user_preferences WHERE user_id = $1 AND key = $2 RETURNING key`, [userId, key]);
    return (rows || []).length;
  }
}
