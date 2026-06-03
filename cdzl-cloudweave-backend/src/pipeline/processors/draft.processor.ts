import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bull';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';
import { ChapterStatus } from '../../common/chapter-status';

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
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  @Process('generate')
  async handleGenerate(job: Job<DraftJobData>) {
    const { chapterId, chapterTitle, outlineSummary, worldSummary, model, wordsPerChapter } = job.data;
    this.logger.log(`[Draft] 开始生成: ${chapterTitle}`);

    const prompt = this.prompts.render('draft', {
      chapter_title: chapterTitle,
      outline_summary: outlineSummary,
      world_setting: worldSummary,
      target_words: wordsPerChapter,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      maxTokens: wordsPerChapter * 2,
      temperature: 0.8,
    });

    const wordCount = result.content.replace(/\s/g, '').length;

    await this.chapterRepo.update(chapterId, {
      content: result.content,
      wordCount,
      status: ChapterStatus.AI_GENERATED,
    });

    this.logger.log(`[Draft] 完成: ${chapterTitle} (${wordCount} 字)`);
    return { chapterId, wordCount };
  }
}
