import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../projects/entities/project.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';

@Injectable()
export class CompileStage {
  private readonly logger = new Logger(CompileStage.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  async execute(project: Project): Promise<void> {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id },
      order: { chapterNumber: 'ASC' },
    });

    const totalWords = chapters.reduce((sum, c) => sum + (c.wordCount || 0), 0);

    await this.projectRepo.update(project.id, {
      status: 'completed',
      config: {
        ...(project.config || {}),
        compile: {
          totalChapters: chapters.length,
          totalWords,
          completedAt: new Date().toISOString(),
        },
      } as any,
    });

    this.logger.log(`汇编完成: ${chapters.length} 章, ${totalWords} 字`);
  }
}
