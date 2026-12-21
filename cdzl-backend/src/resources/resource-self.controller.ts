import { Controller, Get, Header, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BadRequestException, Query } from '@nestjs/common';
import { resourceBalances } from './balances';

@Controller('resources/me')
export class ResourceSelfController {
  constructor(private readonly db: DataSource) {}

  @Get('pending-renders')
  @Header('Cache-Control', 'private, no-store')
  async pendingRenders(@Req() req: { user?: { id?: string } }) {
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException();
    try {
      // Oldest first: keep a submission without a task number visible even after new work arrives.
      const rows = await this.db.manager.query(`SELECT operation_id AS "operationId",
          project_id AS "projectId", episode AS ep, task_id AS "taskId", phase,
          created_at AS "createdAt", (task_id IS NOT NULL AND phase = 'acknowledged') AS "canReconcile"
        FROM resource_render_requests
        WHERE owner_id=$1 AND phase IN ('submitting','acknowledged','unconfirmed')
        ORDER BY created_at, operation_id LIMIT 51`, [owner]);
      return { items: rows.slice(0, 50), hasMore: rows.length > 50 };
    } catch {
      throw new ServiceUnavailableException('待核对视频任务暂不可用');
    }
  }

  @Get('history')
  @Header('Cache-Control', 'private, no-store')
  async history(@Req() req: { user?: { id?: string } }, @Query('before') before?: string) {
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException();
    if (before !== undefined && (typeof before !== 'string' || !/^[1-9][0-9]{0,18}$/.test(before) ||
        BigInt(before) > BigInt('9223372036854775807'))) {
      throw new BadRequestException('无效的用量记录游标');
    }
    try {
      const rows = await this.db.manager.query(`SELECT e.seq::text AS id, e.resource,
          e.operation_id AS "operationId", e.state, e.units::text AS units,
          e.delta::text AS delta, e.created_at AS "createdAt"
        FROM resource_events e WHERE e.owner_id=$1 AND ($2::bigint IS NULL OR e.seq < $2)
        ORDER BY e.seq DESC LIMIT 31`, [owner, before ?? null]);
      return { items: rows.slice(0, 30), nextBefore: rows.length > 30 ? rows[29].id : null };
    } catch {
      throw new ServiceUnavailableException('资源用量记录暂不可用');
    }
  }

  @Get('balances')
  @Header('Cache-Control', 'private, no-store')
  async balances(@Req() req: { user?: { id?: string } }) {
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException();
    try {
      return await resourceBalances(this.db.manager, owner);
    } catch {
      // Missing schema and unavailable storage are not zero usage.
      throw new ServiceUnavailableException('资源账本暂不可用');
    }
  }
}
