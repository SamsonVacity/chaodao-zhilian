import { Process, Processor, OnQueueCompleted, OnQueueFailed } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bull';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { Project } from '../../projects/entities/project.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';

export interface DraftJobData {
  projectId: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  outlineSummary: string;
  worldSummary: string;
  previousSummary: string;
  model: string;
  wordsPerChapter: number;
}

@Processor('draft')
export class DraftProcessor {
  private readonly logger = new Logger(DraftProcessor.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  @Process('generate')
  async handleGenerate(job: Job<DraftJobData>) {
    const { projectId, chapterId, chapterNumber, chapterTitle, outlineSummary, worldSummary, previousSummary, model, wordsPerChapter } = job.data;

    this.logger.log(`[Draft] 开始: chapter=${chapterNumber} (${chapterTitle}), model=${model}`);

    const prompt = this.prompts.render('draft', {
      chapter_number: chapterNumber,
      chapter_title: chapterTitle,
      chapter_summary: outlineSummary,
      world_summary: worldSummary,
      characters_context: '暂无',
      previous_summary: previousSummary,
      previous_ending: '',
      active_foreshadowing: '暂无',
      target_words: wordsPerChapter,
      tone: '引人入胜',
    });

    const result = await this.aiService.generate(model, {
      prompt,
      maxTokens: Math.min(wordsPerChapter * 2, 8000),
      temperature: 0.8,
    });

    const content = result.content.trim();
    const wordCount = (content.match(/[\u4e00-\u9fff]/g) || []).length;

    await this.chapterRepo.update(chapterId, {
      content,
      wordCount,
      status: 'ai_generated',
    });

    this.logger.log(`[Draft] 完成: chapter=${chapterNumber}, words=${wordCount}`);
    return { chapterId, wordCount };
  }

  @OnQueueCompleted()
  onCompleted(job: Job) {
    this.logger.debug(`[Draft] Job ${job.id} 完成`);
  }

  @OnQueueFailed()
  onFailed(job: Job, err: Error) {
    this.logger.error(`[Draft] Job ${job.id} 失败: ${err.message}`);
  }
}
