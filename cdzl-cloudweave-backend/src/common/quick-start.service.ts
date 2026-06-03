import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiService } from '../ai/ai.service';
import { ChapterStatus } from '../../../common/chapter-status';

interface QuickStartInput {
  idea: string;
  title?: string;
  genre?: string;
}

@Injectable()
export class QuickStartService {
  private readonly logger = new Logger(QuickStartService.name);

  constructor(
    @InjectRepository(Project)
    private projectRepo: Repository<Project>,
    @InjectRepository(Chapter)
    private chapterRepo: Repository<Chapter>,
    @InjectRepository(Outline)
    private outlineRepo: Repository<Outline>,
    @InjectRepository(Character)
    private characterRepo: Repository<Character>,
    private aiService: AiService,
  ) {}

  async quickStart(userId: string, input: QuickStartInput): Promise<any> {
    const metaPrompt = `根据用户提供的创作想法，生成项目元信息（纯JSON，不要markdown代码块）：
{"title":"有吸引力的书名","genre":"小说类型","description":"200字以内的精彩简介"}

用户想法：${input.idea}`;

    const metaRes = await this.aiService.generate({ model: 'deepseek', prompt: metaPrompt, maxTokens: 500 });
    let metaContent = metaRes.content;
    metaContent = metaContent.replace(/```json\n?/g, '').replace(/```/g, '').trim();
    const meta = JSON.parse(metaContent);

    const project = this.projectRepo.create({
      title: input.title || meta.title,
      genre: input.genre || meta.genre,
      description: meta.description,
      userId,
    });
    await this.projectRepo.save(project);

    const outlinePrompt = `为小说《${project.title}》生成5章大纲。简介：${meta.description || '暂无'}。每章含标题和80字摘要。纯JSON数组：[{"title":"...","summary":"..."}]`;
    const outlineRes = await this.aiService.generate({ model: 'deepseek', prompt: outlinePrompt, maxTokens: 800 });
    let outlineContent = outlineRes.content.replace(/```json\n?/g, '').replace(/```/g, '').trim();
    const outlineItems = JSON.parse(outlineContent);
    const outline = this.outlineRepo.create({ projectId: project.id, items: outlineItems });
    await this.outlineRepo.save(outline);

    const charPrompt = `为小说《${project.title}》设计3个主要角色。纯JSON数组：[{"name":"角色名","role":"主角/反派/配角","personality":"性格特征（20字内）","background":"背景简介（50字内）"}]`;
    const charRes = await this.aiService.generate({ model: 'deepseek', prompt: charPrompt, maxTokens: 600 });
    let charContent = charRes.content.replace(/```json\n?/g, '').replace(/```/g, '').trim();
    const charItems = JSON.parse(charContent);
    const characters = [];
    for (const c of charItems) {
      const character = this.characterRepo.create({
        projectId: project.id, name: c.name, role: c.role,
        personality: c.personality, background: c.background,
      });
      await this.characterRepo.save(character);
      characters.push(character);
    }

    const chapPrompt = `写小说《${project.title}》的第一章正文。类型：${project.genre || '未知'}。章名：${outlineItems[0].title}。摘要：${outlineItems[0].summary}。角色：${charItems.map(c => c.name + '(' + c.personality + ')').join('、')}。要求1500-2500字，有画面感，情节紧凑。直接输出正文，不要章节标题。`;
    const chapRes = await this.aiService.generate({ model: 'deepseek', prompt: chapPrompt, maxTokens: 3000 });
    const chapter = this.chapterRepo.create({
      projectId: project.id, title: outlineItems[0].title,
      content: chapRes.content, orderIndex: 1,
      status: ChapterStatus.AI_GENERATED,
    });
    await this.chapterRepo.save(chapter);

    this.logger.log(`快速启动完成：项目《${project.title}》，1大纲，${characters.length}角色，1章节`);
    return { project, outline, characters, firstChapter: chapter };
  }
}
