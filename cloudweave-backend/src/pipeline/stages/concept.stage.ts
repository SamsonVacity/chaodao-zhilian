import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../projects/entities/project.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';

@Injectable()
export class ConceptStage {
  private readonly logger = new Logger(ConceptStage.name);

  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  async execute(project: Project, model: string): Promise<void> {
    const prompt = this.prompts.render('concept', {
      user_input: project.description || project.title,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深小说策划大师。请严格按照 JSON 格式输出。',
      maxTokens: 4000,
      temperature: 0.7,
    });

    await this.projectRepo.update(project.id, {
      description: result.content.slice(0, 2000),
      config: { ...(project.config || {}), concept: result.content } as any,
    });

    this.logger.log('构思阶段完成');
  }
}
