import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { CustomModel } from '../models/custom-model.entity';
import { CustomModelService } from '../models/custom-model.service';
import { fetchProxy } from '../common/outbound-proxy';
import {
  CatalogModel,
  CatalogSource,
  CATALOG_SOURCES,
} from './catalog.types';
import { normalizeBySource } from './catalog.normalize';

export interface CatalogItemView extends CatalogModel {
  /** 模型列表里是否已有同名记录 */
  exists: boolean;
  /** 已有记录且 source=manual（同步永不覆盖） */
  locked: boolean;
  /** 已有记录当前的启用状态 */
  status?: number;
}

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);
  /** 内存缓存：source → { at, items }，避免每次筛选取数都打外网 */
  private readonly cache = new Map<CatalogSource, { at: number; items: CatalogModel[] }>();
  private readonly cacheTtlMs = 10 * 60 * 1000;

  constructor(
    @InjectRepository(CustomModel)
    private readonly modelRepo: Repository<CustomModel>,
    private readonly customModelService: CustomModelService,
  ) {}

  // ============ 对外接口 ============

  /** 数据源列表（含条数与上次拉取时间） */
  async sources() {
    return CATALOG_SOURCES.map((s) => ({
      ...s,
      cached: this.cache.get(s.id)?.items.length ?? 0,
      fetchedAt: this.cache.get(s.id)?.at ?? null,
    }));
  }

  /** 预览：返回规范化后的模型清单，并标注是否已存在于模型列表 */
  async preview(params: {
    source: CatalogSource;
    query?: string;
    vendor?: string;
    type?: string;
  }): Promise<{ total: number; vendors: string[]; types: string[]; items: CatalogItemView[] }> {
    const source = this.assertSource(params.source);
    const all = await this.fetchSource(source);

    const vendors = Array.from(new Set(all.map((m) => m.vendor))).sort();
    const types = Array.from(new Set(all.map((m) => m.type))).sort();

    const q = (params.query || '').trim().toLowerCase();
    const filtered = all.filter((m) => {
      if (params.vendor && m.vendor !== params.vendor) return false;
      if (params.type && m.type !== params.type) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.vendor.toLowerCase().includes(q)) return false;
      return true;
    });

    const existing = await this.loadExistingMap();
    const items: CatalogItemView[] = filtered.map((m) => {
      const row = existing.get(m.name);
      return {
        ...m,
        exists: !!row,
        locked: !!row && row.source === 'manual',
        status: row?.status,
      };
    });

    return { total: items.length, vendors, types, items };
  }

  /** 导入指定名称的模型（已存在且非 manual 的会被更新，manual 的跳过） */
  async importModels(
    source: CatalogSource,
    names: string[],
  ): Promise<{ created: number; updated: number; skipped: number; total: number }> {
    const src = this.assertSource(source);
    if (!Array.isArray(names) || names.length === 0) {
      throw new BadRequestException('请至少选择一个要导入的模型');
    }

    const all = await this.fetchSource(src);
    const byName = new Map(all.map((m) => [m.name, m]));
    const existing = await this.loadExistingMap();

    const now = new Date();
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const touched: string[] = [];
    const toInsert: CustomModel[] = [];

    for (const rawName of names) {
      const name = String(rawName || '').trim();
      if (!name) continue;
      const item = byName.get(name);
      if (!item) {
        skipped++;
        continue;
      }
      const row = existing.get(name);
      if (row) {
        if (row.source === 'manual') {
          skipped++; // 手动登记/内部模型，永不被外部目录覆盖
          continue;
        }
        Object.assign(row, this.toColumns(item), { source: src, syncedAt: now });
        await this.modelRepo.save(row);
        updated++;
        touched.push(name);
      } else {
        toInsert.push(
          this.modelRepo.create({
            ...this.toColumns(item),
            source: src,
            syncedAt: now,
          }),
        );
        created++;
        touched.push(name);
      }
    }

    // 批量入库，避免逐条 INSERT
    const CHUNK = 50;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      await this.modelRepo.save(toInsert.slice(i, i + CHUNK));
    }

    if (touched.length > 0) {
      // 白名单缓存失效 + 重建引用了这些模型的渠道
      await this.customModelService.refreshAffectedChannels(touched);
    }

    this.logger.log(`目录导入 [${src}]: 新增 ${created}，更新 ${updated}，跳过 ${skipped}`);
    return { created, updated, skipped, total: names.length };
  }

  /** 手动触发同步（两个源都跑一遍） */
  async syncAll(): Promise<Record<string, { created: number; updated: number; skipped: number }>> {
    const result: Record<string, any> = {};
    for (const s of CATALOG_SOURCES) {
      try {
        const items = await this.fetchSource(s.id, true);
        const r = await this.importModels(
          s.id,
          items.map((m) => m.name),
        );
        result[s.id] = { created: r.created, updated: r.updated, skipped: r.skipped };
      } catch (err: any) {
        this.logger.error(`目录同步 [${s.id}] 失败: ${err?.message || err}`);
        result[s.id] = { error: err?.message || String(err) };
      }
    }
    return result;
  }

  /** 每日 05:00 自动同步；只更新非 manual 行，不会删除已下架条目 */
  @Cron('0 5 * * *', { timeZone: 'Asia/Shanghai' })
  async dailySync(): Promise<void> {
    this.logger.log('开始每日模型目录同步...');
    const r = await this.syncAll();
    this.logger.log(`每日模型目录同步完成: ${JSON.stringify(r)}`);
  }

  // ============ 内部工具 ============

  private assertSource(s: string): CatalogSource {
    if (s !== 'openrouter' && s !== 'litellm') {
      throw new BadRequestException(`未知的目录来源: ${s}`);
    }
    return s;
  }

  /** 拉取并规范化某个来源（带 10 分钟内存缓存 + 原始快照落盘） */
  private async fetchSource(source: CatalogSource, force = false): Promise<CatalogModel[]> {
    const hit = this.cache.get(source);
    if (!force && hit && Date.now() - hit.at < this.cacheTtlMs) return hit.items;

    const meta = CATALOG_SOURCES.find((s) => s.id === source)!;
    this.logger.log(`拉取模型目录: ${source} (${meta.url})`);

    const res = await fetchProxy(meta.url, {
      headers: { Accept: 'application/json', 'User-Agent': 'cdzl-models/catalog' },
      signal: AbortSignal.timeout(30000),
    } as any);

    if (!res.ok) {
      throw new Error(`拉取 ${source} 失败: HTTP ${res.status}`);
    }

    const raw: any = await res.json();
    const items = normalizeBySource(source, raw);
    if (items.length === 0) {
      throw new Error(`拉取 ${source} 成功但解析出 0 个模型，可能是源格式变更`);
    }

    this.cache.set(source, { at: Date.now(), items });
    await this.writeSnapshot(source, raw).catch((err) => {
      this.logger.warn(`写入快照失败（不影响导入）: ${err?.message || err}`);
    });

    this.logger.log(`模型目录 [${source}] 规范化完成: ${items.length} 个`);
    return items;
  }

  /** 原始快照落盘：/data/model-catalog/<source>-<YYYYMMDD>.json，保留 7 天 */
  private async writeSnapshot(source: CatalogSource, raw: any): Promise<void> {
    const dir = (process.env.CATALOG_SNAPSHOT_DIR || '/data/model-catalog').trim();
    await fs.promises.mkdir(dir, { recursive: true });

    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const file = path.join(dir, `${source}-${stamp}.json`);
    await fs.promises.writeFile(file, JSON.stringify(raw), 'utf8');

    // 清理 7 天前的快照
    const keepMs = 7 * 24 * 3600 * 1000;
    const files = await fs.promises.readdir(dir);
    for (const f of files) {
      if (!f.startsWith(`${source}-`) || !f.endsWith('.json')) continue;
      const full = path.join(dir, f);
      try {
        const st = await fs.promises.stat(full);
        if (Date.now() - st.mtimeMs > keepMs) await fs.promises.unlink(full);
      } catch {
        /* ignore */
      }
    }
  }

  private async loadExistingMap(): Promise<Map<string, CustomModel>> {
    const rows = await this.modelRepo.find();
    return new Map(rows.map((r) => [r.name, r]));
  }

  /** CatalogModel → custom_models 列 */
  private toColumns(item: CatalogModel): Partial<CustomModel> {
    return {
      name: item.name,
      baseUrl: item.baseUrl,
      type: item.type,
      channelType: item.channelType,
      currency: 'USD',
      cacheHitPrice: item.cacheHitPrice,
      cacheMissPrice: item.cacheMissPrice,
      outputPrice: item.outputPrice,
      contextWindow: item.contextWindow,
      maxOutput: item.maxOutput,
      supportFunction: item.supportFunction,
      supportStream: item.supportStream,
      supportedModels: [],
      description: item.description,
      status: 1,
    };
  }
}
