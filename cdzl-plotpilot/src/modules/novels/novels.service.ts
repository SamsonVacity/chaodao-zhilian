import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Novel } from './entities/novel.entity';
import { CreateNovelDto } from './dto/create-novel.dto';
import { UpdateNovelDto } from './dto/update-novel.dto';

export interface NovelStatistics {
  total_chapters: number;
  total_words: number;
  character_count: number;
  foreshadow_count: number;
  avg_tension: number;
  drafts_count: number;
  completed_chapters: number;
  last_chapter_date: string | null;
}

@Injectable()
export class NovelsService {
  constructor(
    @InjectRepository(Novel)
    private readonly novelRepository: Repository<Novel>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async findAllByUser(userId: string): Promise<Novel[]> {
    return this.novelRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  async findOneByUser(id: string, userId: string): Promise<Novel> {
    const novel = await this.novelRepository.findOne({
      where: { id, userId },
    });

    if (!novel) {
      throw new NotFoundException(`Novel with id ${id} not found`);
    }

    return novel;
  }

  async create(dto: CreateNovelDto, userId: string): Promise<Novel> {
    const novel = this.novelRepository.create({
      ...dto,
      userId,
    });

    return this.novelRepository.save(novel);
  }

  async updateByUser(
    id: string,
    dto: UpdateNovelDto,
    userId: string,
  ): Promise<Novel> {
    const novel = await this.findOneByUser(id, userId);

    Object.assign(novel, dto);
    return this.novelRepository.save(novel);
  }

  async removeByUser(id: string, userId: string): Promise<void> {
    const novel = await this.findOneByUser(id, userId);

    await this.novelRepository.remove(novel);
  }

  async updateStage(
    novelId: string,
    stage: string,
    userId: string,
  ): Promise<Novel> {
    const novel = await this.findOneByUser(novelId, userId);
    novel.currentStage = stage;
    return this.novelRepository.save(novel);
  }

  async updateAutoApproveMode(
    novelId: string,
    mode: boolean,
    userId: string,
  ): Promise<Novel> {
    const novel = await this.findOneByUser(novelId, userId);
    novel.autoApproveMode = mode ? 1 : 0;
    return this.novelRepository.save(novel);
  }

  async getStatistics(
    novelId: string,
    userId: string,
  ): Promise<NovelStatistics> {
    await this.findOneByUser(novelId, userId);

    const stats = await this.dataSource.query(
      `SELECT
        COUNT(ch.id)::int AS total_chapters,
        COALESCE(SUM(LENGTH(COALESCE(ch.content, ''))), 0)::int AS total_words,
        (SELECT COUNT(*) FROM plot_bible_characters WHERE novel_id = $1)::int AS character_count,
        (SELECT COUNT(*) FROM plot_foreshadows WHERE novel_id = $1)::int AS foreshadow_count,
        COALESCE(AVG(ch.tension_score), 0)::float AS avg_tension,
        (SELECT COUNT(*) FROM chapter_drafts WHERE novel_id = $1)::int AS drafts_count,
        (SELECT COUNT(*) FROM plot_chapters WHERE novel_id = $1 AND status = 'published')::int AS completed_chapters,
        (SELECT MAX(ch.updated_at)::text FROM plot_chapters ch WHERE ch.novel_id = $1) AS last_chapter_date
      FROM plot_chapters ch
      WHERE ch.novel_id = $1`,
      [novelId],
    );

    const row = stats[0] || {};
    return {
      total_chapters: row.total_chapters ?? 0,
      total_words: row.total_words ?? 0,
      character_count: row.character_count ?? 0,
      foreshadow_count: row.foreshadow_count ?? 0,
      avg_tension: Math.round((row.avg_tension ?? 0) * 10) / 10,
      drafts_count: row.drafts_count ?? 0,
      completed_chapters: row.completed_chapters ?? 0,
      last_chapter_date: row.last_chapter_date ?? null,
    };
  }
}
