import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Repository } from 'typeorm';
import { Queue } from 'bull';
import { Project } from '../../projects/entities/project.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { ChapterStatus } from '../../common/chapter-status';
import { ReviseJobData } from '../processors/revise.processor';

@Injectable()
export class ReviseStage {
  private readonly logger = new Logger(ReviseStage.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectQueue('revise')
    private readonly reviseQueue: Queue<ReviseJobData>,
  ) {}

  async execute(project: Project, model: string): Promise<void> {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id, status: ChapterStatus.AI_GENERATED },
      order: { chapterNumber: 'ASC' },
    });

    if (chapters.length === 0) {
      this.logger.log('[Revise] 没有需要修订的章节');
      return;
    }

    const jobs = chapters
      .filter((ch) => ch.content)
      .map((chapter) => ({
        name: 'revise',
        data: {
          projectId: project.id,
          chapterId: chapter.id,
          chapterNumber: chapter.chapterNumber,
          chapterContent: chapter.content!,
          worldSetting: project.description || '暂无',
          model,
        } as ReviseJobData,
      }));

    await this.reviseQueue.addBulk(jobs);
    this.logger.log(`[Revise] 已提交 ${jobs.length} 个任务到队列`);
  }

  getQueue(): Queue<ReviseJobData> {
    return this.reviseQueue;
  }

  stageId = 'stage-5' as const;
}
