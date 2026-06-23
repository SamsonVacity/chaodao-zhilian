import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { UnifiedSnapshot } from './entities/unified-snapshot.entity';
import { CreateUnifiedSnapshotDto } from './dto/create-snapshot.dto';

@Injectable()
export class SnapshotService {
  private readonly logger = new Logger(SnapshotService.name);

  constructor(
    @InjectRepository(UnifiedSnapshot) private snapshotRepo: Repository<UnifiedSnapshot>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  async listSnapshots(userId: string, novelId: string) {
    return this.snapshotRepo.find({
      where: { userId, novelId },
      order: { createdAt: 'DESC' },
    });
  }

  async getSnapshot(userId: string, novelId: string, snapshotId: string) {
    const snap = await this.snapshotRepo.findOneBy({ id: snapshotId, userId, novelId });
    if (!snap) throw new NotFoundException('Snapshot not found');
    return snap;
  }

  async createSnapshot(userId: string, dto: CreateUnifiedSnapshotDto) {
    await this.checkNovel(dto.novelId);
    const entity = this.snapshotRepo.create({
      novelId: dto.novelId,
      userId,
      triggerType: dto.triggerType,
      name: dto.name,
      description: dto.description,
      storyState: dto.storyState || {},
      characterMasks: dto.characterMasks || {},
      emotionLedger: dto.emotionLedger || {},
      activeForeshadows: dto.activeForeshadows || [],
      outline: dto.outline || '',
      recentChaptersSummary: dto.recentSummary || '',
    });
    return this.snapshotRepo.save(entity);
  }

  async rollbackToSnapshot(userId: string, novelId: string, snapshotId: string) {
    const snap = await this.getSnapshot(userId, novelId, snapshotId);
    // Rollback logic: restore chapter pointers
    const deletedChapters = snap.chapterPointers;
    return {
      deletedChapterIds: deletedChapters,
      deletedCount: deletedChapters.length,
      hasEngineState: !!snap.storyState && Object.keys(snap.storyState).length > 0,
    };
  }

  async deleteSnapshot(userId: string, novelId: string, snapshotId: string) {
    const snap = await this.getSnapshot(userId, novelId, snapshotId);
    await this.snapshotRepo.remove(snap);
    return { message: 'Snapshot deleted' };
  }
}
