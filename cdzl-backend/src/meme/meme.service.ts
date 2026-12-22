/**
 * 表情工坊业务服务。
 *
 * 用户数据、配额、任务状态、文件存储都归 backend；sidecar 只负责渲染。
 * v1 用进程内队列，单实例部署足够；多实例时把队列换成 DB 轮询即可。
 */
import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { promises as fs } from 'fs';
import { randomUUID } from 'node:crypto';
import * as path from 'path';
import { changeResource } from '../resources/ledger';
import { admitResourceTask } from '../resources/admission';
import { MemeAsset } from './entities/meme-asset.entity';
import { MemeGeneration } from './entities/meme-generation.entity';
import { MemeTemplate } from './entities/meme-template.entity';
import { CreateGenerationDto } from './dto/create-generation.dto';
import { MemeSidecarService } from './meme-sidecar.service';

export interface MemeTemplateView {
  key: string;
  name: string;
  description: string;
  tags: string[];
  type: 'static' | 'gif';
  textSlots: number;
  minTexts: number;
  maxTexts: number;
  defaultTexts: string[];
  minImages: number;
  maxImages: number;
  previewUrl: string;
}

export interface MemeGenerationView {
  id: string;
  templateKey: string;
  status: string;
  texts: string[];
  assetIds: string[];
  options: Record<string, unknown>;
  resultUrl: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  frames: number | null;
  error: string | null;
  createdAt: Date;
}

/** 提交后立刻回给前端的排队状态，用于「已达个人并发上限」提示。 */
export interface MemeQueueStatus {
  /** 本人当前在途（含其他实例）的任务数 */
  active: number;
  /** 本人同时在途上限 */
  limit: number;
  /** 本人仍在排队的任务数（含刚提交的这条） */
  waiting: number;
}

const SAFE_NAME = /^[a-zA-Z0-9_-]+\.(png|gif|webp|jpe?g)$/;

