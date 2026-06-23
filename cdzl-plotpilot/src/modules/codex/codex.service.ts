import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike, In } from 'typeorm';
import { CodexEntry } from './entities/codex-entry.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateCodexEntryDto, UpdateCodexEntryDto, SearchCodexDto } from './dto/codex-entry.dto';

@Injectable()
export class CodexService {
  constructor(
    @InjectRepository(CodexEntry) private codexRepo: Repository<CodexEntry>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  private async findOneOrFail(userId: string, id: string): Promise<CodexEntry> {
    const entry = await this.codexRepo.findOneBy({ id, userId });
    if (!entry) throw new NotFoundException('Codex entry not found');
    return entry;
  }

  /** Create a new codex entry */
  async create(userId: string, dto: CreateCodexEntryDto): Promise<CodexEntry> {
    await this.checkNovel(dto.novelId);
    const entry = this.codexRepo.create({ ...dto, userId });
    return this.codexRepo.save(entry);
  }

  /** List codex entries, optionally filtered by novelId */
  async findAll(userId: string, novelId?: string): Promise<CodexEntry[]> {
    const where: any = { userId };
    if (novelId) where.novelId = novelId;
    return this.codexRepo.find({ where, order: { priority: 'DESC', createdAt: 'DESC' } });
  }

  /** Get a single codex entry */
  async findOne(userId: string, id: string): Promise<CodexEntry> {
    return this.findOneOrFail(userId, id);
  }

  /** Update a codex entry */
  async update(userId: string, id: string, dto: UpdateCodexEntryDto): Promise<CodexEntry> {
    const entry = await this.findOneOrFail(userId, id);
    Object.assign(entry, dto);
    return this.codexRepo.save(entry);
  }

  /** Delete a codex entry */
  async remove(userId: string, id: string): Promise<void> {
    const entry = await this.findOneOrFail(userId, id);
    await this.codexRepo.remove(entry);
  }

  /** List distinct categories for a novel */
  async getCategories(userId: string, novelId: string): Promise<string[]> {
    const result = await this.codexRepo
      .createQueryBuilder('entry')
      .select('DISTINCT entry.category', 'category')
      .where('entry.novelId = :novelId', { novelId })
      .andWhere('entry.userId = :userId', { userId })
      .andWhere('entry.category IS NOT NULL')
      .getRawMany();
    return result.map(r => r.category);
  }

  /** Search codex entries by query text, type, category, or tags */
  async search(userId: string, dto: SearchCodexDto): Promise<CodexEntry[]> {
    const qb = this.codexRepo.createQueryBuilder('entry')
      .where('entry.novelId = :novelId', { novelId: dto.novelId })
      .andWhere('entry.userId = :userId', { userId });

    if (dto.query) {
      qb.andWhere('(entry.title ILIKE :q OR entry.content ILIKE :q)', { q: `%${dto.query}%` });
    }
    if (dto.entryType) {
      qb.andWhere('entry.entryType = :entryType', { entryType: dto.entryType });
    }
    if (dto.category) {
      qb.andWhere('entry.category = :category', { category: dto.category });
    }
    if (dto.tags && dto.tags.length > 0) {
      qb.andWhere('entry.tags && :tags', { tags: dto.tags });
    }

    return qb.orderBy('entry.priority', 'DESC').addOrderBy('entry.createdAt', 'DESC').getMany();
  }
}
