import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Character } from '../characters/entities/character.entity';
import { AiService } from '../ai/ai.service';

export interface ConsistencyIssue {
  type: 'character' | 'plot' | 'setting';
  severity: 'high' | 'medium' | 'low';
  chapterIndex: number;
  chapterTitle: string;
  description: string;
  suggestion: string;
}

@Injectable()
export class AiAnalyzeService {
  private readonly logger = new Logger(AiAnalyzeService.name);

  constructor(
    @InjectRepository(Chapter)
    private chapterRepo: Repository<Chapter>,
    @InjectRepository(Character)
    private characterRepo: Repository<Character>,
    private aiService: AiService,
  ) {}

  async analyzeConsistency(projectId: string): Promise<ConsistencyIssue[]> {
    const chapters = await this.chapterRepo.find({ where: { projectId }, order: { orderIndex: 'ASC' } });
    const characters = await this.characterRepo.find({ where: { projectId } });
    if (chapters.length < 2) return [];

    const charSummary = characters.map(c => `${c.name}（${c.role}）: ${c.personality}`).join('；');
    const chapterSummary = chapters.map(c =>
      `第${c.orderIndex}章《${c.title}》：${(c.content || '').substring(0, 300)}`
    ).join('\n');

    const prompt = `你是专业小说编辑。检查以下小说的角色一致性和情节连贯性。

【角色设定】
${charSummary}

【章节概要】
${chapterSummary}

找出所有问题，纯JSON数组返回（无markdown代码块）：
[{"type":"character|plot|setting","severity":"high|medium|low","chapterIndex":数字,"chapterTitle":"章名","description":"问题描述","suggestion":"修改建议"}]
没有问题返回空数组 []。`;

    const res = await this.aiService.generate({ model: 'deepseek', prompt, maxTokens: 1200 });
    try {
      const raw = res.content.replace(/```json\n?/g, '').replace(/```/g, '').trim();
      return JSON.parse(raw);
    } catch (e) {
      this.logger.warn('AI分析结果解析失败，返回空');
      return [];
    }
  }
}
