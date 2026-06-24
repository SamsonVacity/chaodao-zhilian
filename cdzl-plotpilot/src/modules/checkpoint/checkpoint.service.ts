import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Checkpoint } from './entities/checkpoint.entity';
import { Snapshot } from './entities/snapshot.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateCheckpointDto } from './dto/create-checkpoint.dto';
import { CreateSnapshotDto } from './dto/create-snapshot.dto';

// ========================================================================
// 数据接口
// ========================================================================

interface SnapshotDataPayload {
  novel: Partial<Novel>;
  chapters: Record<string, any>[];
  bible: {
    characters: Record<string, any>[];
    characterRelations: Record<string, any>[];
    worldSettings: Record<string, any>[];
    locations: Record<string, any>[];
    timelines: Record<string, any>[];
  };
  planning: {
    storyNodes: Record<string, any>[];
    storylines: Record<string, any>[];
    plotArcs: Record<string, any>[];
    plotPoints: Record<string, any>[];
    foreshadows: Record<string, any>[];
  };
  meta: {
    chapterCount: number;
    totalWords: number;
    savedAt: string;
  };
}

export interface CompareResult {
  added: string[];
  removed: string[];
  changed: { field: string; from: any; to: any }[];
}

@Injectable()
export class CheckpointService {
  private readonly logger = new Logger(CheckpointService.name);

