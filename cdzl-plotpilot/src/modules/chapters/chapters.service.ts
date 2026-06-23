import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from './entities/chapter.entity';
import { ChapterDraft } from './entities/chapter-draft.entity';
import { ChapterMicroBeat } from './entities/chapter-micro-beat.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateChapterDto } from './dto/create-chapter.dto';
import { UpdateChapterDto } from './dto/update-chapter.dto';
import { EnsureChapterDto } from './dto/ensure-chapter.dto';
import { MicroBeatsDto } from './dto/micro-beats.dto';
import { HintDto } from './dto/hint.dto';
import { SaveDraftDto } from './dto/save-draft.dto';

@Injectable()
export class ChaptersService {
  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepository: Repository<Chapter>,
    @InjectRepository(Novel)
    private readonly novelRepository: Repository<Novel>,
    @InjectRepository(ChapterDraft)
    private readonly draftRepository: Repository<ChapterDraft>,
    @InjectRepository(ChapterMicroBeat)
    private readonly microBeatRepository: Repository<ChapterMicroBeat>,
  ) {}

  private async validateNovelOwnership(
    novelId: string,
    userId: string,
  ): Promise<Novel> {
    const novel = await this.novelRepository.findOne({
      where: { id: novelId, userId },
    });

    if (!novel) {
      throw new NotFoundException(
        `Novel with id ${novelId} not found`,
      );
    }

    return novel;
  }

  async findByNovel(novelId: string, userId: string): Promise<Chapter[]> {
    await this.validateNovelOwnership(novelId, userId);

    return this.chapterRepository.find({
      where: { novelId },
      order: { number: 'ASC' },
    });
  }

  async findOneByNovel(
    novelId: string,
    id: string,
    userId: string,
  ): Promise<Chapter> {
    await this.validateNovelOwnership(novelId, userId);

    const chapter = await this.chapterRepository.findOne({
      where: { id, novelId },
    });

    if (!chapter) {
      throw new NotFoundException(`Chapter with id ${id} not found`);
    }

    return chapter;
  }

  async findOneByNumber(
    novelId: string,
    chapterNumber: number,
    userId: string,
  ): Promise<Chapter> {
    await this.validateNovelOwnership(novelId, userId);

    const chapter = await this.chapterRepository.findOne({
      where: { novelId, number: chapterNumber },
    });

    if (!chapter) {
      throw new NotFoundException(
        `Chapter number ${chapterNumber} not found in novel ${novelId}`,
      );
    }

    return chapter;
  }

  async create(
    novelId: string,
    dto: CreateChapterDto,
    userId: string,
  ): Promise<Chapter> {
    await this.validateNovelOwnership(novelId, userId);

    const chapter = this.chapterRepository.create({
      ...dto,
      novelId,
    });

    return this.chapterRepository.save(chapter);
  }

  async update(
    novelId: string,
    id: string,
    dto: UpdateChapterDto,
    userId: string,
  ): Promise<Chapter> {
    const chapter = await this.findOneByNovel(novelId, id, userId);

    Object.assign(chapter, dto);
    return this.chapterRepository.save(chapter);
  }

  async remove(
    novelId: string,
    id: string,
    userId: string,
  ): Promise<void> {
    const chapter = await this.findOneByNovel(novelId, id, userId);

    await this.chapterRepository.remove(chapter);
  }

  // ======================== Raw Text ========================

  async getRawText(
    novelId: string,
    chapterNumber: number,
    userId: string,
  ): Promise<{ content: string }> {
    const chapter = await this.findOneByNumber(novelId, chapterNumber, userId);
    return { content: chapter.content ?? '' };
  }

  // ======================== Ensure Chapter ========================

  async ensureChapter(
    novelId: string,
    chapterNumber: number,
    dto: EnsureChapterDto,
    userId: string,
  ): Promise<Chapter> {
    await this.validateNovelOwnership(novelId, userId);

    const existing = await this.chapterRepository.findOne({
      where: { novelId, number: chapterNumber },
    });

    if (existing) {
      return existing;
    }

    const chapter = this.chapterRepository.create({
      novelId,
      number: chapterNumber,
      title: dto.title || `Chapter ${chapterNumber}`,
      content: dto.content ?? '',
    });

    return this.chapterRepository.save(chapter);
  }

  // ======================== Micro Beats ========================

  async upsertMicroBeats(
    novelId: string,
    chapterNumber: number,
    dto: MicroBeatsDto,
    userId: string,
  ): Promise<ChapterMicroBeat> {
    await this.validateNovelOwnership(novelId, userId);

    let beat = await this.microBeatRepository.findOne({
      where: { novelId, chapterNumber },
    });

    if (beat) {
      beat.beatsJson = JSON.parse(dto.beats);
    } else {
      beat = this.microBeatRepository.create({
        novelId,
        chapterNumber,
        beatsJson: JSON.parse(dto.beats),
      });
    }

    return this.microBeatRepository.save(beat);
  }

  // ======================== Chapter Hint ========================

  async updateHint(
    novelId: string,
    chapterNumber: number,
    dto: HintDto,
    userId: string,
  ): Promise<Chapter> {
    const chapter = await this.findOneByNumber(novelId, chapterNumber, userId);
    chapter.outline = dto.hint;
    return this.chapterRepository.save(chapter);
  }

  // ======================== Structure Analysis ========================

  async getStructure(
    novelId: string,
    chapterNumber: number,
    userId: string,
  ): Promise<{
    chapter: Chapter;
    microBeats: ChapterMicroBeat | null;
    wordCount: number;
    tensionScore: number;
  }> {
    const chapter = await this.findOneByNumber(novelId, chapterNumber, userId);

    const microBeats = await this.microBeatRepository.findOne({
      where: { novelId, chapterNumber },
    });

    const wordCount = chapter.content
      ? chapter.content.length
      : 0;

    return {
      chapter,
      microBeats: microBeats ?? null,
      wordCount,
      tensionScore: chapter.tensionScore ?? 50,
    };
  }

  // ======================== Drafts ========================

  async saveDraft(
    novelId: string,
    chapterNumber: number,
    dto: SaveDraftDto,
    userId: string,
  ): Promise<ChapterDraft> {
    await this.validateNovelOwnership(novelId, userId);

    const draft = this.draftRepository.create({
      novelId,
      chapterNumber,
      content: dto.content,
      draftName: dto.draft_name ?? `Draft ${new Date().toISOString()}`,
    });

    return this.draftRepository.save(draft);
  }

  async listDrafts(
    novelId: string,
    chapterNumber: number,
    userId: string,
  ): Promise<ChapterDraft[]> {
    await this.validateNovelOwnership(novelId, userId);

    return this.draftRepository.find({
      where: { novelId, chapterNumber },
      order: { createdAt: 'DESC' },
    });
  }

  // ======================== AI Review ========================

  async reviewByAI(
    novelId: string,
    chapterNumber: number,
    prompt: string | undefined,
    userId: string,
  ): Promise<{
    review: string;
    chapter: Chapter;
    microBeats: ChapterMicroBeat | null;
  }> {
    const chapter = await this.findOneByNumber(novelId, chapterNumber, userId);

    const microBeats = await this.microBeatRepository.findOne({
      where: { novelId, chapterNumber },
    });

    // Build a review summary based on available data
    const wordCount = chapter.content ? chapter.content.length : 0;
    const statusLabel = chapter.status ?? 'draft';
    const tension = chapter.tensionScore ?? 50;

    const review = `AI Review for Chapter ${chapterNumber} "${chapter.title}"
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Status: ${statusLabel}
Word Count: ${wordCount} characters
Tension Score: ${tension}/100
Has Micro-Beats: ${microBeats ? 'Yes' : 'No'}
Has Outline/Hint: ${chapter.outline ? 'Yes' : 'No'}
${prompt ? `\nReview Prompt: ${prompt}` : ''}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Chapter content is ready for review. Use the structure analysis endpoint for detailed breakdown.`;

    return {
      review,
      chapter,
      microBeats: microBeats ?? null,
    };
  }
}
