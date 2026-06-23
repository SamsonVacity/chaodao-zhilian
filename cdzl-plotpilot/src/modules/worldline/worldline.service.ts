import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { NovelCheckpoint } from './entities/novel-checkpoint.entity';
import { NovelBranch } from './entities/novel-branch.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateCheckpointDto } from './dto/create-checkpoint.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { CheckoutDto } from './dto/checkout.dto';
import { MergeDto } from './dto/merge.dto';
import { HardResetDto } from './dto/hard-reset.dto';

@Injectable()
export class WorldlineService {
  private readonly logger = new Logger(WorldlineService.name);

  constructor(
    @InjectRepository(NovelCheckpoint)
    private readonly checkpointRepo: Repository<NovelCheckpoint>,
    @InjectRepository(NovelBranch)
    private readonly branchRepo: Repository<NovelBranch>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  // ========================================================================
  // 私有工具方法
  // ========================================================================

  private async checkNovel(novelId: string, userId: string): Promise<Novel> {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  private async checkCheckpoint(checkpointId: string, novelId: string): Promise<NovelCheckpoint> {
    const checkpoint = await this.checkpointRepo.findOneBy({
      id: checkpointId,
      novelId,
      isActive: 1,
    });
    if (!checkpoint) throw new NotFoundException('Checkpoint not found or inactive');
    return checkpoint;
  }

  private async checkBranch(branchId: string, novelId: string): Promise<NovelBranch> {
    const branch = await this.branchRepo.findOneBy({ id: branchId, novelId });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  /**
   * 获取或创建默认 main 分支
   */
  private async ensureMainBranch(novelId: string): Promise<NovelBranch> {
    let mainBranch = await this.branchRepo.findOneBy({
      novelId,
      name: 'main',
    });

    if (!mainBranch) {
      // 创建初始 checkpoint
      const initialCheckpoint = this.checkpointRepo.create({
        novelId,
        branchName: 'main',
        triggerType: 'AUTO',
        name: 'Initial checkpoint',
        description: 'Auto-created on worldline init',
        chapterPointers: '[]',
        storyState: '{}',
        characterMasks: '{}',
        emotionLedger: '{}',
        activeForeshadows: '[]',
        outline: '',
        recentSummary: '',
        bibleState: '{}',
        foreshadowState: '{}',
      });
      const savedCheckpoint = await this.checkpointRepo.save(initialCheckpoint);

      mainBranch = this.branchRepo.create({
        novelId,
        name: 'main',
        headId: savedCheckpoint.id,
        isDefault: 1,
      });
      await this.branchRepo.save(mainBranch);
    }

    return mainBranch;
  }

  // ========================================================================
  // Graph 世界线 DAG
  // ========================================================================

  async getGraph(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);

    // 确保 main 分支存在
    await this.ensureMainBranch(novelId);

    // 获取所有活跃 checkpoint
    const checkpoints = await this.checkpointRepo.find({
      where: { novelId, isActive: 1 },
      order: { createdAt: 'ASC' },
    });

    // 获取所有分支
    const branches = await this.branchRepo.find({
      where: { novelId },
      order: { createdAt: 'ASC' },
    });

    // 构建节点
    const nodes = checkpoints.map((cp) => ({
      id: cp.id,
      name: cp.name,
      trigger_type: cp.triggerType,
      branch_name: cp.branchName,
      created_at: cp.createdAt instanceof Date ? cp.createdAt.toISOString() : cp.createdAt,
      anchor_chapter: cp.anchorChapter,
      world_slice: cp.storyState ? JSON.parse(cp.storyState) : null,
      rollback_slice: cp.chapterPointers ? JSON.parse(cp.chapterPointers) : null,
    }));

    // 构建边
    const edges = checkpoints
      .filter((cp) => cp.parentId)
      .map((cp) => ({
        from: cp.parentId,
        to: cp.id,
        kind: cp.triggerType === 'MERGE' ? 'merge' : 'linear',
      }));

    // 获取当前 HEAD
    const mainBranch = branches.find((b) => b.isDefault === 1);
    const headId = mainBranch ? mainBranch.headId : null;

    return {
      nodes,
      edges,
      branches: branches.map((b) => ({
        id: b.id,
        name: b.name,
        head_id: b.headId,
        is_default: b.isDefault,
        storyline_id: b.storylineId,
      })),
      head_id: headId,
    };
  }

  // ========================================================================
  // Checkpoints CRUD
  // ========================================================================

  async listCheckpoints(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);
    return this.checkpointRepo.find({
      where: { novelId, isActive: 1 },
      order: { createdAt: 'DESC' },
    });
  }

  async getCheckpoint(novelId: string, checkpointId: string, userId: string) {
    await this.checkNovel(novelId, userId);
    return this.checkCheckpoint(checkpointId, novelId);
  }

  async createCheckpoint(novelId: string, userId: string, dto: CreateCheckpointDto) {
    await this.checkNovel(novelId, userId);

    // 确定分支名称
    const branchName = dto.branchName || 'main';

    // 获取父 checkpoint（如果提供）
    if (dto.parentId) {
      await this.checkCheckpoint(dto.parentId, novelId);
    }

    const checkpoint = this.checkpointRepo.create({
      novelId,
      parentId: dto.parentId || null,
      branchName,
      triggerType: dto.triggerType,
      name: dto.name,
      description: dto.description || '',
      chapterPointers: dto.chapterPointers || '[]',
      anchorChapter: dto.anchorChapter || null,
      storyState: dto.storyState || '{}',
      characterMasks: dto.characterMasks || '{}',
      emotionLedger: dto.emotionLedger || '{}',
      activeForeshadows: dto.activeForeshadows || '[]',
      outline: dto.outline || '',
      recentSummary: dto.recentSummary || '',
      bibleState: dto.bibleState || '{}',
      foreshadowState: dto.foreshadowState || '{}',
    });

    const saved = await this.checkpointRepo.save(checkpoint);

    // 更新对应分支的 head
    const branch = await this.branchRepo.findOneBy({ novelId, name: branchName });
    if (branch) {
      branch.headId = saved.id;
      await this.branchRepo.save(branch);
    }

    this.logger.log(
      `Checkpoint "${saved.name}" created for novel ${novelId} on branch "${branchName}"`,
    );

    return saved;
  }

  // ========================================================================
  // Branch 操作
  // ========================================================================

  async createBranch(novelId: string, userId: string, dto: CreateBranchDto) {
    await this.checkNovel(novelId, userId);

    // 检查 head checkpoint 存在
    await this.checkCheckpoint(dto.headId, novelId);

    // 检查分支名唯一
    const existing = await this.branchRepo.findOneBy({
      novelId,
      name: dto.name,
    });
    if (existing) {
      throw new BadRequestException(`Branch "${dto.name}" already exists`);
    }

    const branch = this.branchRepo.create({
      novelId,
      name: dto.name,
      headId: dto.headId,
      storylineId: dto.storylineId || null,
      isDefault: 0,
    });

    const saved = await this.branchRepo.save(branch);

    // 在新分支上创建分支点 checkpoint
    const branchCheckpoint = this.checkpointRepo.create({
      novelId,
      parentId: dto.headId,
      branchName: dto.name,
      triggerType: 'MANUAL',
      name: `Branch: ${dto.name}`,
      description: `Branch created from checkpoint ${dto.headId}`,
      chapterPointers: '[]',
      storyState: '{}',
      characterMasks: '{}',
      emotionLedger: '{}',
      activeForeshadows: '[]',
      outline: '',
      recentSummary: '',
      bibleState: '{}',
      foreshadowState: '{}',
    });
    await this.checkpointRepo.save(branchCheckpoint);

    this.logger.log(`Branch "${dto.name}" created for novel ${novelId}`);

    return saved;
  }

  // ========================================================================
  // Checkout 操作
  // ========================================================================

  async checkout(novelId: string, userId: string, dto: CheckoutDto) {
    await this.checkNovel(novelId, userId);

    // 检查目标 checkpoint
    const checkpoint = await this.checkCheckpoint(dto.checkpointId, novelId);

    // 找到或创建对应分支
    let branch = await this.branchRepo.findOneBy({
      novelId,
      name: checkpoint.branchName,
    });

    if (!branch) {
      branch = this.branchRepo.create({
        novelId,
        name: checkpoint.branchName,
        headId: dto.checkpointId,
        isDefault: 0,
      });
    } else {
      branch.headId = dto.checkpointId;
    }

    await this.branchRepo.save(branch);

    // 创建 checkout checkpoint 记录
    const checkoutCheckpoint = this.checkpointRepo.create({
      novelId,
      parentId: dto.checkpointId,
      branchName: checkpoint.branchName,
      triggerType: 'MANUAL',
      name: `Checkout to ${checkpoint.name}`,
      description: `HEAD moved to checkpoint ${dto.checkpointId}`,
      chapterPointers: checkpoint.chapterPointers,
      storyState: checkpoint.storyState,
      characterMasks: checkpoint.characterMasks,
      emotionLedger: checkpoint.emotionLedger,
      activeForeshadows: checkpoint.activeForeshadows,
      outline: checkpoint.outline,
      recentSummary: checkpoint.recentSummary,
      bibleState: checkpoint.bibleState,
      foreshadowState: checkpoint.foreshadowState,
    });
    await this.checkpointRepo.save(checkoutCheckpoint);

    this.logger.log(
      `Checked out to checkpoint ${dto.checkpointId} for novel ${novelId}`,
    );

    return {
      message: 'Checkout successful',
      branch: {
        id: branch.id,
        name: branch.name,
        head_id: branch.headId,
        is_default: branch.isDefault,
      },
      checkpoint: {
        id: checkoutCheckpoint.id,
        name: checkoutCheckpoint.name,
      },
    };
  }

  // ========================================================================
  // Merge 操作
  // ========================================================================

  async merge(novelId: string, userId: string, dto: MergeDto) {
    await this.checkNovel(novelId, userId);

    const fromBranch = await this.checkBranch(dto.fromBranchId, novelId);
    const intoBranch = await this.checkBranch(dto.intoBranchId, novelId);

    if (fromBranch.id === intoBranch.id) {
      throw new BadRequestException('Cannot merge a branch into itself');
    }

    // 获取源分支 HEAD checkpoint
    const fromCheckpoint = await this.checkCheckpoint(fromBranch.headId, novelId);

    // 获取目标分支 HEAD checkpoint
    const intoCheckpoint = await this.checkCheckpoint(intoBranch.headId, novelId);

    // 合并 story_state（深度合并）
    let fromState: Record<string, any> = {};
    let intoState: Record<string, any> = {};
    try {
      fromState = JSON.parse(fromCheckpoint.storyState);
    } catch {}
    try {
      intoState = JSON.parse(intoCheckpoint.storyState);
    } catch {}

    const mergedState = this.deepMerge(intoState, fromState);

    // 合并 chapter_pointers
    let fromChapters: string[] = [];
    let intoChapters: string[] = [];
    try {
      fromChapters = JSON.parse(fromCheckpoint.chapterPointers);
    } catch {}
    try {
      intoChapters = JSON.parse(intoCheckpoint.chapterPointers);
    } catch {}
    const mergedChapters = [...new Set([...intoChapters, ...fromChapters])];

    // 创建 MERGE 类型的 checkpoint
    const mergeCheckpoint = this.checkpointRepo.create({
      novelId,
      parentId: intoCheckpoint.id,
      branchName: intoBranch.name,
      triggerType: 'MERGE',
      name: dto.message || `Merge ${fromBranch.name} into ${intoBranch.name}`,
      description: `Merge from branch "${fromBranch.name}" (checkpoint ${fromCheckpoint.id}) into "${intoBranch.name}" (checkpoint ${intoCheckpoint.id}) with strategy "${dto.strategy || 'default'}"`,
      chapterPointers: JSON.stringify(mergedChapters),
      storyState: JSON.stringify(mergedState),
      characterMasks: fromCheckpoint.characterMasks,
      emotionLedger: fromCheckpoint.emotionLedger,
      activeForeshadows: fromCheckpoint.activeForeshadows,
      outline: fromCheckpoint.outline || intoCheckpoint.outline,
      recentSummary: fromCheckpoint.recentSummary || intoCheckpoint.recentSummary,
      bibleState: fromCheckpoint.bibleState,
      foreshadowState: fromCheckpoint.foreshadowState,
    });

    const saved = await this.checkpointRepo.save(mergeCheckpoint);

    // 更新目标分支 HEAD
    intoBranch.headId = saved.id;
    await this.branchRepo.save(intoBranch);

    this.logger.log(
      `Merged branch "${fromBranch.name}" into "${intoBranch.name}" for novel ${novelId}`,
    );

    return {
      message: 'Merge successful',
      branch: {
        id: intoBranch.id,
        name: intoBranch.name,
        head_id: intoBranch.headId,
      },
      merge_checkpoint: {
        id: saved.id,
        name: saved.name,
      },
    };
  }

  // ========================================================================
  // Hard Reset 操作
  // ========================================================================

  async hardReset(novelId: string, userId: string, dto: HardResetDto) {
    await this.checkNovel(novelId, userId);

    // 检查目标 checkpoint
    const targetCheckpoint = await this.checkCheckpoint(dto.checkpointId, novelId);

    // 标记所有晚于目标 checkpoint 的活跃 checkpoint 为 inactive
    await this.checkpointRepo
      .createQueryBuilder()
      .update(NovelCheckpoint)
      .set({ isActive: 0 })
      .where('novel_id = :novelId', { novelId })
      .andWhere('is_active = 1')
      .andWhere('created_at > :targetTime', {
        targetTime: targetCheckpoint.createdAt,
      })
      .execute();

    // 更新对应分支 HEAD
    const branch = await this.branchRepo.findOneBy({
      novelId,
      name: targetCheckpoint.branchName,
    });
    if (branch) {
      branch.headId = dto.checkpointId;
      await this.branchRepo.save(branch);
    }

    // 创建 hard-reset 恢复 checkpoint
    const resetCheckpoint = this.checkpointRepo.create({
      novelId,
      parentId: dto.checkpointId,
      branchName: targetCheckpoint.branchName,
      triggerType: 'PRE_RESET',
      name: `Hard reset to ${targetCheckpoint.name}`,
      description: `Hard reset: all checkpoints after ${dto.checkpointId} deactivated`,
      chapterPointers: targetCheckpoint.chapterPointers,
      storyState: targetCheckpoint.storyState,
      characterMasks: targetCheckpoint.characterMasks,
      emotionLedger: targetCheckpoint.emotionLedger,
      activeForeshadows: targetCheckpoint.activeForeshadows,
      outline: targetCheckpoint.outline,
      recentSummary: targetCheckpoint.recentSummary,
      bibleState: targetCheckpoint.bibleState,
      foreshadowState: targetCheckpoint.foreshadowState,
    });
    await this.checkpointRepo.save(resetCheckpoint);

    this.logger.log(
      `Hard reset to checkpoint ${dto.checkpointId} for novel ${novelId}`,
    );

    return {
      message: 'Hard reset successful',
      target_checkpoint: {
        id: targetCheckpoint.id,
        name: targetCheckpoint.name,
      },
      reset_checkpoint: {
        id: resetCheckpoint.id,
        name: resetCheckpoint.name,
      },
    };
  }

  // ========================================================================
  // 工具方法
  // ========================================================================

  /**
   * 深度合并两个对象，to 覆盖 from
   */
  private deepMerge(
    base: Record<string, any>,
    overlay: Record<string, any>,
  ): Record<string, any> {
    const result = { ...base };

    for (const key of Object.keys(overlay)) {
      if (
        overlay[key] &&
        typeof overlay[key] === 'object' &&
        !Array.isArray(overlay[key]) &&
        base[key] &&
        typeof base[key] === 'object' &&
        !Array.isArray(base[key])
      ) {
        result[key] = this.deepMerge(base[key], overlay[key]);
      } else if (Array.isArray(overlay[key]) && Array.isArray(base[key])) {
        result[key] = [...new Set([...base[key], ...overlay[key]])];
      } else {
        result[key] = overlay[key];
      }
    }

    return result;
  }
}
