import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { AccountActivity } from './account-activity';

/** Resolve this principal from the guarded request only, never from query/body fields. */
export interface ActivityPrincipal {
  id: string;
  sid?: string;
}

function positiveInt(input: unknown, fallback: number, max: number): number {
  if (input === undefined) return fallback;
  if (typeof input !== 'string' || !/^[1-9]\d{0,5}$/.test(input) || Number(input) > max) {
    throw new BadRequestException('分页参数无效');
  }
  return Number(input);
}

function ownerOf(principal: ActivityPrincipal): string {
  if (!principal?.id || typeof principal.id !== 'string') throw new UnauthorizedException();
  return principal.id;
}

/** HTTP boundary: whitelist response fields even when a repository later selects extra columns. */
export class AccountActivityReader {
  constructor(private readonly activity: Pick<AccountActivity, 'history' | 'sessions' | 'revokeOther'>) {}

  async history(principal: ActivityPrincipal, page?: unknown, limit?: unknown) {
    const owner = ownerOf(principal);
    const result = await this.activity.history(owner, positiveInt(page, 1, 100000), positiveInt(limit, 20, 50));
    return {
      page: result.page, limit: result.limit, hasMore: result.hasMore,
      items: result.items.map((row: Record<string, unknown>) => ({
        id: row.id, occurredAt: row.occurredAt, method: row.method, result: row.result,
        ip: row.ip, browser: row.browser, os: row.os,
      })),
    };
  }

  async sessions(principal: ActivityPrincipal) {
    const owner = ownerOf(principal);
    const current = principal.sid && isUUID(principal.sid, '4') ? principal.sid : null;
    const rows: Record<string, unknown>[] = await this.activity.sessions(owner, current);
    return {
      canRevoke: !!current && rows.some(row => row.current === true),
      items: rows.map(row => ({
        id: row.id, current: row.current === true, browser: row.browser, os: row.os, ip: row.ip,
        createdAt: row.createdAt, lastSeenAt: row.lastSeenAt, expiresAt: row.expiresAt,
      })),
    };
  }

  async revoke(principal: ActivityPrincipal, id: string, invalidate: (family: string) => void) {
    const owner = ownerOf(principal);
    if (!principal.sid || !isUUID(principal.sid, '4')) throw new UnauthorizedException('请重新登录后管理设备');
    if (!isUUID(id, '4')) throw new BadRequestException('设备标识无效');
    const family = await this.activity.revokeOther(owner, principal.sid, id);
    if (!family) throw new NotFoundException('未找到可退出的其他会话');
    invalidate(family);
    return { revoked: true };
  }
}
