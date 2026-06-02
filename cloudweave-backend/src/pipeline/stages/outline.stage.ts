import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../projects/entities/project.entity';
import { Outline } from '../../outlines/entities/outline.entity';
import { Character } from '../../characters/entities/character.entity';
import { AiService } from '../../ai/ai.service';

@Injectable()
export class OutlineStage {
  private readonly logger = new Logger(OutlineStage.name);

  constructor(
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    private readonly aiService: AiService,
  ) {}

  async execute(project: Project, chapters: number, model: string): Promise<void> {
    const characters = await this.characterRepo.find({ where: { projectId: project.id } });
    const charText = characters.length > 0
      ? characters.map(c => `${c.name}(${c.role}): ${c.description || ''}`).join('\n')
      : '暂无';

    const prompt = `你是一位小说结构大师。请为以下故事生成${chapters}章大纲。

世界观：${project.description || '暂无'}
角色：${charText}

输出JSON格式：{"volumes":[{"title":"卷名","summary":"卷概要","chapters":[{"chapter":1,"title":"章标题","summary":"一句话摘要"}]}]}
只输出JSON，不要额外解释。`;

    try {
      const result = await this.aiService.generate(model, {
        prompt,
        systemPrompt: '你是一位小说结构大师。直接输出JSON，不要额外解释。',
        maxTokens: 8000,
        temperature: 0.7,
      });

      // Parse JSON from response
      const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
      try {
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
              title: ch.title || `第${ch.chapter || ci + 1}章`,
              summary: ch.summary || '',
              depth: 1,
              sortOrder: ch.chapter || ci + 1,
            }));
          }
        }
        this.logger.log(`大纲创建完成: ${volumes.length}卷`);
      } catch {
        this.logger.warn('大纲JSON解析失败，使用默认结构');
      }
    } catch (err: any) {
      this.logger.error('大纲阶段失败: ' + err.message);
      throw err;
    }
  }
}
