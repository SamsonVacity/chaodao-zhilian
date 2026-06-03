import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Repository } from 'typeorm';
import { Queue } from 'bull';
import { Project } from '../../projects/entities/project.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { Outline } from '../../outlines/entities/outline.entity';
import { ChapterStatus } from '../../common/chapter-status';
import { DraftJobData } from '../processors/draft.processor';

@Injectable()
export class DraftStage {
  private readonly logger = new Logger(DraftStage.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectQueue('draft')
    private readonly draftQueue: Queue<DraftJobData>,
  ) {}

  async execute(project: Project, chapters: number, wordsPerChapter: number, model: string): Promise<void> {
    const outlines = await this.outlineRepo.find({
      where: { projectId: project.id, depth: 1 },
      order: { sortOrder: 'ASC' },
    });

    // 创建章节记录
    for (const outline of outlines) {
      const existing = await this.chapterRepo.findOne({
        where: { projectId: project.id, chapterNumber: outline.sortOrder },
      });
      if (!existing) {
        await this.chapterRepo.save(this.chapterRepo.create({
          projectId: project.id,
          chapterNumber: outline.sortOrder,
          title: outline.title,
        }));
      }
    }

    const chaptersToGenerate = await this.chapterRepo.find({
      where: { projectId: project.id, status: ChapterStatus.DRAFT },
      order: { chapterNumber: 'ASC' },
    });

    if (chaptersToGenerate.length === 0) {
      this.logger.log('[Draft] 没有需要生成的章节');
      return;
    }

    const jobs = chaptersToGenerate.map((chapter) => {
      const outline = outlines.find((o) => o.sortOrder === chapter.chapterNumber);
      return {
        name: 'generate',
        data: {
          projectId: project.id,
          chapterId: chapter.id,
          chapterNumber: chapter.chapterNumber,
          chapterTitle: chapter.title || `第${chapter.chapterNumber}章`,
          outlineSummary: outline?.summary || '暂无',
          worldSummary: project.description || '暂无',
          previousSummary: '',
          model,
          wordsPerChapter,
        } as DraftJobData,
      };
    });

    await this.draftQueue.addBulk(jobs);
    this.logger.log(`[Draft] 已提交 ${jobs.length} 个任务到队列`);
  }

  getQueue(): Queue<DraftJobData> {
    return this.draftQueue;
  }

  /** 等待当前队列清空时的阶段标识 */
  stageId = 'stage-4' as const;
}
