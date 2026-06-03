import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bull';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';
import { ChapterStatus } from '../../common/chapter-status';

export interface PolishJobData {
  projectId: string;
  chapterId: string;
  chapterNumber: number;
  chapterContent: string;
  model: string;
}

@Processor('polish')
export class PolishProcessor {
  private readonly logger = new Logger(PolishProcessor.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  @Process('polish')
  async handlePolish(job: Job<PolishJobData>) {
    const { chapterId, chapterNumber, chapterContent, model } = job.data;
    this.logger.log(`[Polish] 开始润色: 第${chapterNumber}章`);

    const prompt = this.prompts.render('polish', {
      chapter_content: chapterContent,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      maxTokens: chapterContent.length * 2,
      temperature: 0.6,
    });

    const wordCount = result.content.replace(/\s/g, '').length;

    await this.chapterRepo.update(chapterId, {
      content: result.content,
      wordCount,
      status: ChapterStatus.POLISHED,
    });

    this.logger.log(`[Polish] 完成: 第${chapterNumber}章 (${wordCount} 字)`);
    return { chapterId, wordCount };
  }
}
