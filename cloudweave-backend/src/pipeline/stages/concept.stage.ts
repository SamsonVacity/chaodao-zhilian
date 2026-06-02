import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../projects/entities/project.entity';
import { AiService } from '../../ai/ai.service';

@Injectable()
export class ConceptStage {
  private readonly logger = new Logger(ConceptStage.name);

  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly aiService: AiService,
  ) {}

  async execute(project: Project, model: string): Promise<void> {
    const userInput = project.description || project.title;
    const prompt = `你是一位资深小说策划大师。请根据以下创意，生成完整的小说世界观设定和主线剧情框架。输出JSON格式，包含：world_setting（世界观名称/核心概念/规则/冲突）、main_plot（主题/前提/冲突递进/高潮/结局）、genre_tags（标签数组）。

用户创意：${userInput}`;

    try {
      const result = await this.aiService.generate(model, {
        prompt,
        systemPrompt: '你是一位资深小说策划大师。直接输出JSON，不要额外解释。',
        maxTokens: 4000,
        temperature: 0.7,
      });

      await this.projectRepo.update(project.id, {
        description: result.content.slice(0, 2000),
        config: { ...(project.config || {}), concept: result.content } as any,
      });

      this.logger.log('构思阶段完成');
    } catch (err: any) {
      this.logger.error('构思阶段失败: ' + err.message);
      throw err;
    }
  }
}
