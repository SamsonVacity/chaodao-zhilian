import { Controller, Get, Header, Query } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Roles } from '../common/guards/jwt-auth.guard';

/**
 * 基于审计日志的异常统计。规则全部来自已经落库的操作审计，不额外埋点：
 *  - 频繁失败登录：登录动作且结果为失败
 *  - 频繁访问被拒：401/403 的失败响应
 *  - 疑似超额尝试：资源类路径上的403（额度或配额被拒）
 * 阈值写死在规则里，调窗口用 hours 参数（1-168）。
 */
const RULES = [
  { key: 'loginFailures', label: '频繁失败登录', threshold: 5,
    where: `a.action = 'login' AND a.status = 'failure'` },
  { key: 'accessDenied', label: '频繁访问被拒', threshold: 10,
    where: `a.status = 'failure' AND a."statusCode" IN (401, 403)` },
  { key: 'quotaDenied', label: '疑似超额尝试', threshold: 3,
    where: `a.status = 'failure' AND a."statusCode" = 403
      AND a.path ~ '^/api/v1/(memes|resources|admin/resource)'` },
] as const;

@ApiTags('平台活动')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/activity')
export class ActivityController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get('anomalies')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '按审计规则统计的异常账号（失败登录/访问被拒/超额尝试）' })
  async anomalies(@Query('hours') hours?: string) {
    const window = Math.min(168, Math.max(1, Number(hours) || 24));
    const rules: { key: string; label: string; threshold: number; rows: any[] }[] = [];
    for (const rule of RULES) {
      const rows = await this.db.query(
        `SELECT a."userId", u.username, count(*)::int AS events, max(a."createdAt")::text AS "lastSeen"
         FROM audit_logs a LEFT JOIN users u ON u.id = a."userId"
         WHERE a."createdAt" >= statement_timestamp() - interval '1 hour' * $1
           AND a."userId" IS NOT NULL AND ${rule.where}
         GROUP BY a."userId", u.username
         HAVING count(*) >= $2
         ORDER BY events DESC LIMIT 20`, [window, rule.threshold]);
      rules.push({ key: rule.key, label: rule.label, threshold: rule.threshold, rows });
    }
    return { windowHours: window, rules };
  }
}