@Injectable()
export class MemeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Meme');
  private readonly storageDir = path.resolve(process.env.MEME_STORAGE_DIR || path.join(process.cwd(), 'data', 'meme'));
  private readonly resourceDb?: DataSource;
  private readonly maxAssetBytes = 10 * 1024 * 1024;
  private readonly maxOutputBytes = 10 * 1024 * 1024;
  private readonly dailyLimit = Number(process.env.MEME_DAILY_LIMIT || 50);
  private readonly maxConcurrent = Math.max(1, Number(process.env.MEME_MAX_CONCURRENT || 2));
  /** 每个账号同时在途的任务数上限；查库判定，多实例下也按同一个口径算。 */
  private readonly perUserLimit = Math.max(1, Number(process.env.MEME_MAX_CONCURRENT_PER_USER || 1));
  private readonly queue: string[] = [];
  private readonly queueOwners = new Map<string, string>();
  private readonly activeIds = new Set<string>();
  private sweepTimer?: ReturnType<typeof setInterval>;
  private sweeping = false;
  private readonly waitingOwners: string[] = [];
  private lastDispatched?: string;

  private queueTask(id: string, owner: string) {
    if (this.queueOwners.has(id)) return;
    this.queueOwners.set(id, owner);
    this.queue.push(id);
    if (!this.waitingOwners.includes(owner)) this.waitingOwners.push(owner);
  }

  /** Rotate owners while preserving each owner's submission order. */
  private nextTask(allowed: (owner: string) => boolean): { id: string; owner: string } | null {
    if (!this.waitingOwners.length) return null;
    if (this.waitingOwners.length > 1 && this.waitingOwners[0] === this.lastDispatched) {
      this.waitingOwners.push(this.waitingOwners.shift()!);
    }
    // 跳过本轮不允许派发的账号；全部不允许时返回 null，交给下一轮调度
    const guard = this.waitingOwners.length;
    for (let i = 0; i < guard && !allowed(this.waitingOwners[0]); i += 1) {
      this.waitingOwners.push(this.waitingOwners.shift()!);
    }
    if (!allowed(this.waitingOwners[0])) return null;
    const owner = this.waitingOwners.shift()!;
    const index = this.queue.findIndex(id => this.queueOwners.get(id) === owner);
    if (index < 0) throw new Error('Inconsistent meme queue');
    const [id] = this.queue.splice(index, 1);
    this.queueOwners.delete(id);
    if (this.queue.some(task => this.queueOwners.get(task) === owner)) {
      this.waitingOwners.push(owner);
    }
    this.lastDispatched = owner;
    return { id, owner };
  }

  private resultFileName(id: string, ext: string): string {
    return `result-${id}.${ext}`;
  }

  // Serialize count + insert per owner in the same process as the in-memory queue.
  private readonly admissions = new Map<string, Promise<void>>();
  private active = 0;
  private syncing: Promise<void> | null = null;
  private lastSyncAt = 0;

  constructor(
    @InjectRepository(MemeTemplate)
    private readonly templates: Repository<MemeTemplate>,
    @InjectRepository(MemeAsset)
    private readonly assets: Repository<MemeAsset>,
    @InjectRepository(MemeGeneration)
    private readonly generations: Repository<MemeGeneration>,
    private readonly sidecar: MemeSidecarService,
    @Optional() resourceDb?: DataSource,
  ) { this.resourceDb = resourceDb; }

  async onModuleInit(): Promise<void> {
    await fs.mkdir(this.storageDir, { recursive: true });
    // 重启后把未完成的 task 重新入队，避免卡在 queued/processing 永不结束。
    const pending = await this.generations.find({ where: [{ status: 'queued' }, { status: 'processing' }] });
    for (const row of pending) {
      // Leave unassigned history untouched, including its pre-restart status.
      if (typeof row.userId !== 'string' || !row.userId.trim() || typeof row.id !== 'string' || !row.id.trim()) {
        this.logger.warn('跳过归属或编号缺失的历史表情任务');
        continue;
      }
      row.status = 'queued';
      await this.generations.save(row);
      this.queueTask(row.id, row.userId);
    }
    if (this.queue.length) void this.pump();
    const sweepMs = Number(process.env.MEME_QUEUE_SWEEP_MS || 15000);
    if (Number.isFinite(sweepMs) && sweepMs >= 1000) {
      if (this.sweepTimer) clearInterval(this.sweepTimer);
      this.sweepTimer = setInterval(() => { void this.sweepQueue(); }, sweepMs);
      this.sweepTimer.unref?.();
    }
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    this.sweepTimer = undefined;
  }

  /**
   * Cross-instance queue sync: pull tasks other workers enqueued, and put back
   * processing rows whose lease expired (worker crashed mid-render).
   * The atomic claim in runGeneration still decides who actually renders.
   */
  async sweepQueue(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const leaseMs = Number(process.env.MEME_TASK_LEASE_MS || 900000);
      if (Number.isFinite(leaseMs) && leaseMs >= 60000) {
        const cutoff = new Date(Date.now() - leaseMs);
        const stale = await this.generations.find({
          where: { status: 'processing' }, order: { updatedAt: 'ASC' }, take: 100,
        });
        for (const row of stale) {
          if (!row.updatedAt || new Date(row.updatedAt).getTime() > cutoff.getTime()) continue;
          if (typeof row.id !== 'string' || !row.id.trim() || typeof row.userId !== 'string' || !row.userId.trim()) continue;
          const result = await this.generations.update(
            { id: row.id, status: 'processing' },
            { status: 'queued', error: '任务租约超时，已重新排队' },
          );
          if (result.affected === 1) this.queueTask(row.id, row.userId);
        }
      }
      const queued = await this.generations.find({ where: { status: 'queued' }, order: { createdAt: 'ASC' }, take: 200 });
      for (const row of queued) {
        if (this.queueOwners.has(row.id) || this.activeIds.has(row.id)) continue;
        if (typeof row.id !== 'string' || !row.id.trim() || typeof row.userId !== 'string' || !row.userId.trim()) continue;
        this.queueTask(row.id, row.userId);
      }
      if (this.queue.length) void this.pump();
    } catch (error: any) {
      this.logger.warn(`表情队列同步失败: ${error?.message || error}`);
    } finally {
      this.sweeping = false;
    }
  }

  /** 模板列表：sidecar 是源，白名单落库后再交给前端。 */
  async getTemplates(): Promise<MemeTemplateView[]> {
    await this.ensureTemplatesSynced();
    const rows = await this.templates.find({ where: { enabled: true }, order: { sortOrder: 'ASC', name: 'ASC' } });
    return rows.map((row) => {
      let info: any = {};
      try { info = row.infoJson ? JSON.parse(row.infoJson) : {}; } catch { info = {}; }
      // 兼容旧缓存：优先读 params.*，旧数据里可能是平铺字段。
      const params = info.params && typeof info.params === 'object' ? info.params : info;
      const minTexts = Math.max(0, Number(params.minTexts ?? params.min_texts) || 0);
      const maxTexts = Math.max(minTexts, Number(params.maxTexts ?? params.max_texts) || minTexts);
      const defaultTexts = Array.isArray(params.defaultTexts ?? params.default_texts)
        ? (params.defaultTexts ?? params.default_texts).map(String)
        : [];
      const minImages = Math.max(0, Number(params.minImages ?? params.min_images) || 0);
      const maxImages = Math.max(minImages, Number(params.maxImages ?? params.max_images) || minImages);
      return {
        key: row.templateKey,
        name: row.name,
        description: String(info.description || ''),
        tags: Array.isArray(info.tags) ? info.tags.map(String) : [],
        type: row.type === 'gif' ? 'gif' : 'static',
        textSlots: Math.min(10, maxTexts),
        minTexts,
        maxTexts,
        defaultTexts,
        minImages,
        maxImages,
        previewUrl: `/api/v1/memes/templates/${encodeURIComponent(row.templateKey)}/preview`,
      };
    });
  }

  async getPreview(key: string): Promise<{ buffer: Buffer; contentType: string }> {
    await this.ensureTemplatesSynced();
    const row = await this.templates.findOne({ where: { templateKey: key, enabled: true } });
    if (!row) throw new NotFoundException('模板不存在');
    return this.sidecar.getPreview(key);
  }

  /** 上传源图，落自持目录。 */
  async uploadAsset(userId: string, file: any): Promise<{ id: string; fileName: string; url: string; mimeType: string; sizeBytes: number }> {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少素材归属');
    if (!Buffer.isBuffer(file?.buffer) || !file.buffer.length) throw new BadRequestException('缺少文件');
    const sizeBytes = file.buffer.length;
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
    const mimeType = String(file.mimetype || '').toLowerCase();
    if (!allowed.has(mimeType)) throw new BadRequestException('只支持 PNG / JPEG / WebP / GIF 图片');
    if (sizeBytes > this.maxAssetBytes) throw new BadRequestException('图片不能超过 10MB');

    const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType.split('/')[1];
    // Ownership is recorded in the asset row, never encoded in the storage name.
    const fileName = `asset-${randomUUID()}.${ext}`;
    const destination = path.join(this.storageDir, fileName);
    const input = this.assets.create({
      userId,
      fileName,
      originalName: String(file.originalname || '').slice(0, 255),
      mimeType,
      sizeBytes,
    });
    let created = false;
    const store = async (repo: Repository<MemeAsset>) => {
      const handle = await fs.open(destination, 'wx');
      created = true;
      try {
        await handle.writeFile(file.buffer);
      } finally {
        await handle.close();
      }
      return repo.save(input);
    };
    let asset: MemeAsset;
    if (process.env.MEME_STORAGE_LEDGER === 'enabled') {
      const key = { owner: userId, resource: 'storage_bytes', operation: `asset:${fileName}` } as const;
      asset = await this.assets.manager.transaction('READ COMMITTED', async tx => {
        await changeResource(tx, key, 'reserved', sizeBytes);
        try {
          const saved = await store(tx.getRepository(MemeAsset));
          await changeResource(tx, key, 'settled', sizeBytes);
          return saved;
        } catch (error) {
          // Only compensate our own exclusive create, never an uncertain COMMIT.
          if (created) await fs.unlink(destination).catch(() => this.logger.warn('素材暂存文件待核对'));
          throw error;
        }
      });
    } else {
      asset = await store(this.assets);
    }
    return {
      id: asset.id,
      fileName: asset.fileName,
      url: `/api/v1/memes/assets/${asset.fileName}`,
      mimeType,
      sizeBytes,
    };
  }

  /** Delete one private source and release only its previously settled ledger entry. */
  async deleteAsset(userId: string, id: string) {
    if (!userId?.trim()) throw new ForbiddenException('缺少素材归属');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('素材不存在');
    if (process.env.MEME_STORAGE_LEDGER === 'enabled' && !this.resourceDb) {
      throw new ServiceUnavailableException('素材删除服务暂不可用');
    }
    const db = this.resourceDb ?? this.assets.manager.connection;
    return db.transaction('READ COMMITTED', async tx => {
      const repo = tx.getRepository(MemeAsset);
      const asset = await repo.findOne({where:{id,userId},lock:{mode:'pessimistic_write'}});
      if (!asset) {
        if (process.env.MEME_STORAGE_LEDGER === 'enabled') {
          const [refund] = await tx.query(`SELECT 1 AS refunded FROM resource_events
            WHERE owner_id=$1 AND resource='storage_bytes' AND operation_id=$2 AND state='refunded'`,
            [userId,`delete:${id}`]);
          if (refund) return {deleted:true,releasedBytes:0};
        }
        throw new NotFoundException('素材不存在');
      }
      if (process.env.MEME_STORAGE_LEDGER !== 'enabled') {
        const removed = await repo.delete({id,userId});
        if (removed.affected !== 1) throw new ConflictException('素材状态已变化');
        await fs.unlink(path.join(this.storageDir,asset.fileName)).catch(error => {
          if (error?.code !== 'ENOENT') this.logger.warn('素材已从列表删除，但文件回收待核对');
        });
        return {deleted:true, releasedBytes:0};
      }
      const source = path.join(this.storageDir,asset.fileName);
      const tombstone = path.join(this.storageDir,`.deleted-${randomUUID()}`);
      await fs.rename(source,tombstone).catch(error => {
        if (error?.code === 'ENOENT') throw new ConflictException('素材文件不存在，请先核对存储记录');
        throw error;
      });
      try {
        const removed = await repo.delete({id,userId});
        if (removed.affected !== 1) throw new ConflictException('素材状态已变化');
        const event = await tx.query(`SELECT state FROM resource_events WHERE owner_id=$1
          AND resource='storage_bytes' AND operation_id=$2 ORDER BY seq DESC LIMIT 1`,[userId,`asset:${asset.fileName}`]);
        if (event[0]?.state === 'settled' && asset.sizeBytes > 0) {
          await tx.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta,reference_operation)
            VALUES($1,'storage_bytes',$2,'refunded',$3,(-$3::bigint),$4) ON CONFLICT(owner_id,resource,operation_id,state) DO NOTHING`,
            [userId,`delete:${id}`,asset.sizeBytes,`asset:${asset.fileName}`]);
        }
      } catch (error) {
        await fs.rename(tombstone,source).catch(() => this.logger.error('素材删除事务回滚，文件恢复失败，需人工核对'));
        throw error;
      }
      await fs.unlink(tombstone).catch(() => this.logger.warn('素材记录已删除，待核对回收文件'));
      return {deleted:true,releasedBytes:asset.sizeBytes};
    });
  }

  async loopPreference(userId: string, loopGif?: boolean): Promise<{ loopGif: boolean | null }> {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少偏好归属');
    if (loopGif !== undefined && typeof loopGif !== 'boolean') throw new BadRequestException('无效的循环设置');
    try {
      const rows = loopGif === undefined
        ? await this.generations.query('SELECT loop_gif FROM meme_loop_preferences WHERE user_id = $1', [userId])
        : await this.generations.query(
            `INSERT INTO meme_loop_preferences (user_id, loop_gif) VALUES ($1, $2)
             ON CONFLICT (user_id) DO UPDATE SET loop_gif = EXCLUDED.loop_gif
             RETURNING loop_gif`, [userId, loopGif],
          );
      if (!rows.length && loopGif === undefined) return { loopGif: null };
      if (typeof rows[0]?.loop_gif !== 'boolean') throw new Error('Invalid preference result');
      return { loopGif: rows[0].loop_gif };
    } catch {
      throw new ServiceUnavailableException('个人偏好暂时无法同步');
    }
  }

  /** Registered sizes, not a disk scan. Keep missing historical sizes visible. */
  async storageUsage(userId: string) {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少用量归属');
    const aggregate = async (kind: 'assets' | 'generations') => {
      const query = this[kind].createQueryBuilder('m')
        .select('COUNT(*)', 'files')
        .addSelect('COALESCE(SUM(m.sizeBytes), 0)', 'bytes')
        .addSelect('COUNT(*) - COUNT(m.sizeBytes)', 'unknown')
        .where('m.userId = :userId', { userId })
        .andWhere('m.fileName IS NOT NULL');
      if (kind === 'generations') query.andWhere('m.status = :status', { status: 'succeeded' });
      const row = await query.getRawOne();
      const count = (raw: unknown) => {
        if ((typeof raw !== 'string' && typeof raw !== 'number') || !/^\d+$/.test(String(raw)) ||
            !Number.isSafeInteger(Number(raw))) throw new ServiceUnavailableException('存储用量暂不可用');
        return Number(raw);
      };
      return { files: count(row?.files), bytes: count(row?.bytes), unknown: count(row?.unknown) };
    };
    const [assets, outputs] = await Promise.all([aggregate('assets'), aggregate('generations')]);
    const knownBytes = assets.bytes + outputs.bytes;
    if (!Number.isSafeInteger(knownBytes)) throw new ServiceUnavailableException('存储用量暂不可用');
    return { assets, outputs, knownBytes };
  }

  async dailyUsage(userId: string) {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少任务归属');
    if (!Number.isSafeInteger(this.dailyLimit) || this.dailyLimit < 0) {
      throw new ServiceUnavailableException('表情生成额度配置无效');
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const used = await this.generations.createQueryBuilder('g')
      .where('g.userId = :userId', { userId })
      .andWhere('g.createdAt >= :today', { today })
      .getCount();
    return { used, limit: this.dailyLimit, remaining: Math.max(0, this.dailyLimit - used) };
  }

  async createGeneration(userId: string, dto: CreateGenerationDto): Promise<MemeGenerationView> {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少任务归属');
    const submitted = dto.assetIds ?? [];
    if (!Array.isArray(submitted) || submitted.some(id => typeof id !== 'string' || !id.trim())) {
      throw new BadRequestException('素材编号无效');
    }
    // Keep the same ordered slots from ownership check through queue persistence.
    const assetIds = [...submitted];
    const captions = dto.texts ?? [];
    if (!Array.isArray(captions) || captions.some(text => typeof text !== 'string')) {
      throw new BadRequestException('文案格式无效');
    }
    const texts = [...captions];
    await this.ensureTemplatesSynced();
    const template = await this.templates.findOne({ where: { templateKey: dto.templateKey, enabled: true } });
    if (!template) throw new BadRequestException('模板不存在或已停用');


    const distinctIds = [...new Set(assetIds)];
    if (distinctIds.length) {
      const owned = await this.assets.count({ where: distinctIds.map((id) => ({ id, userId })) });
      if (owned !== distinctIds.length) throw new ForbiddenException('包含不属于你的素材');
    }

    // 模板对文案段数和图片数有硬约束，提前拦住，别让 sidecar 报晦涩的英文错。
    let meta: any = {};
    try { meta = template.infoJson ? JSON.parse(template.infoJson) : {}; } catch { meta = {}; }
    const params = meta.params && typeof meta.params === 'object' ? meta.params : meta;
    const minTexts = Math.max(0, Number(params.minTexts ?? params.min_texts) || 0);
    const maxTexts = Math.max(minTexts, Number(params.maxTexts ?? params.max_texts) || minTexts);
    const minImages = Math.max(0, Number(params.minImages ?? params.min_images) || 0);
    const configuredMax = params.maxImages ?? params.max_images;
    const maxImages = configuredMax == null ? undefined : Number(configuredMax);
    const filled = texts.filter(text => text.trim().length > 0).length;
    if (filled < minTexts) {
      throw new BadRequestException(`该模板至少需要 ${minTexts} 段非空文案，当前填写 ${filled} 段`);
    }
    if (texts.length < minTexts || texts.length > maxTexts) {
      const expected = minTexts === maxTexts ? String(minTexts) : `${minTexts}-${maxTexts}`;
      throw new BadRequestException(`该模板需要 ${expected} 段文案，当前收到 ${texts.length} 段`);
    }
    if (assetIds.length < minImages) {
      throw new BadRequestException(`该模板需要上传 ${minImages} 张图片`);
    }
    if (maxImages !== undefined && (!Number.isSafeInteger(maxImages) || maxImages < minImages)) {
      throw new ServiceUnavailableException('模板图片数量配置无效');
    }
    if (maxImages !== undefined && assetIds.length > maxImages) {
      throw new BadRequestException(`该模板最多使用 ${maxImages} 张图片`);
    }

    const previous = this.admissions.get(userId);
    let release!: () => void;
    const turn = new Promise<void>(resolve => { release = resolve; });
    this.admissions.set(userId, turn);
    try {
      await previous;
      const { remaining, limit } = await this.dailyUsage(userId);
      if (!remaining) throw new ForbiddenException(`今日生成次数已达上限（${limit} 次）`);
      return await this.enqueueGeneration(userId, dto, texts, assetIds);
    } finally {
      release();
      if (this.admissions.get(userId) === turn) this.admissions.delete(userId);
    }
  }

  private async enqueueGeneration(
    userId: string, dto: CreateGenerationDto, texts: string[], assetIds: string[],
  ): Promise<MemeGenerationView & { queue: MemeQueueStatus }> {
    const draft = this.generations.create({
      userId,
      templateKey: dto.templateKey,
      textsJson: JSON.stringify(texts),
      assetIdsJson: JSON.stringify(assetIds),
      optionsJson: JSON.stringify(this.sanitizeOptions(dto.options)),
      status: 'queued',
    });
    let row: MemeGeneration;
    if (process.env.MEME_GENERATION_LEDGER === 'enabled') {
      const operation = randomUUID();
      const admitted = await admitResourceTask(this.generations.manager,
        { owner: userId, resource: 'meme_generation', operation }, 1,
        async tx => {
          const tasks = tx.getRepository(MemeGeneration);
          await tasks.insert({ ...draft, id: operation });
          return tasks.findOneByOrFail({ id: operation, userId });
        });
      if (!admitted.created) throw new ConflictException('任务已受理');
      row = admitted.task;
    } else row = await this.generations.save(draft);
    this.queueTask(row.id, userId);
    // 先取状态再起调度：pump 会先把任务从本地队列里取走，取早了 waiting 会读成0
    const queue = await this.queueStatus(userId);
    void this.pump();
    return { ...this.toView(row), queue };
  }

  async getGeneration(userId: string, id: string): Promise<MemeGenerationView> {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少任务归属');
    if (typeof id !== 'string' || !id.trim()) throw new BadRequestException('缺少任务编号');
    const row = await this.generations.findOne({ where: { id, userId } });
    if (!row) throw new NotFoundException('任务不存在');
    return this.toView(row);
  }

  async listGenerations(userId: string, limit = 20): Promise<MemeGenerationView[]> {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少任务归属');
    const rows = await this.generations.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: Math.max(1, Math.min(50, limit)),
    });
    return rows.map((row) => this.toView(row));
  }

  /** Authorize stored inputs and completed outputs from ownership rows, not name prefixes. */
  async readOwnedFile(userId: string, fileName: string): Promise<{ buffer: Buffer; contentType: string }> {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少文件归属');
    if (typeof fileName !== 'string' || !SAFE_NAME.test(fileName)) throw new BadRequestException('非法文件名');
    const where = { userId, fileName };
    const asset = await this.assets.findOne({ where });
    if (asset) {
      if (asset.userId !== userId || asset.fileName !== fileName) throw new NotFoundException('文件不存在');
    } else {
      const output = await this.generations.findOne({ where: { ...where, status: 'succeeded' } });
      if (!output || output.userId !== userId || output.fileName !== fileName || output.status !== 'succeeded') {
        throw new NotFoundException('文件不存在');
      }
    }
    return this.readFileBytes(fileName);
  }

  /** Read bytes only after the caller resolves the owner. */
  private async readFileBytes(fileName: string): Promise<{ buffer: Buffer; contentType: string }> {
    if (!SAFE_NAME.test(fileName)) throw new BadRequestException('非法文件名');
    const full = path.join(this.storageDir, fileName);
    try {
      const buffer = await fs.readFile(full);
      const ext = path.extname(fileName).toLowerCase();
      const contentType = ext === '.gif' ? 'image/gif'
        : ext === '.webp' ? 'image/webp'
          : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
            : 'image/png';
      return { buffer, contentType };
    } catch {
      throw new NotFoundException('文件不存在');
    }
  }

  /** AI 配文：走 cdzl-models 的 OpenAI 兼容接口，未配置令牌时明确报不可用。 */
  private readonly activeCaptions = new Set<string>();

  async makeCaption(userId: string, scene: string, count = 1, tone = '沙雕'): Promise<string[]> {
    if (typeof userId !== 'string' || !userId.trim()) throw new ForbiddenException('缺少配文任务归属');
    if (this.activeCaptions.has(userId)) throw new ConflictException('已有配文任务进行中，请稍后再试');
    this.activeCaptions.add(userId);
    try {
      return await this.requestCaption(scene, count, tone);
    } finally {
      this.activeCaptions.delete(userId);
    }
  }

  private async requestCaption(scene: string, count: number, tone: string): Promise<string[]> {
    const key = process.env.MEME_AI_API_KEY;
    if (!key) throw new ServiceUnavailableException('AI 配文未配置（缺少 MEME_AI_API_KEY）');
    const modelsUrl = (process.env.MODELS_SERVICE_URL || 'http://127.0.0.1:18003').replace(/\/+$/, '');
    const model = process.env.MEME_AI_MODEL || 'gpt-4o-mini';
    const n = Math.max(1, Math.min(5, Math.floor(count) || 1));

    const response = await fetch(`${modelsUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.9,
        messages: [
          { role: 'system', content: '你是中文表情包配文助手。只输出 JSON 字符串数组，不要解释，不要 markdown。' },
          { role: 'user', content: `场景：${scene}。语气：${tone}。生成 ${n} 条简短文案，每条不超过 20 个字。` },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new ServiceUnavailableException(`AI 配文失败：${response.status}`);
    }
    const data: any = await response.json();
    const content = String(data?.choices?.[0]?.message?.content || '').trim();
    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed.slice(0, n).map((item) => String(item));
    } catch {
      /* 模型没按 JSON 输出时退化为按行切分 */
    }
    return content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, n);
  }

  private async ensureTemplatesSynced(): Promise<void> {
    // 300 个模板逐条 upsert 很重，Successful 后缓存 5 分钟。
    if (this.lastSyncAt && Date.now() - this.lastSyncAt < 5 * 60 * 1000) return;
    if (this.syncing) return this.syncing;
    this.syncing = this.syncTemplates()
      .then(() => { this.lastSyncAt = Date.now(); })
      .finally(() => { this.syncing = null; });
    return this.syncing;
  }

  private async syncTemplates(): Promise<void> {
    const infos = await this.sidecar.getTemplates();
    for (const [index, info] of infos.entries()) {
      const existing = await this.templates.findOne({ where: { templateKey: info.key } });
      if (existing) {
        existing.name = info.name;
        existing.type = info.type;
        existing.infoJson = JSON.stringify(info);
        existing.sortOrder = index;
        await this.templates.save(existing);
      } else {
        await this.templates.save(this.templates.create({
          templateKey: info.key,
          name: info.name,
          type: info.type,
          infoJson: JSON.stringify(info),
          enabled: true,
          sortOrder: index,
        }));
      }
    }
  }

  private sanitizeOptions(options: Record<string, unknown> | undefined): Record<string, unknown> {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(options || {})) {
      if (!/^[a-zA-Z0-9_]{1,40}$/.test(key)) continue;
      if (typeof value === 'string' && value.length <= 200) clean[key] = value;
      else if (typeof value === 'number' && Number.isFinite(value)) clean[key] = value;
      else if (typeof value === 'boolean') clean[key] = value;
    }
    return clean;
  }

  private pump(): void {
    void this.dispatchLoop().catch(error => {
      this.logger.error(`表情队列调度失败: ${error?.message || error}`);
    });
  }

  /**
   * 派发循环。个人并发上限查库判定——只数本进程内存里的在途任务，在多实例下会算少；
   * 查 meme_generations 里 status='processing' 的行数才是全局口径。
   * 到上限的账号本轮放进 blocked 直接跳过，避免把任务取出来又原地打转。
   */
  private async dispatchLoop(): Promise<void> {
    const blocked = new Set<string>();
    while (this.active < this.maxConcurrent && this.queue.length) {
      // 先占住槽位再做异步查询，否则并发的两轮都会以为还有空位而超发
      this.active += 1;
      const next = this.nextTask(owner => !blocked.has(owner));
      if (!next) {
        this.active -= 1;
        break;
      }
      if (await this.userAtLimit(next.owner)) {
        this.active -= 1;
        blocked.add(next.owner);
        this.queueTask(next.id, next.owner);
        continue;
      }
      this.activeIds.add(next.id);
      void this.runGeneration(next.id).finally(() => {
        this.active -= 1;
        this.activeIds.delete(next.id);
        this.pump();
      });
    }
  }

  /** 本人在途任务数：查库而不是查内存，多实例下也是同一个口径。 */
  private async userActiveCount(owner: string): Promise<number> {
    const rows = await this.generations.manager.query(
      `SELECT count(*)::int AS n FROM meme_generations WHERE "userId" = $1 AND status = 'processing'`,
      [owner]);
    return Number(rows?.[0]?.n ?? 0);
  }

  private async userAtLimit(owner: string): Promise<boolean> {
    try {
      return (await this.userActiveCount(owner)) >= this.perUserLimit;
    } catch {
      // 读不到就按原样放行，队列不能因为一次查询失败卡死
      return false;
    }
  }

  private async queueStatus(owner: string): Promise<MemeQueueStatus> {
    let active = 0;
    try {
      active = await this.userActiveCount(owner);
    } catch {
      active = 0;
    }
    return {
      active,
      limit: this.perUserLimit,
      waiting: this.queue.filter(id => this.queueOwners.get(id) === owner).length,
    };
  }

  /**
   * 排队与在途快照。数量查库统计，多实例看到的是同一个队列；
   * 同时把公平策略写进响应，界面上能直接说明「为什么是他先跑」。
   */
  async queueSnapshot(owner: string) {
    let rows: any[] = [];
    try {
      rows = await this.generations.manager.query(
        `SELECT status, count(*)::int AS n FROM meme_generations
         WHERE status IN ('queued', 'processing') GROUP BY status`);
    } catch {
      rows = [];
    }
    const byStatus = new Map<string, number>(
      rows.map((row: any): [string, number] => [String(row.status), Number(row.n)]));
    return {
      waiting: byStatus.get('queued') ?? 0,
      processing: byStatus.get('processing') ?? 0,
      concurrency: this.maxConcurrent,
      perUserLimit: this.perUserLimit,
      mine: await this.queueStatus(owner),
      policy: '账号之间轮转派发，同一账号内按提交顺序执行；每人同时在途不超过上限，超限的任务继续排队。',
    };
  }

  private async runGeneration(id: string): Promise<void> {
    if (typeof id !== 'string' || !id.trim()) return;
    const row = await this.generations.findOne({ where: { id } });
    if (!row || row.id !== id || row.status !== 'queued' || typeof row.userId !== 'string' || !row.userId.trim()) return;
    // Claim atomically: a second worker instance must not render the same task twice.
    const claimed = await this.generations.update(
      { id, userId: row.userId, status: 'queued' },
      { status: 'processing', error: null },
    );
    if (claimed.affected !== 1) return;
    row.status = 'processing';
    row.error = null;

    try {
      const assetIds: string[] = JSON.parse(row.assetIdsJson || '[]');
      const texts: string[] = JSON.parse(row.textsJson || '[]');
      const options: Record<string, unknown> = JSON.parse(row.optionsJson || '{}');

      // Restarted jobs must still own every slot before any image leaves the backend.
      if (typeof row.userId !== 'string' || !row.userId.trim() || !Array.isArray(assetIds)) {
        throw new BadRequestException('任务归属或素材清单无效');
      }
      const inputs: MemeAsset[] = [];
      for (const assetId of assetIds) {
        if (typeof assetId !== 'string' || !assetId.trim()) throw new BadRequestException('素材编号无效');
        const asset = await this.assets.findOne({ where: { id: assetId, userId: row.userId } });
        if (!asset || asset.userId !== row.userId || !SAFE_NAME.test(asset.fileName)) {
          throw new BadRequestException('素材已失效，请重新选择图片');
        }
        inputs.push(asset);
      }
      // Check the entire batch on disk before uploading the first slot. Keep reads sequential.
      for (const asset of inputs) {
        const stat = await fs.lstat(path.join(this.storageDir, asset.fileName)).catch(() => null);
        if (!stat?.isFile() || stat.size === 0 || stat.size > this.maxAssetBytes) {
          throw new BadRequestException('素材文件不可用，请重新上传');
        }
      }
      const images: Array<{ name: string; id: string }> = [];
      for (const [index, asset] of inputs.entries()) {
        const buffer = await fs.readFile(path.join(this.storageDir, asset.fileName)).catch(() => {
          throw new BadRequestException('素材读取失败，请重新上传');
        });
        if (!buffer.length || buffer.length > this.maxAssetBytes) {
          throw new BadRequestException('素材文件不可用，请重新上传');
        }
        const sidecarId = await this.sidecar.uploadImage(buffer, asset.fileName, asset.mimeType);
        images.push({ name: `image${index}`, id: sidecarId });
      }

      const imageId = await this.sidecar.generate(row.templateKey, images, texts, options);
      const result = await this.sidecar.fetchImage(imageId);
      const mime = result.contentType?.split(';', 1)[0].trim().toLowerCase();
      const ext = new Map([
        ['image/png', 'png'], ['image/gif', 'gif'], ['image/webp', 'webp'], ['image/jpeg', 'jpg'],
      ]).get(mime);
      if (!ext || !Buffer.isBuffer(result.buffer) || result.buffer.length === 0) {
        throw new BadRequestException('渲染服务未返回有效的图片文件');
      }
      if (result.buffer.length > this.maxOutputBytes) {
        throw new BadRequestException('生成结果超过 10MB，请减少帧数或换一个模板');
      }

      // Stable task filename lets a restarted worker reconcile a published file
      // whose database transaction outcome was uncertain.
      const fileName = this.resultFileName(id, ext);
      const meterStorage = process.env.MEME_STORAGE_LEDGER === 'enabled';
      const meterTask = process.env.MEME_GENERATION_LEDGER === 'enabled';
      if (meterStorage || meterTask) {
        const key = { owner: row.userId, resource: 'storage_bytes', operation: `output:${id}` } as const;
        const destination = path.join(this.storageDir, fileName);
        const bytes = result.buffer.length;
        await this.generations.manager.transaction('READ COMMITTED', async tx => {
          if (meterTask) {
            await changeResource(tx, { owner: row.userId, resource: 'meme_generation', operation: id }, 'settled', 1);
          }
          if (meterStorage) {
            const existing = await tx.query(`SELECT state,units FROM resource_events
              WHERE owner_id=$1 AND resource=$2 AND operation_id=$3 ORDER BY seq DESC LIMIT 1`,
              [row.userId,key.resource,key.operation]);
            if (!existing.length) await changeResource(tx, key, 'reserved', bytes);
            else if (existing[0].state === 'reserved' && Number(existing[0].units) !== bytes) {
              throw new ConflictException('已有成品与存储预留大小不一致');
            } else if (!['reserved','settled'].includes(existing[0].state)) {
              throw new ConflictException('已有成品任务已结束');
            }
            if (existing[0]?.state === 'settled') {
              const [prior] = await tx.query('SELECT status,fileName FROM meme_generations WHERE id=$1 AND userId=$2 FOR UPDATE',[id,row.userId]);
              if (prior?.status === 'succeeded' && prior.fileName === fileName) return;
              throw new ConflictException('成品已有存储结算，请核对记录');
            }
          }
          const prior = await fs.stat(destination).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error));
          if (prior && prior.size !== bytes) throw new ConflictException('已有成品大小与本次渲染结果不一致');
          const handle = prior ? null : await fs.open(destination, 'wx');
          try {
            if (handle) {
              try {
                await handle.writeFile(result.buffer);
              } finally {
                await handle.close();
              }
            }
            const saved = await tx.getRepository(MemeGeneration).update(
              { id, userId: row.userId, status: 'processing' },
              { status: 'succeeded', fileName, mimeType: mime, sizeBytes: bytes,
                frames: typeof options.frames === 'number' ? Math.floor(options.frames) : null, error: null },
            );
            if (saved.affected !== 1) throw new BadRequestException('任务状态已变化');
            if (meterStorage) await changeResource(tx, key, 'settled', bytes);
          } catch (error) {
            // The transaction rolls back, so a file this worker created is never published.
            if (handle) await fs.unlink(destination).catch(() => this.logger.warn('生成暂存文件待核对'));
            throw error;
          }
        });
        return;
      }
      await fs.writeFile(path.join(this.storageDir, fileName), result.buffer, { flag: 'wx' });

      row.status = 'succeeded';
      row.fileName = fileName;
      row.mimeType = mime;
      row.sizeBytes = result.buffer.length;
      row.frames = typeof options.frames === 'number' ? Math.floor(options.frames) : null;
      row.error = null;
    } catch (error: any) {
      this.logger.warn(`generation ${id} failed: ${error?.message || error}`);
      row.status = 'failed';
      row.error = String(error?.message || error).slice(0, 1000);
      if (process.env.MEME_GENERATION_LEDGER === 'enabled') {
        await this.generations.manager.transaction('READ COMMITTED', async tx => {
          const current = await tx.getRepository(MemeGeneration).findOne({where:{id,userId:row.userId},lock:{mode:'pessimistic_write'}});
          // Commit may have succeeded even if the worker lost the acknowledgement.
          if (!current || current.status === 'succeeded' || current.status === 'failed') return;
          const event = await changeResource(tx, { owner: row.userId, resource: 'meme_generation', operation: id }, 'released', 0);
          if (!event.applied) return;
          const updated = await tx.getRepository(MemeGeneration).update(
            { id, userId: row.userId, status: 'processing' },
            { status: 'failed', error: error instanceof ForbiddenException ? '存储额度不足或未配置' : '生成或保存失败' },
          );
          if (updated.affected !== 1) throw new ConflictException('任务状态已变化');
        });
        return;
      }
      if (process.env.MEME_STORAGE_LEDGER === 'enabled') {
        // Never overwrite another worker's committed output, including after uncertain commit.
        const current = await this.generations.findOne({where:{id,userId:row.userId}});
        if (current?.status === 'succeeded' && current.fileName?.startsWith(`result-${id}.`)) return;
        await this.generations.update({ id, userId: row.userId, status: 'processing' }, {
          status: 'failed', error: error instanceof ForbiddenException ? '存储额度不足或未配置' : '生成或保存失败',
        });
        return;
      }
    }
    await this.generations.save(row);
  }

  private toView(row: MemeGeneration): MemeGenerationView {
    let texts: string[] = [];
    let assetIds: string[] = [];
    let options: Record<string, unknown> = {};
    try { texts = JSON.parse(row.textsJson || '[]'); } catch { texts = []; }
    try { assetIds = JSON.parse(row.assetIdsJson || '[]'); } catch { assetIds = []; }
    try { options = JSON.parse(row.optionsJson || '{}'); } catch { options = {}; }
    return {
      id: row.id,
      templateKey: row.templateKey,
      status: row.status,
      texts,
      assetIds,
      options,
      resultUrl: row.fileName ? `/api/v1/memes/assets/${row.fileName}` : null,
      mimeType: row.mimeType || null,
      sizeBytes: row.sizeBytes ?? null,
      frames: row.frames ?? null,
      error: row.error || null,
      createdAt: row.createdAt,
    };
  }
}
