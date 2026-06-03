import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Repository } from 'typeorm';
import { Queue } from 'bull';
import { Project } from '../../projects/entities/project.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { ChapterStatus } from '../../common/chapter-status';
import { PolishJobData } from '../processors/polish.processor';

@Injectable()
export class PolishStage {
  private readonly logger = new Logger(PolishStage.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectQueue('polish')
    private readonly polishQueue: Queue<PolishJobData>,
  ) {}

  async execute(project: Project, model: string): Promise<void> {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id, status: ChapterStatus.REVISED },
      order: { chapterNumber: 'ASC' },
    });

    if (chapters.length === 0) {
      this.logger.log('[Polish] 没有需要润色的章节');
      return;
    }

    const jobs = chapters
      .filter((ch) => ch.content)
      .map((chapter) => ({
        name: 'polish',
        data: {
          projectId: project.id,
          chapterId: chapter.id,
          chapterNumber: chapter.chapterNumber,
          chapterContent: chapter.content!,
          model,
        } as PolishJobData,
      }));

    await this.polishQueue.addBulk(jobs);
    this.logger.log(`[Polish] 已提交 ${jobs.length} 个任务到队列`);
  }

  getQueue(): Queue<PolishJobData> {
    return this.polishQueue;
  }

  stageId = 'stage-6' as const;
}
