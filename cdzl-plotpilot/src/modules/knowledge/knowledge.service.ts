import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Triple } from './entities/triple.entity';
import { ChapterSummary } from './entities/chapter-summary.entity';
import { KnowledgeNote } from './entities/knowledge-note.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateTripleDto, UpdateTripleDto } from './dto/create-triple.dto';
import { CreateChapterSummaryDto, UpdateChapterSummaryDto } from './dto/create-chapter-summary.dto';
import { CreateKnowledgeNoteDto, UpdateKnowledgeNoteDto } from './dto/create-knowledge-note.dto';

@Injectable()
export class KnowledgeService {
  constructor(
    @InjectRepository(Triple) private tripleRepo: Repository<Triple>,
    @InjectRepository(ChapterSummary) private chapterSummaryRepo: Repository<ChapterSummary>,
    @InjectRepository(KnowledgeNote) private noteRepo: Repository<KnowledgeNote>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // Triples
  async findAllTriples(novelId: string, userId: string) {
    return this.tripleRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }
  async findOneTriple(id: string, userId: string) {
    const e = await this.tripleRepo.findOneBy({ id, userId });
    if (!e) throw new NotFoundException('Triple not found');
    return e;
  }
  async createTriple(userId: string, dto: CreateTripleDto) {
    await this.checkNovel(dto.novelId, userId);
    return this.tripleRepo.save(this.tripleRepo.create({ ...dto, userId }));
  }
  async updateTriple(id: string, userId: string, dto: UpdateTripleDto) {
    const e = await this.findOneTriple(id, userId);
    Object.assign(e, dto);
    return this.tripleRepo.save(e);
  }
  async removeTriple(id: string, userId: string) {
    return this.tripleRepo.remove(await this.findOneTriple(id, userId));
  }

  // Chapter Summaries
  async findAllChapterSummaries(novelId: string) {
    return this.chapterSummaryRepo.find({ where: { novelId }, order: { chapterNumber: 'ASC' } });
  }
  async findOneChapterSummary(id: string) {
    const e = await this.chapterSummaryRepo.findOneBy({ id });
    if (!e) throw new NotFoundException('ChapterSummary not found');
    return e;
  }
  async createChapterSummary(dto: CreateChapterSummaryDto) {
    return this.chapterSummaryRepo.save(this.chapterSummaryRepo.create(dto));
  }
  async updateChapterSummary(id: string, dto: UpdateChapterSummaryDto) {
    const e = await this.findOneChapterSummary(id);
    Object.assign(e, dto);
    return this.chapterSummaryRepo.save(e);
  }
  async removeChapterSummary(id: string) {
    return this.chapterSummaryRepo.remove(await this.findOneChapterSummary(id));
  }

  // Knowledge Notes
  async findAllNotes(novelId: string, userId: string) {
    return this.noteRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }
  async findOneNote(id: string, userId: string) {
    const e = await this.noteRepo.findOneBy({ id, userId });
    if (!e) throw new NotFoundException('KnowledgeNote not found');
    return e;
  }
  async createNote(userId: string, dto: CreateKnowledgeNoteDto) {
    await this.checkNovel(dto.novelId, userId);
    return this.noteRepo.save(this.noteRepo.create({ ...dto, userId }));
  }
  async updateNote(id: string, userId: string, dto: UpdateKnowledgeNoteDto) {
    const e = await this.findOneNote(id, userId);
    Object.assign(e, dto);
    return this.noteRepo.save(e);
  }
  async removeNote(id: string, userId: string) {
    return this.noteRepo.remove(await this.findOneNote(id, userId));
  }
}