  constructor(
    @InjectRepository(Checkpoint)
    private readonly checkpointRepo: Repository<Checkpoint>,
    @InjectRepository(Snapshot)
    private readonly snapshotRepo: Repository<Snapshot>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  // ========================================================================
  // 私有工具方法
  // ========================================================================

  private async checkNovel(novelId: string, userId?: string) {
    const where: any = { id: novelId };
    if (userId) where.userId = userId;

    const novel = await this.novelRepo.findOne({ where });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  /**
   * 深度比较两个对象/值，返回差异列表
   */
  private deepDiff(a: any, b: any, prefix = ''): { field: string; from: any; to: any }[] {
    const diffs: { field: string; from: any; to: any }[] = [];

    if (a === b) return diffs;
    if (a == null || b == null) {
      diffs.push({ field: prefix || 'value', from: a, to: b });
      return diffs;
    }
    if (typeof a !== typeof b) {
      diffs.push({ field: prefix || 'value', from: a, to: b });
      return diffs;
    }
    if (typeof a !== 'object') {
      if (a !== b) diffs.push({ field: prefix || 'value', from: a, to: b });
      return diffs;
    }

    // Both are objects/arrays
    const keysA = Array.isArray(a) ? a.map((_: any, i: number) => String(i)) : Object.keys(a);
    const keysB = Array.isArray(b) ? b.map((_: any, i: number) => String(i)) : Object.keys(b);
    const allKeys = new Set([...keysA, ...keysB]);

    for (const key of allKeys) {
      const fieldPath = prefix ? `${prefix}.${key}` : key;
      if (!(key in (a || {}))) {
        diffs.push({ field: fieldPath, from: undefined, to: b[key] });
      } else if (!(key in (b || {}))) {
        diffs.push({ field: fieldPath, from: a[key], to: undefined });
      } else {
        diffs.push(...this.deepDiff(a[key], b[key], fieldPath));
      }
    }

    return diffs;
  }

  /**
   * 将日期和其他非可序列化值转为可序列化格式
   */
  private serializeEntity(entity: any): any {
    if (entity === null || entity === undefined) return entity;
    if (entity instanceof Date) return entity.toISOString();
    if (Array.isArray(entity)) return entity.map(item => this.serializeEntity(item));
    if (typeof entity === 'object') {
      const result: Record<string, any> = {};
      for (const [key, value] of Object.entries(entity)) {
        result[key] = this.serializeEntity(value);
      }
      return result;
    }
    return entity;
  }

  // ========================================================================
  // Checkpoint CRUD
  // ========================================================================

  /**
   * 根据 novelId 查询所有检查点
   */
  async findByNovel(novelId: string, userId: string): Promise<Checkpoint[]> {
    await this.checkNovel(novelId, userId);
    return this.checkpointRepo.find({
      where: { novelId },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * 查询单个检查点详情
   */
  async findOne(id: string, userId: string): Promise<Checkpoint> {
    const checkpoint = await this.checkpointRepo.findOne({ where: { id } });
    if (!checkpoint) throw new NotFoundException('Checkpoint not found');

    // 验证用户对关联 novel 的权限
    await this.checkNovel(checkpoint.novelId, userId);
    return checkpoint;
  }

  /**
   * 手动创建检查点 - 序列化当前 novel 全量状态
   */
  async create(dto: CreateCheckpointDto, userId: string): Promise<Checkpoint> {
    await this.checkNovel(dto.novelId, userId);

    const snapshotData = await this.buildSnapshotData(dto.novelId);

    const checkpoint = this.checkpointRepo.create({
      novelId: dto.novelId,
      name: dto.name,
      description: dto.description || '',
      snapshotData: snapshotData as unknown as Record<string, unknown>,
      chapterIndex: dto.chapterIndex ?? snapshotData.meta.chapterCount,
      wordCount: dto.wordCount ?? snapshotData.meta.totalWords,
      tags: dto.tags || [],
    });

    const saved = await this.checkpointRepo.save(checkpoint);
    this.logger.log(`Checkpoint "${saved.name}" created for novel ${dto.novelId}`);
    return saved;
  }

  /**
   * 自动创建检查点（定时/里程碑触发）
   */
  async autoCreate(novelId: string, name?: string, snapshotType = 'auto'): Promise<Checkpoint> {
    const novel = await this.novelRepo.findOne({ where: { id: novelId } });
    if (!novel) throw new NotFoundException('Novel not found');

    const snapshotData = await this.buildSnapshotData(novelId);

    const checkpoint = this.checkpointRepo.create({
      novelId,
      name: name || `Auto checkpoint - ${new Date().toISOString().slice(0, 10)}`,
      description: `Automatically created at ${new Date().toISOString()}`,
      snapshotData: snapshotData as unknown as Record<string, unknown>,
      chapterIndex: snapshotData.meta.chapterCount,
      wordCount: snapshotData.meta.totalWords,
      tags: [snapshotType],
    });

    const saved = await this.checkpointRepo.save(checkpoint);
    this.logger.log(`Auto checkpoint created for novel ${novelId}`);

    // 同时创建关联 snapshot
    await this.createSnapshotInternal(saved.id, novelId, {
      novelId,
      snapshotType,
      summary: `Auto snapshot at chapter ${snapshotData.meta.chapterCount}`,
      stats: {
        wordCount: snapshotData.meta.totalWords,
        chapterCount: snapshotData.meta.chapterCount,
        arcProgress: novel.currentAct > 0 ? Math.round((novel.currentAct / 3) * 100) : 0,
      },
    });

    return saved;
  }

  /**
   * 从检查点恢复
   */
  async restore(id: string, userId: string): Promise<{ message: string; checkpoint: Checkpoint }> {
    const checkpoint = await this.findOne(id, userId);

    await this.restoreSnapshotData(checkpoint.novelId, checkpoint.snapshotData);

    checkpoint.restoredAt = new Date();
    await this.checkpointRepo.save(checkpoint);

    this.logger.log(`Checkpoint "${checkpoint.name}" restored for novel ${checkpoint.novelId}`);
    return {
      message: 'Restore completed successfully',
      checkpoint,
    };
  }

  /**
   * 删除检查点
   */
  async remove(id: string, userId: string): Promise<void> {
    const checkpoint = await this.findOne(id, userId);
    await this.checkpointRepo.remove(checkpoint);
    this.logger.log(`Checkpoint "${checkpoint.name}" deleted`);
  }

  // ========================================================================
  // Snapshot CRUD
  // ========================================================================

  /**
   * 获取检查点下所有快照
   */
  async findSnapshots(checkpointId: string, userId: string): Promise<Snapshot[]> {
    const checkpoint = await this.findOne(checkpointId, userId);
    return this.snapshotRepo.find({
      where: { checkpointId },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * 获取单个快照详情
   */
  async findSnapshot(checkpointId: string, snapshotId: string, userId: string): Promise<Snapshot> {
    await this.findOne(checkpointId, userId);

    const snapshot = await this.snapshotRepo.findOne({
      where: { id: snapshotId, checkpointId },
    });
    if (!snapshot) throw new NotFoundException('Snapshot not found');
    return snapshot;
  }

  /**
   * 在检查点下创建快照
   */
  async createSnapshot(
    checkpointId: string,
    dto: CreateSnapshotDto,
    userId: string,
  ): Promise<Snapshot> {
    await this.findOne(checkpointId, userId);

    const snapshot = this.snapshotRepo.create({
      checkpointId,
      novelId: dto.novelId,
      snapshotType: dto.snapshotType || 'manual',
      summary: dto.summary || '',
      contentSnapshot: dto.contentSnapshot || '',
      bibleSnapshot: dto.bibleSnapshot || null,
      planningSnapshot: dto.planningSnapshot || null,
      characterStates: dto.characterStates || null,
      stats: dto.stats || {},
    });

    return this.snapshotRepo.save(snapshot);
  }

  /**
   * 比较两个快照差异
   */
  async compareSnapshots(
    checkpointId: string,
    fromSnapshotId: string,
    toSnapshotId: string,
    userId: string,
  ): Promise<{ from: Snapshot; to: Snapshot; diff: CompareResult }> {
    await this.findOne(checkpointId, userId);

    const [from, to] = await Promise.all([
      this.snapshotRepo.findOne({ where: { id: fromSnapshotId, checkpointId } }),
      this.snapshotRepo.findOne({ where: { id: toSnapshotId, checkpointId } }),
    ]);

    if (!from) throw new NotFoundException(`Source snapshot ${fromSnapshotId} not found`);
    if (!to) throw new NotFoundException(`Target snapshot ${toSnapshotId} not found`);

    // 构建比较数据
    const fromData = {
      summary: from.summary,
      contentSnapshot: from.contentSnapshot,
      bibleSnapshot: from.bibleSnapshot,
      planningSnapshot: from.planningSnapshot,
      characterStates: from.characterStates,
      stats: from.stats,
    };

    const toData = {
      summary: to.summary,
      contentSnapshot: to.contentSnapshot,
      bibleSnapshot: to.bibleSnapshot,
      planningSnapshot: to.planningSnapshot,
      characterStates: to.characterStates,
      stats: to.stats,
    };

    const changed = this.deepDiff(fromData, toData);
    const added: string[] = [];
    const removed: string[] = [];

    for (const diff of changed) {
      if (diff.from === undefined || diff.from === null) {
        added.push(diff.field);
      }
      if (diff.to === undefined || diff.to === null) {
        removed.push(diff.field);
      }
    }

    return {
      from,
      to,
      diff: {
        added: [...new Set(added)],
        removed: [...new Set(removed)],
        changed,
      },
    };
  }

  // ========================================================================
  // 内部快照数据构建与恢复
  // ========================================================================

  /**
   * 构建全量快照数据 - 从数据库读取当前 novel 所有关联数据
   */
  private async buildSnapshotData(novelId: string): Promise<SnapshotDataPayload> {
    const novel = await this.novelRepo.findOne({ where: { id: novelId } });

    // 直接使用原生查询获取关联数据（避免循环依赖注入多个 service）
    const queryRunner = this.novelRepo.manager.connection.createQueryRunner();

    try {
      // Chapters
      const chapters = await queryRunner.query(
        `SELECT * FROM plot_chapters WHERE novel_id = $1 ORDER BY "number" ASC`,
        [novelId],
      );

      // Bible: characters
      const characters = await queryRunner.query(
        `SELECT * FROM plot_characters WHERE novel_id = $1`,
        [novelId],
      );

      // Bible: character_relations
      const characterRelations = await queryRunner.query(
        `SELECT * FROM plot_character_relations WHERE user_id = (SELECT user_id FROM plot_novels WHERE id = $1)`,
        [novelId],
      );

      // Bible: world_settings
      const worldSettings = await queryRunner.query(
        `SELECT * FROM plot_world_settings WHERE novel_id = $1`,
        [novelId],
      );

      // Bible: locations
      const locations = await queryRunner.query(
        `SELECT * FROM plot_locations WHERE novel_id = $1`,
        [novelId],
      );

      // Bible: timelines
      const timelines = await queryRunner.query(
        `SELECT * FROM plot_timelines WHERE novel_id = $1`,
        [novelId],
      );

      // Planning: story_nodes
      const storyNodes = await queryRunner.query(
        `SELECT * FROM plot_story_nodes WHERE novel_id = $1`,
        [novelId],
      );

      // Planning: storylines
      const storylines = await queryRunner.query(
        `SELECT * FROM plot_storylines WHERE novel_id = $1`,
        [novelId],
      );

      // Planning: plot_arcs
      const plotArcs = await queryRunner.query(
        `SELECT * FROM plot_plot_arcs WHERE novel_id = $1`,
        [novelId],
      );

      // Planning: plot_points
      const plotPoints = await queryRunner.query(
        `SELECT * FROM plot_plot_points WHERE novel_id = $1`,
        [novelId],
      );

      // Planning: foreshadows
      const foreshadows = await queryRunner.query(
        `SELECT * FROM plot_foreshadows WHERE novel_id = $1`,
        [novelId],
      );

      // 计算总字数
      const totalWords = chapters.reduce((sum: number, ch: any) => {
        return sum + (ch.word_count || 0);
      }, 0);

      const snapshotData: SnapshotDataPayload = {
        novel: this.serializeEntity(novel),
        chapters: this.serializeEntity(chapters),
        bible: {
          characters: this.serializeEntity(characters),
          characterRelations: this.serializeEntity(characterRelations),
          worldSettings: this.serializeEntity(worldSettings),
          locations: this.serializeEntity(locations),
          timelines: this.serializeEntity(timelines),
        },
        planning: {
          storyNodes: this.serializeEntity(storyNodes),
          storylines: this.serializeEntity(storylines),
          plotArcs: this.serializeEntity(plotArcs),
          plotPoints: this.serializeEntity(plotPoints),
          foreshadows: this.serializeEntity(foreshadows),
        },
        meta: {
          chapterCount: chapters.length,
          totalWords,
          savedAt: new Date().toISOString(),
        },
      };

      return snapshotData;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 从快照数据恢复所有关联表
   */
  private async restoreSnapshotData(
    novelId: string,
    snapshotData: Record<string, any>,
  ): Promise<void> {
    const data = snapshotData as unknown as SnapshotDataPayload;
    const queryRunner = this.novelRepo.manager.connection.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. 恢复 novel 基础字段
      if (data.novel) {
        const novelKeys = [
          'title', 'premise', 'author', 'targetChapters', 'currentStage',
          'currentAct', 'currentChapterInAct', 'autopilotStatus', 'autoApproveMode',
          'maxAutoChapters', 'lastChapterTension', 'currentBeatIndex',
          'beatsCompleted', 'activePipelineStep', 'activePipelineRunId',
          'lastStableStage',
        ];
        const updates: string[] = [];
        const values: any[] = [];
        let paramIdx = 1;

        for (const key of novelKeys) {
          const dbKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
          if (data.novel[key] !== undefined && data.novel[key] !== null) {
            updates.push(`"${dbKey}" = $${paramIdx++}`);
            values.push(data.novel[key]);
          }
        }

        if (updates.length > 0) {
          values.push(novelId);
          await queryRunner.query(
            `UPDATE plot_novels SET ${updates.join(', ')} WHERE id = $${paramIdx}`,
            values,
          );
        }
      }

      // 2. 删除并重建 chapters
      await queryRunner.query(`DELETE FROM plot_chapters WHERE novel_id = $1`, [novelId]);
      if (data.chapters && data.chapters.length > 0) {
        for (const chapter of data.chapters) {
          const cols = Object.keys(chapter).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          const values = cols.map(k => chapter[k]);
          await queryRunner.query(
            `INSERT INTO plot_chapters (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            values,
          );
        }
      }

      // 3. 删除并重建 bible 数据
      await queryRunner.query(`DELETE FROM plot_characters WHERE novel_id = $1`, [novelId]);
      if (data.bible?.characters) {
        for (const item of data.bible.characters) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_characters (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.query(`DELETE FROM plot_world_settings WHERE novel_id = $1`, [novelId]);
      if (data.bible?.worldSettings) {
        for (const item of data.bible.worldSettings) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_world_settings (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.query(`DELETE FROM plot_locations WHERE novel_id = $1`, [novelId]);
      if (data.bible?.locations) {
        for (const item of data.bible.locations) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_locations (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.query(`DELETE FROM plot_timelines WHERE novel_id = $1`, [novelId]);
      if (data.bible?.timelines) {
        for (const item of data.bible.timelines) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_timelines (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      // 4. 删除并重建 planning 数据
      await queryRunner.query(`DELETE FROM plot_story_nodes WHERE novel_id = $1`, [novelId]);
      if (data.planning?.storyNodes) {
        for (const item of data.planning.storyNodes) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_story_nodes (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.query(`DELETE FROM plot_storylines WHERE novel_id = $1`, [novelId]);
      if (data.planning?.storylines) {
        for (const item of data.planning.storylines) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_storylines (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.query(`DELETE FROM plot_plot_arcs WHERE novel_id = $1`, [novelId]);
      if (data.planning?.plotArcs) {
        for (const item of data.planning.plotArcs) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_plot_arcs (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.query(`DELETE FROM plot_plot_points WHERE novel_id = $1`, [novelId]);
      if (data.planning?.plotPoints) {
        for (const item of data.planning.plotPoints) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_plot_points (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.query(`DELETE FROM plot_foreshadows WHERE novel_id = $1`, [novelId]);
      if (data.planning?.foreshadows) {
        for (const item of data.planning.foreshadows) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_foreshadows (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      // 5. 清理 character_relations（按用户隔离）
      if (data.novel?.userId) {
        await queryRunner.query(
          `DELETE FROM plot_character_relations WHERE user_id = $1`,
          [data.novel.userId],
        );
      }
      if (data.bible?.characterRelations) {
        for (const item of data.bible.characterRelations) {
          const cols = Object.keys(item).filter(k => k !== 'id');
          const placeholders = cols.map((_, i) => `$${i + 1}`);
          await queryRunner.query(
            `INSERT INTO plot_character_relations (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
            cols.map(k => item[k]),
          );
        }
      }

      await queryRunner.commitTransaction();
      this.logger.log(`Snapshot data restored for novel ${novelId}`);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Restore failed for novel ${novelId}: ${err}`);
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 内部创建快照（供 autoCreate 调用）
   */
  private async createSnapshotInternal(
    checkpointId: string,
    novelId: string,
    dto: CreateSnapshotDto,
  ): Promise<Snapshot> {
    const snapshot = this.snapshotRepo.create({
      checkpointId,
      novelId,
      snapshotType: dto.snapshotType || 'manual',
      summary: dto.summary || '',
      contentSnapshot: dto.contentSnapshot || '',
      bibleSnapshot: dto.bibleSnapshot || null,
      planningSnapshot: dto.planningSnapshot || null,
      characterStates: dto.characterStates || null,
      stats: dto.stats || {},
    });

    return this.snapshotRepo.save(snapshot);
  }
}
