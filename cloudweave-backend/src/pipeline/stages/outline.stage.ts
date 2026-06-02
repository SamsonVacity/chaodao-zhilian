import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../projects/entities/project.entity';
import { Outline } from '../../outlines/entities/outline.entity';
import { Character } from '../../characters/entities/character.entity';
import { AiService } from '../../ai/ai.service';
import { PromptsService } from '../../ai/prompts/prompts.service';

@Injectable()
export class OutlineStage {
  private readonly logger = new Logger(OutlineStage.name);

  constructor(
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  async execute(project: Project, chapters: number, model: string): Promise<void> {
    const characters = await this.characterRepo.find({ where: { projectId: project.id } });

    const prompt = this.prompts.render('outline', {
      world_setting: project.description || '暂无',
      characters: characters.map((c) => `${c.name}(${c.role}): ${c.description || ''}`).join('\n') || '暂无',
      main_plot: project.description || '暂无',
      target_chapters: chapters,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位小说结构大师。请严格按照 JSON 格式输出。',
      maxTokens: 8000,
      temperature: 0.7,
    });

    try {
      const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
      const data = JSON.parse(jsonMatch[1]!.trim());
      const volumes = data.volumes || [];

      for (let vi = 0; vi < volumes.length; vi++) {
        const vol = volumes[vi];
        const volumeNode = this.outlineRepo.create({
          projectId: project.id,
          title: vol.title || `第${vi + 1}卷`,
          summary: vol.summary || '',
          depth: 0,
          sortOrder: vi + 1,
        });
        const saved = await this.outlineRepo.save(volumeNode);

        for (let ci = 0; ci < (vol.chapters || []).length; ci++) {
          const ch = vol.chapters[ci];
          await this.outlineRepo.save(this.outlineRepo.create({
            projectId: project.id,
            parentId: saved.id,
            title: ch.title || `第${ch.chapter_number || ci + 1}章`,
            summary: ch.summary || '',
            depth: 1,
            sortOrder: ch.chapter_number || ci + 1,
          }));
        }
      }
    } catch (err) {
      this.logger.warn(`大纲 JSON 解析失败，跳过自动创建: ${err}`);
    }
  }
}
