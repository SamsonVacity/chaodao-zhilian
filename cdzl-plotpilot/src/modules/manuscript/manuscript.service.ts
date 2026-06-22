import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike } from 'typeorm';
import { ManuscriptIndex } from './entities/manuscript-index.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Character } from '../bible/entities/character.entity';
import { Location } from '../bible/entities/location.entity';

@Injectable()
export class ManuscriptService {
  constructor(
    @InjectRepository(ManuscriptIndex) private manuscriptRepo: Repository<ManuscriptIndex>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(Character) private characterRepo: Repository<Character>,
    @InjectRepository(Location) private locationRepo: Repository<Location>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  /** Index a single chapter — extract entity mentions from content */
  async indexChapter(novelId: string, chapterId: string): Promise<ManuscriptIndex[]> {
    await this.checkNovel(novelId);
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId });
    if (!chapter) throw new NotFoundException('Chapter not found');

    // Remove old entries for this chapter
    await this.manuscriptRepo.delete({ chapterId });

    const content = chapter.content || '';
    if (!content.trim()) return [];

    // Get known entities from bible
    const characters = await this.characterRepo.find({ where: { novelId } });
    const locations = await this.locationRepo.find({ where: { novelId } });

    const entries: Partial<ManuscriptIndex>[] = [];

    // Extract character mentions
    for (const ch of characters) {
      const mentions = this.findMentions(content, ch.name);
      for (const m of mentions) {
        entries.push({
          novelId,
          chapterId,
          entryType: 'character_mention',
          entityType: 'character',
          entityId: ch.id,
          entityName: ch.name,
          contentSnippet: m.snippet,
          positionStart: m.start,
          positionEnd: m.end,
          metadata: { role: ch.role },
        });
      }
    }

    // Extract location mentions
    for (const loc of locations) {
      const mentions = this.findMentions(content, loc.name);
      for (const m of mentions) {
        entries.push({
          novelId,
          chapterId,
          entryType: 'location_mention',
          entityType: 'location',
          entityId: loc.id,
          entityName: loc.name,
          contentSnippet: m.snippet,
          positionStart: m.start,
          positionEnd: m.end,
          metadata: {},
        });
      }
    }

    // Extract quotes (text within 「」 or "" )
    const quoteRegex = /[「『""]([^」』""]+)[」』""]/g;
    let quoteMatch: RegExpExecArray | null;
    while ((quoteMatch = quoteRegex.exec(content)) !== null) {
      entries.push({
        novelId,
        chapterId,
        entryType: 'quote',
        entityName: '引用',
        contentSnippet: quoteMatch[1],
        positionStart: quoteMatch.index,
        positionEnd: quoteMatch.index + quoteMatch[0].length,
        metadata: {},
      });
    }

    // Save all entries
    if (entries.length > 0) {
      const created = this.manuscriptRepo.create(entries as Array<Partial<ManuscriptIndex>>);
      return this.manuscriptRepo.save(created);
    }
    return [];
  }

  /** Find all occurrences of a name in text */
  private findMentions(content: string, name: string): Array<{ start: number; end: number; snippet: string }> {
    const results: Array<{ start: number; end: number; snippet: string }> = [];
    if (!name || name.length < 1) return results;

    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const start = Math.max(0, match.index - 20);
      const end = Math.min(content.length, match.index + name.length + 20);
      results.push({
        start: match.index,
        end: match.index + name.length,
        snippet: content.substring(start, end),
      });
    }
    return results;
  }

  /** List all indexed entries for a novel */
  async findAll(novelId: string): Promise<ManuscriptIndex[]> {
    return this.manuscriptRepo.find({ where: { novelId }, order: { createdAt: 'DESC' } });
  }

  /** Search manuscript entries */
  async search(novelId: string, query: string, entryType?: string): Promise<ManuscriptIndex[]> {
    const qb = this.manuscriptRepo.createQueryBuilder('m')
      .where('m.novelId = :novelId', { novelId })
      .andWhere('(m.entityName ILIKE :q OR m.contentSnippet ILIKE :q)', { q: `%${query}%` });

    if (entryType) {
      qb.andWhere('m.entryType = :entryType', { entryType });
    }

    return qb.orderBy('m.createdAt', 'DESC').getMany();
  }

  /** Get all mentions of a specific entity */
  async getEntityMentions(entityType: string, entityId: string): Promise<ManuscriptIndex[]> {
    return this.manuscriptRepo.find({
      where: { entityType, entityId },
      order: { createdAt: 'ASC' },
    });
  }

  /** Get all entries for a chapter */
  async getChapterEntries(chapterId: string): Promise<ManuscriptIndex[]> {
    return this.manuscriptRepo.find({
      where: { chapterId },
      order: { positionStart: 'ASC' },
    });
  }

  /** Reindex all chapters in a novel */
  async reindexNovel(novelId: string): Promise<{ indexed: number; chapters: number }> {
    await this.checkNovel(novelId);
    const chapters = await this.chapterRepo.find({ where: { novelId }, order: { number: 'ASC' } });

    // Clear all existing index entries for this novel
    await this.manuscriptRepo.delete({ novelId });

    let totalIndexed = 0;
    for (const chapter of chapters) {
      const entries = await this.indexChapter(novelId, chapter.id);
      totalIndexed += entries.length;
    }

    return { indexed: totalIndexed, chapters: chapters.length };
  }
}
