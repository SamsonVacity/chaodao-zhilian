import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bull';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';
import { ChapterStatus } from '../../common/chapter-status';

export interface ReviseJobData {
  projectId: string;
  chapterId: string;
  chapterNumber: number;
  chapterContent: string;
  worldSetting: string;
  model: string;
}

@Processor('revise')
export class ReviseProcessor {
  private readonly logger = new Logger(ReviseProcessor.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  @Process('revise')
  async handleRevise(job: Job<ReviseJobData>) {
    const { chapterId, chapterNumber, chapterContent, worldSetting, model } = job.data;
    this.logger.log(`[Revise] 开始修订: 第${chapterNumber}章`);

    const prompt = this.prompts.render('revise', {
      chapter_content: chapterContent,
      world_setting: worldSetting,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      maxTokens: chapterContent.length * 2,
      temperature: 0.5,
    });

    const wordCount = result.content.replace(/\s/g, '').length;

    await this.chapterRepo.update(chapterId, {
      content: result.content,
      wordCount,
      status: ChapterStatus.REVISED,
    });

    this.logger.log(`[Revise] 完成: 第${chapterNumber}章 (${wordCount} 字)`);
    return { chapterId, wordCount };
  }
}
