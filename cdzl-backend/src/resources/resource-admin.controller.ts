import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  Header, NotFoundException, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Roles } from '../common/guards/jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { listUnmeteredMemeStorage, reviewMemeStorage } from './storage-review';
import { changeResource } from './ledger';
import { resourceBalances } from './balances';
import { MemeAsset } from '../meme/entities/meme-asset.entity';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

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
  private readonly memeStorageDir = path.resolve(process.env.MEME_STORAGE_DIR || path.join(process.cwd(),'data','meme'));
  constructor(private readonly db: DataSource) {}

  @Get(':owner/meme-storage-review')
  @Header('Cache-Control', 'private, no-store')
  async storageReview(@Req() req: Principal, @Param('owner', ParseUUIDPipe) owner: string) {
    admin(req);
    return this.db.transaction('REPEATABLE READ', async tx => {
      if (!await tx.getRepository(User).existsBy({id:owner})) throw new NotFoundException('账号不存在');
      const report = await reviewMemeStorage(tx, owner);
      return { owner, ...report };
    });
  }

  /**
   * Backfill storage charges for files registered before the ledger existed.
   * Dry run is the default; a real run charges every candidate in one transaction,
   * so a partial budget shortfall changes nothing at all.
   */
  @Post(':owner/meme-storage-review/backfill')
  @Header('Cache-Control','private, no-store')
  async backfillMemeStorage(@Req() req: Principal, @Param('owner', ParseUUIDPipe) owner: string,
    @Body() body: {dryRun?: unknown; confirm?: unknown}) {
    const actor = admin(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('请求体无效');
    const dryRun = body.dryRun === true;
    if (!dryRun && body.confirm !== true) throw new BadRequestException('请先预览并确认补记');
    return this.db.transaction(dryRun ? 'REPEATABLE READ' : 'READ COMMITTED', async tx => {
      const account = await tx.getRepository(User).findOne({
        select: {id:true}, where: {id:owner}, ...(dryRun ? {} : {lock: {mode:'pessimistic_write'}}),
      });
      if (!account) throw new NotFoundException('账号不存在');
      const candidates = await listUnmeteredMemeStorage(tx, owner);
      const totalBytes = candidates.reduce((sum,row)=>sum+BigInt(row.bytes), 0n);
      const storage = (await resourceBalances(tx, owner)).find(row=>row.resource==='storage_bytes');
      const remaining = storage ? BigInt(storage.remaining) : null;
      if (dryRun) return { dryRun:true, count:candidates.length, totalBytes:totalBytes.toString(),
        remaining:remaining===null?null:remaining.toString(),
        fits:remaining===null?null:totalBytes<=remaining, candidates };
      if (remaining === null) throw new ForbiddenException('未配置存储预算，无法补记历史用量');
      if (totalBytes > remaining) throw new ForbiddenException('补记后将超出存储预算，请先调整额度');
      for (const row of candidates) {
        const key = {owner, resource:'storage_bytes', operation:row.operationId} as const;
        await changeResource(tx, key, 'reserved', Number(row.bytes));
        await changeResource(tx, key, 'settled', Number(row.bytes));
      }
      await tx.query(`INSERT INTO resource_admin_actions(actor_id,owner_id,action,resource,operation_id,reason)
        VALUES($1,$2,'backfill_storage','storage_bytes',$3,$4) ON CONFLICT DO NOTHING`,
        [actor, owner, `backfill:${new Date().toISOString()}`,
          `补记 ${candidates.length} 个历史文件，共 ${totalBytes} 字节`]);
      return { dryRun:false, charged:candidates.length, totalBytes:totalBytes.toString() };
    });
  }

  @Put(':owner/meme-storage-review/recover')
  @Header('Cache-Control','private, no-store')
  async recoverMemeAsset(@Req() req: Principal,@Param('owner',ParseUUIDPipe) owner: string,
    @Body() body: {fileName?:unknown;sizeBytes?:unknown}) {
    const actor=admin(req);
    if(typeof body?.fileName!=='string' || !/^asset-[A-Za-z0-9-]{1,210}\.(png|gif|webp|jpg|jpeg)$/i.test(body.fileName) ||
       !Number.isSafeInteger(body.sizeBytes) || Number(body.sizeBytes)<0 || Number(body.sizeBytes)>10*1024*1024) {
      throw new BadRequestException('素材恢复请求无效');
    }
    const fileName=body.fileName,size=Number(body.sizeBytes);
    const fullPath=path.resolve(this.memeStorageDir,fileName);
    if(path.dirname(fullPath)!==this.memeStorageDir) throw new BadRequestException('素材名称无效');
    return this.db.transaction('READ COMMITTED',async tx=>{
      const user=await tx.getRepository(User).findOne({select:{id:true},where:{id:owner},lock:{mode:'pessimistic_write'}});
      if(!user)throw new NotFoundException('账号不存在');
      const existing=await tx.getRepository(MemeAsset).findOne({where:{userId:owner,fileName},lock:{mode:'pessimistic_write'}});
      if(existing) {
        if(existing.sizeBytes===size)return {owner,fileName,id:existing.id,changed:false};
        throw new ConflictException('该文件已登记但大小不一致');
      }
      const stat=await fs.lstat(fullPath).catch(error=>error?.code==='ENOENT'?null:Promise.reject(error));
      if(!stat || !stat.isFile() || stat.isSymbolicLink() || stat.size!==size) throw new ConflictException('文件已变化或无法确认，请重新扫描');
      if(size>0) {
        const [charge]=await tx.query(`SELECT state,units FROM resource_events WHERE owner_id=$1
          AND resource='storage_bytes' AND operation_id=$2 ORDER BY seq DESC LIMIT 1`,[owner,`asset:${fileName}`]);
        if(charge?.state==='reserved')throw new ConflictException('文件计量尚未完成');
        if(charge?.state!=='settled') {
          // Reuse the canonical asset key so reconciliation and later refunds find it.
          await changeResource(tx,{owner,resource:'storage_bytes',operation:`asset:${fileName}`},'reserved',size);
          await changeResource(tx,{owner,resource:'storage_bytes',operation:`asset:${fileName}`},'settled',size);
        }
      }
      const repo=tx.getRepository(MemeAsset);
      const saved=await repo.save(repo.create({userId:owner,fileName,originalName:fileName.slice(0,255),mimeType:
        ({png:'image/png',gif:'image/gif',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg'} as const)[fileName.split('.').pop()!.toLowerCase()],sizeBytes:size}));
      await tx.query(`INSERT INTO resource_admin_actions(actor_id,owner_id,action,resource,operation_id,reason)
        VALUES($1,$2,'recover_storage','storage_bytes',$3,$4) ON CONFLICT DO NOTHING`,[actor,owner,`recover:${fileName}`,'reconciled orphan file']);
      return {owner,fileName,id:saved.id,changed:true};
    });
  }

  /** Files present on disk but owned by no account. Read-only; recovery assigns one. */
  @Get('meme-storage-orphans')
  @Header('Cache-Control','private, no-store')
  async storageOrphans(@Req() req: Principal) {
    admin(req);
    const rows = await this.db.query(`SELECT "fileName" FROM meme_assets WHERE "fileName" IS NOT NULL
      UNION SELECT "fileName" FROM meme_generations WHERE status='succeeded' AND "fileName" IS NOT NULL`);
    const expected = new Set(rows.map(row=>row.fileName).filter((name):name is string =>
      typeof name === 'string' && name.length > 0 && name.length <= 255));
    const names = await fs.readdir(this.memeStorageDir).catch(error =>
      error?.code === 'ENOENT' ? [] : Promise.reject(error));
    const items: {name:string;sizeBytes:number}[] = [];
    for (const name of names) {
      if (items.length >= 100) break;
      if (expected.has(name) || name.startsWith('.deleted-')) continue;
      if (!/^asset-[A-Za-z0-9-]{1,210}[.](png|gif|webp|jpg|jpeg)$/i.test(name)) continue;
      const stat = await fs.lstat(path.join(this.memeStorageDir,name)).catch(() => null);
      if (!stat || !stat.isFile() || stat.isSymbolicLink()) continue;
      if (!Number.isSafeInteger(stat.size) || stat.size < 0 || stat.size > 10*1024*1024) continue;
      items.push({name,sizeBytes:stat.size});
    }
    return {count:items.length,items};
  }

  /**
   * 平台资源总览：把全部账号的额度、用量与存储聚合成一页。
   * 用量是累计结算（跨周期口径一致），额度按资源+周期分组，避免把每日额度和终身额度相加。
   */
  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  async overview(@Req() req: Principal) {
    admin(req);
    const accounts = await this.db.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE "isActive")::int AS active,
      count(*) FILTER (WHERE "deletedAt" IS NOT NULL)::int AS closed FROM users`);
    const budgets = await this.db.query(`SELECT resource, period,
      count(*)::int AS accounts, COALESCE(SUM(capacity),0)::text AS capacity
      FROM resource_budgets GROUP BY resource, period ORDER BY resource, period`);
    const settled = await this.db.query(`SELECT resource,
      count(DISTINCT owner_id)::int AS accounts, COALESCE(SUM(units),0)::text AS units
      FROM resource_events WHERE state='settled' GROUP BY resource ORDER BY resource`);
    const storage = await this.db.query(`SELECT count(*)::int AS assets,
      COALESCE(SUM("sizeBytes"),0)::text AS bytes, count(DISTINCT "userId")::int AS owners
      FROM meme_assets`);
    const queue = await this.db.query(`SELECT status, count(*)::int AS n FROM meme_generations
      WHERE status IN ('queued','processing') GROUP BY status ORDER BY status`);
    let modelUsage: {available:boolean;events:number;quantity:string;ratedCost:string};
    try {
      const [row] = await this.db.query(`SELECT count(*)::int AS events,
        COALESCE(SUM(quantity),0)::text AS quantity, COALESCE(SUM(rated_cost),0)::text AS "ratedCost"
        FROM resource_model_usage`);
      modelUsage = {available:true,...row};
    } catch (error:any) {
      if (error?.code !== '42P01') throw error;
      modelUsage = {available:false,events:0,quantity:'0',ratedCost:'0'};
    }
    return {accounts:accounts[0],budgets,settled,storage:storage[0],queue,modelUsage};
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
