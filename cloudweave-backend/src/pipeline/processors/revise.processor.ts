import { Process, Processor, OnQueueCompleted, OnQueueFailed } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bull';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { Project } from '../../projects/entities/project.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';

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
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  @Process('revise')
  async handleRevise(job: Job<ReviseJobData>) {
    const { projectId, chapterId, chapterNumber, chapterContent, worldSetting, model } = job.data;

    this.logger.log(`[Revise] 开始: chapter=${chapterNumber}, model=${model}`);

    const prompt = this.prompts.render('revise', {
      chapter_number: chapterNumber,
      chapter_content: chapterContent.slice(0, 3000),
      previous_chapter_summary: '',
      next_chapter_summary: '',
      characters_context: '暂无',
      world_setting: worldSetting,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      maxTokens: 4000,
      temperature: 0.5,
    });

    let revisedContent = chapterContent;
    try {
      const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
      const data = JSON.parse(jsonMatch[1]!.trim());
      if (data.revised_content) {
        revisedContent = data.revised_content;
      }
    } catch {
      // 解析失败，保留原文
    }

    const wordCount = (revisedContent.match(/[\u4e00-\u9fff]/g) || []).length;

    await this.chapterRepo.update(chapterId, {
      content: revisedContent,
      wordCount,
      status: 'revised',
    });

    this.logger.log(`[Revise] 完成: chapter=${chapterNumber}, words=${wordCount}`);
    return { chapterId, wordCount };
  }

  @OnQueueCompleted()
  onCompleted(job: Job) {
    this.logger.debug(`[Revise] Job ${job.id} 完成`);
  }

  @OnQueueFailed()
  onFailed(job: Job, err: Error) {
    this.logger.error(`[Revise] Job ${job.id} 失败: ${err.message}`);
  }
}
