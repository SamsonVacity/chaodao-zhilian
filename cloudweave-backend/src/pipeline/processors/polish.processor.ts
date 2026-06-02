import { Process, Processor, OnQueueCompleted, OnQueueFailed } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bull';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { Project } from '../../projects/entities/project.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';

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
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  @Process('polish')
  async handlePolish(job: Job<PolishJobData>) {
    const { projectId, chapterId, chapterNumber, chapterContent, model } = job.data;

    this.logger.log(`[Polish] 开始: chapter=${chapterNumber}, model=${model}`);

    const prompt = this.prompts.render('polish', {
      chapter_number: chapterNumber,
      chapter_content: chapterContent.slice(0, 3000),
    });

    const result = await this.aiService.generate(model, {
      prompt,
      maxTokens: 4000,
      temperature: 0.6,
    });

    let polishedContent = chapterContent;
    try {
      const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
      const data = JSON.parse(jsonMatch[1]!.trim());
      if (data.polished_content) {
        polishedContent = data.polished_content;
      }
    } catch {
      // 解析失败，保留原文
    }

    const wordCount = (polishedContent.match(/[\u4e00-\u9fff]/g) || []).length;

    await this.chapterRepo.update(chapterId, {
      content: polishedContent,
      wordCount,
      status: 'polished',
    });

    this.logger.log(`[Polish] 完成: chapter=${chapterNumber}, words=${wordCount}`);
    return { chapterId, wordCount };
  }

  @OnQueueCompleted()
  onCompleted(job: Job) {
    this.logger.debug(`[Polish] Job ${job.id} 完成`);
  }

  @OnQueueFailed()
  onFailed(job: Job, err: Error) {
    this.logger.error(`[Polish] Job ${job.id} 失败: ${err.message}`);
  }
}
