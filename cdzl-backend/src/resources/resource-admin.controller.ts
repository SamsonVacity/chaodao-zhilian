import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  Header, NotFoundException, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Roles } from '../common/guards/jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { reviewMemeStorage } from './storage-review';

type Principal = { user?: { id?: string; role?: string } };
function admin(req: Principal) {
  if (!req.user?.id || req.user.role !== 'admin') throw new ForbiddenException();
  return req.user.id;
}
function valid(value: unknown): value is string {
  return typeof value === 'string' && /^(0|[1-9]\d{0,18})$/.test(value) && BigInt(value) <= BigInt('9223372036854775807');
}

@Roles('admin')
@Controller('admin/resource-budgets')
export class ResourceAdminController {
  constructor(private readonly db: DataSource) {}

  @Get(':owner/meme-storage-review')
  @Header('Cache-Control', 'private, no-store')
  async storageReview(@Req() req: Principal, @Param('owner', ParseUUIDPipe) owner: string) {
    admin(req);
    return this.db.transaction('REPEATABLE READ', async tx => {
      if (!await tx.getRepository(User).existsBy({id:owner})) throw new NotFoundException('账号不存在');
      return {owner, ...await reviewMemeStorage(tx, owner)};
    });
  }

  @Get(':owner')
  @Header('Cache-Control', 'private, no-store')
  async list(@Req() req: Principal, @Param('owner', ParseUUIDPipe) owner: string) {
    admin(req);
    return this.db.transaction('REPEATABLE READ', async tx => {
      if (!await tx.getRepository(User).existsBy({id: owner})) throw new NotFoundException('账号不存在');
      const budgets = await tx.query(`SELECT resource,capacity::text,revision::text,period FROM resource_budgets
        WHERE owner_id=$1 ORDER BY resource`, [owner]);
      const changes = await tx.query(`SELECT resource,revision::text,actor_id AS "actorId",
        previous_capacity::text AS "previousCapacity",previous_period AS "previousPeriod",period,capacity::text,reason,changed_at AS "changedAt"
        FROM resource_budget_changes WHERE owner_id=$1 ORDER BY changed_at DESC LIMIT 30`, [owner]);
      return { owner, budgets, changes };
    });
  }

  @Put(':owner/:resource')
  @Header('Cache-Control', 'private, no-store')
  async set(@Req() req: Principal, @Param('owner', ParseUUIDPipe) owner: string,
    @Param('resource') resource: string, @Body() body: Record<string,unknown>) {
    const actor = admin(req);
    if (!['meme_generation','drama_video','storage_bytes'].includes(resource) || !body ||
        !['capacity,reason,revision','capacity,period,reason,revision'].includes(Object.keys(body).sort().join(',')) || !valid(body.capacity) ||
        (body.period !== undefined && (typeof body.period !== 'string' || !['daily','monthly','lifetime'].includes(body.period) ||
          (resource === 'storage_bytes' && body.period !== 'lifetime'))) ||
        !valid(body.revision) || typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 200) {
      throw new BadRequestException('请提供有效额度、版本和变更原因');
    }
    const {capacity,revision,period:requested} = body;
    const reason = body.reason.trim();
    return this.db.transaction('READ COMMITTED', async tx => {
      // Lock the account even on first configuration, when there is no budget row yet.
      const account = await tx.getRepository(User).findOne({select:{id:true},where:{id:owner},lock:{mode:'pessimistic_write'}});
      if (!account) throw new NotFoundException('账号不存在');
      const [old] = await tx.query(`SELECT capacity::text, revision::text, period FROM resource_budgets
        WHERE owner_id=$1 AND resource=$2 FOR UPDATE`, [owner,resource]);
      if ((old?.revision ?? '0') !== revision) throw new ConflictException('预算已变化，请刷新后重新确认');
      const period = requested ?? old?.period ?? 'lifetime';
      if (old?.capacity === capacity && old.period === period) return {owner,resource,capacity,period,revision,changed:false};
      const [saved] = await tx.query(`INSERT INTO resource_budgets(owner_id,resource,capacity,period) VALUES ($1,$2,$3,$4)
        ON CONFLICT(owner_id,resource) DO UPDATE SET capacity=EXCLUDED.capacity,period=EXCLUDED.period,revision=resource_budgets.revision+1
        RETURNING revision::text`, [owner,resource,capacity,period]);
      await tx.query(`INSERT INTO resource_budget_changes
        (owner_id,resource,revision,actor_id,previous_capacity,capacity,reason,previous_period,period) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [owner,resource,saved.revision,actor,old?.capacity ?? null,capacity,reason,old?.period ?? null,period]);
      return {owner,resource,capacity,period,revision:saved.revision,changed:true};
    });
  }
}
