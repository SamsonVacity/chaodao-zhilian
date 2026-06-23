import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChronicleEvent } from './entities/chronicle-event.entity';
import { ChronicleSnapshot } from './entities/chronicle-snapshot.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateEventDto, UpdateEventDto } from './dto/create-event.dto';
import { CreateSnapshotDto, UpdateSnapshotDto } from './dto/create-snapshot.dto';

@Injectable()
export class ChroniclesService {
  constructor(
    @InjectRepository(ChronicleEvent) private eventRepo: Repository<ChronicleEvent>,
    @InjectRepository(ChronicleSnapshot) private snapshotRepo: Repository<ChronicleSnapshot>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ── Chronicle Events ──

  async findAllEvents(novelId: string, userId: string, filters?: { chapterNumber?: number; eventType?: string }) {
    await this.checkNovel(novelId, userId);
    const where: any = { novelId };
    if (filters?.chapterNumber !== undefined) where.chapterNumber = filters.chapterNumber;
    if (filters?.eventType) where.eventType = filters.eventType;
    return this.eventRepo.find({ where, order: { createdAt: 'DESC' } });
  }

  async findOneEvent(eventId: string, userId: string) {
    const e = await this.eventRepo.findOne({ where: { id: eventId }, relations: ['novel'] });
    if (!e) throw new NotFoundException('ChronicleEvent not found');
    if (e.novel && e.novel.userId !== userId) throw new NotFoundException('ChronicleEvent not found');
    return e;
  }

  async createEvent(userId: string, dto: CreateEventDto) {
    await this.checkNovel(dto.novelId, userId);
    return this.eventRepo.save(this.eventRepo.create(dto));
  }

  async updateEvent(eventId: string, userId: string, dto: UpdateEventDto) {
    const e = await this.findOneEvent(eventId, userId);
    Object.assign(e, dto);
    return this.eventRepo.save(e);
  }

  async removeEvent(eventId: string, userId: string) {
    return this.eventRepo.remove(await this.findOneEvent(eventId, userId));
  }

  // ── Timeline (Dual-Helix) ──

  async getTimeline(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);

    const events = await this.eventRepo.find({
      where: { novelId },
      order: { chapterNumber: 'ASC', createdAt: 'ASC' },
    });

    // Build dual-helix: plot/world events (helix A) and character events (helix B)
    const helixA = events.filter(e => e.eventType === 'plot' || e.eventType === 'world');
    const helixB = events.filter(e => e.eventType === 'character');
    const snapshots = events.filter(e => e.eventType === 'snapshot');

    return {
      novelId,
      totalEvents: events.length,
      helixA: { label: 'Plot & World', events: helixA },
      helixB: { label: 'Characters', events: helixB },
      snapshots,
      chapters: this.buildChapterIndex(events),
    };
  }

  private buildChapterIndex(events: ChronicleEvent[]): Record<number, ChronicleEvent[]> {
    const index: Record<number, ChronicleEvent[]> = {};
    for (const e of events) {
      if (e.chapterNumber != null) {
        if (!index[e.chapterNumber]) index[e.chapterNumber] = [];
        index[e.chapterNumber].push(e);
      }
    }
    return index;
  }

  // ── Chronicle Snapshots ──

  async findAllSnapshots(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);
    return this.snapshotRepo.find({ where: { novelId }, order: { createdAt: 'DESC' } });
  }

  async createSnapshot(userId: string, dto: CreateSnapshotDto) {
    await this.checkNovel(dto.novelId, userId);
    return this.snapshotRepo.save(this.snapshotRepo.create(dto));
  }
}
