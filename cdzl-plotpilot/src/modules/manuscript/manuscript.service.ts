import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { ManuscriptIndex } from './entities/manuscript-index.entity';
import { BibleProp } from './entities/bible-prop.entity';
import { ChapterEntityMention } from './entities/chapter-entity-mention.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Character } from '../bible/entities/character.entity';
import { Location } from '../bible/entities/location.entity';
import { CreatePropDto } from './dto/create-prop.dto';
import { UpdatePropDto } from './dto/update-prop.dto';
import { EntityLexiconResponseDto } from './dto/entity-lexicon-response.dto';

interface MentionEntry {
  kind: string;
  id: string;
  label: string;
  start: number;
  end: number;
}

@Injectable()
export class ManuscriptService {
  constructor(
    @InjectRepository(ManuscriptIndex) private manuscriptRepo: Repository<ManuscriptIndex>,
    @InjectRepository(BibleProp) private biblePropRepo: Repository<BibleProp>,
    @InjectRepository(ChapterEntityMention) private mentionRepo: Repository<ChapterEntityMention>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(Character) private characterRepo: Repository<Character>,
    @InjectRepository(Location) private locationRepo: Repository<Location>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ============================================================
  // Entity Lexicon
  // ============================================================

  async getEntityLexicon(userId: string, novelId: string): Promise<EntityLexiconResponseDto> {
    await this.checkNovel(novelId, userId);

    const [characters, locations, props] = await Promise.all([
      this.characterRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }),
      this.locationRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }),
      this.biblePropRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }),
    ]);

    return {
      characters: characters.map((ch) => ({
        id: ch.id,
        name: ch.name,
        aliases: [],
      })),
      locations: locations.map((loc) => ({
        id: loc.id,
        name: loc.name,
        location_type: 'other',
        aliases: [],
      })),
      props: props.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description || '',
        aliases: this.parseAliases(p.aliasesJson),
        holderCharacterId: p.holderCharacterId || undefined,
        firstChapter: p.firstChapter || undefined,
        isKey: p.isKey ?? 0,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
    };
  }

  // ============================================================
  // Chapter Entity Mentions
  // ============================================================

  async getChapterEntityMentions(
    userId: string,
    novelId: string,
    chapterNumber: number,
  ): Promise<ChapterEntityMention[]> {
    await this.checkNovel(novelId, userId);
    return this.mentionRepo.find({
      where: { novelId, chapterNumber, userId },
      order: { entityKind: 'ASC', entityId: 'ASC' },
    });
  }

  async reindexChapterMentions(
    userId: string,
    novelId: string,
    chapterNumber: number,
    content: string,
  ): Promise<ChapterEntityMention[]> {
    await this.checkNovel(novelId, userId);

    // Gather known entities from bible + props
    const [characters, locations, props] = await Promise.all([
      this.characterRepo.find({ where: { novelId, userId } }),
      this.locationRepo.find({ where: { novelId, userId } }),
      this.biblePropRepo.find({ where: { novelId, userId } }),
    ]);

    // Build entity map: key = display label, value = { kind, id }
    const entityMap = new Map<string, { kind: string; id: string }>();

    // Characters
    for (const ch of characters) {
      entityMap.set(ch.name, { kind: 'char', id: ch.id });
      // No aliases on Character entity, skip
    }

    // Locations
    for (const loc of locations) {
      entityMap.set(loc.name, { kind: 'loc', id: loc.id });
    }

    // Props
    for (const prop of props) {
      entityMap.set(prop.name, { kind: 'prop', id: prop.id });
      const aliases = this.parseAliases(prop.aliasesJson);
      for (const alias of aliases) {
        entityMap.set(alias, { kind: 'prop', id: prop.id });
      }
    }

    // Phase 1: Parse explicit [[kind:id|label]] tags
    const explicitMentions: MentionEntry[] = [];
    const explicitRegex = /\[\[(char|loc|faction|prop):([^\]|]+)\|([^\]]+)\]\]/g;
    let match: RegExpExecArray | null;
    while ((match = explicitRegex.exec(content)) !== null) {
      explicitMentions.push({
        kind: match[1],
        id: match[2],
        label: match[3],
        start: match.index,
        end: match.index + match[0].length,
      });
    }

    // Phase 2: Implicit matching — find known entity names in content
    // Build sorted list of entity names (longest first for longest-match-first)
    const implicitEntries = Array.from(entityMap.entries())
      .filter(([name]) => name.length >= 2) // skip very short names
      .sort((a, b) => b[0].length - a[0].length);

    const implicitMentions: MentionEntry[] = [];
    const usedRanges: Array<{ start: number; end: number }> = [
      ...explicitMentions.map((m) => ({ start: m.start, end: m.end })),
    ];

    // For each entity name, find non-overlapping occurrences
    for (const [name, info] of implicitEntries) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'g');
      let m: RegExpExecArray | null;
      while ((m = regex.exec(content)) !== null) {
        const start = m.index;
        const end = m.index + name.length;

        // Check overlap with already-used ranges
        const overlaps = usedRanges.some(
          (r) => start < r.end && end > r.start,
        );
        if (overlaps) continue;

        implicitMentions.push({
          kind: info.kind,
          id: info.id,
          label: name,
          start,
          end,
        });
        usedRanges.push({ start, end });
      }
    }

    // Combine explicit + implicit mentions
    const allMentions = [...explicitMentions, ...implicitMentions];

    // Aggregate mentions by (entityKind, entityId)
    const aggregationMap = new Map<string, { label: string; count: number }>();
    for (const mention of allMentions) {
      const key = `${mention.kind}:${mention.id}`;
      const existing = aggregationMap.get(key);
      if (existing) {
        existing.count += 1;
        // Prefer explicit label over implicit
        if (explicitMentions.includes(mention)) {
          existing.label = mention.label;
        }
      } else {
        aggregationMap.set(key, { label: mention.label, count: 1 });
      }
    }

    // Atomic replace: DELETE then INSERT
    await this.mentionRepo.delete({ novelId, chapterNumber, userId });

    const mentionEntities: Partial<ChapterEntityMention>[] = [];
    for (const [key, agg] of aggregationMap) {
      const [kind, id] = key.split(':');
      mentionEntities.push({
        novelId,
        chapterNumber,
        userId,
        entityKind: kind,
        entityId: id,
        displayLabel: agg.label,
        mentionCount: agg.count,
      });
    }

    if (mentionEntities.length > 0) {
      const created = this.mentionRepo.create(
        mentionEntities as Array<Partial<ChapterEntityMention>>,
      );
      return this.mentionRepo.save(created);
    }

    return [];
  }

  // ============================================================
  // Bible Props CRUD
  // ============================================================

  async findAllProps(userId: string, novelId: string): Promise<BibleProp[]> {
    await this.checkNovel(novelId, userId);
    return this.biblePropRepo.find({
      where: { novelId, userId },
      order: { createdAt: 'DESC' },
    });
  }

  async findOneProp(userId: string, novelId: string, propId: string): Promise<BibleProp> {
    await this.checkNovel(novelId, userId);
    const prop = await this.biblePropRepo.findOneBy({ id: propId, novelId, userId });
    if (!prop) throw new NotFoundException('Prop not found');
    return prop;
  }

  async createProp(userId: string, dto: CreatePropDto): Promise<BibleProp> {
    await this.checkNovel(dto.novelId, userId);

    // Generate UUID manually since we use PrimaryColumn('text')
    const id = crypto.randomUUID ? crypto.randomUUID() : this.generateUUID();

    const prop = this.biblePropRepo.create({
      id,
      novelId: dto.novelId,
      userId,
      name: dto.name,
      description: dto.description || null,
      aliasesJson: JSON.stringify(dto.aliases || []),
      holderCharacterId: dto.holderCharacterId || null,
      firstChapter: dto.firstChapter || null,
      isKey: dto.isKey ?? 0,
    });

    return this.biblePropRepo.save(prop);
  }

  async updateProp(userId: string, novelId: string, propId: string, dto: UpdatePropDto): Promise<BibleProp> {
    const prop = await this.findOneProp(userId, novelId, propId);

    if (dto.name !== undefined) prop.name = dto.name;
    if (dto.description !== undefined) prop.description = dto.description;
    if (dto.aliases !== undefined) prop.aliasesJson = JSON.stringify(dto.aliases);
    if (dto.holderCharacterId !== undefined) prop.holderCharacterId = dto.holderCharacterId;
    if (dto.firstChapter !== undefined) prop.firstChapter = dto.firstChapter;
    if (dto.isKey !== undefined) prop.isKey = dto.isKey;

    return this.biblePropRepo.save(prop);
  }

  async deleteProp(userId: string, novelId: string, propId: string): Promise<void> {
    const prop = await this.findOneProp(userId, novelId, propId);
    await this.biblePropRepo.remove(prop);
  }

  // ============================================================
  // Legacy manuscript index methods (preserved for backward compat)
  // ============================================================

  /** Index a single chapter — extract entity mentions from content */
  async indexChapter(userId: string, novelId: string, chapterId: string): Promise<ManuscriptIndex[]> {
    await this.checkNovel(novelId, userId);
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId });
    if (!chapter) throw new NotFoundException('Chapter not found');

    // Remove old entries for this chapter
    await this.manuscriptRepo.delete({ chapterId, userId });

    const content = chapter.content || '';
    if (!content.trim()) return [];

    // Get known entities from bible
    const characters = await this.characterRepo.find({ where: { novelId, userId } });
    const locations = await this.locationRepo.find({ where: { novelId, userId } });

    const entries: Partial<ManuscriptIndex>[] = [];

    // Extract character mentions
    for (const ch of characters) {
      const mentions = this.findMentions(content, ch.name);
      for (const m of mentions) {
        entries.push({
          novelId,
          userId,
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
          userId,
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
        userId,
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
  async findAll(userId: string, novelId: string): Promise<ManuscriptIndex[]> {
    return this.manuscriptRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }

  /** Search manuscript entries */
  async search(userId: string, novelId: string, query: string, entryType?: string): Promise<ManuscriptIndex[]> {
    const qb = this.manuscriptRepo.createQueryBuilder('m')
      .where('m.novelId = :novelId', { novelId })
      .andWhere('m.userId = :userId', { userId })
      .andWhere('(m.entityName ILIKE :q OR m.contentSnippet ILIKE :q)', { q: `%${query}%` });

    if (entryType) {
      qb.andWhere('m.entryType = :entryType', { entryType });
    }

    return qb.orderBy('m.createdAt', 'DESC').getMany();
  }

  /** Get all mentions of a specific entity */
  async getEntityMentions(userId: string, entityType: string, entityId: string): Promise<ManuscriptIndex[]> {
    return this.manuscriptRepo.find({
      where: { entityType, entityId, userId },
      order: { createdAt: 'ASC' },
    });
  }

  /** Get all entries for a chapter */
  async getChapterEntries(userId: string, chapterId: string): Promise<ManuscriptIndex[]> {
    return this.manuscriptRepo.find({
      where: { chapterId, userId },
      order: { positionStart: 'ASC' },
    });
  }

  /** Reindex all chapters in a novel */
  async reindexNovel(userId: string, novelId: string): Promise<{ indexed: number; chapters: number }> {
    await this.checkNovel(novelId, userId);
    const chapters = await this.chapterRepo.find({ where: { novelId }, order: { number: 'ASC' } });

    // Clear all existing index entries for this novel
    await this.manuscriptRepo.delete({ novelId, userId });

    let totalIndexed = 0;
    for (const chapter of chapters) {
      const entries = await this.indexChapter(userId, novelId, chapter.id);
      totalIndexed += entries.length;
    }

    return { indexed: totalIndexed, chapters: chapters.length };
  }

  // ============================================================
  // Helpers
  // ============================================================

  private parseAliases(aliasesJson: string): string[] {
    try {
      const parsed = JSON.parse(aliasesJson || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private generateUUID(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}
