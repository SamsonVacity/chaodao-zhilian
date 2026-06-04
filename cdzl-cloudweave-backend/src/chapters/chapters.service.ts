import { Injectable, NotFoundException, ForbiddenException, ConflictException, Logger } from '@nestjs/common';
import { ProjectAccessService } from '../common/project-access.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from './entities/chapter.entity';
import { ChapterStatus } from '../common/chapter-status';
import { Project } from '../projects/entities/project.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiService } from '../ai/ai.service';
import { PromptsService } from '../ai/prompts/prompts.service';

@Injectable()
export class ChaptersService {
  private readonly logger = new Logger(ChaptersService.name);

  constructor(
    private readonly projectAccess: ProjectAccessService,
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}



  async findAll(projectId: string, userId: string): Promise<Chapter[]> {
    await this.projectAccess.requireOwnership(projectId, userId);
    return this.chapterRepo.find({
      where: { projectId },
      order: { chapterNumber: 'ASC' },
    });
  }

  async findOne(projectId: string, chapterId: string, userId: string): Promise<Chapter> {
    await this.projectAccess.requireOwnership(projectId, userId);
    const chapter = await this.chapterRepo.findOne({
      where: { id: chapterId, projectId },
    });
    if (!chapter) throw new NotFoundException('章节不存在');
    return chapter;
  }

  async create(projectId: string, userId: string, data: {
    chapterNumber: number;
    title?: string;
    content?: string;
  }): Promise<Chapter> {
    await this.projectAccess.requireOwnership(projectId, userId);

    const existing = await this.chapterRepo.findOne({
      where: { projectId, chapterNumber: data.chapterNumber },
    });
    if (existing) throw new ConflictException(`章节 ${data.chapterNumber} 已存在`);

    const chapter = this.chapterRepo.create({
      projectId,
      chapterNumber: data.chapterNumber,
      title: data.title,
      content: data.content,
      wordCount: data.content ? this.countWords(data.content) : 0,
    });
    return this.chapterRepo.save(chapter);
  }

  async update(projectId: string, chapterId: string, userId: string, data: {
    chapterNumber?: number;
    title?: string;
    content?: string;
    status?: string;
  }): Promise<Chapter> {
    const chapter = await this.findOne(projectId, chapterId, userId);

    if (data.chapterNumber !== undefined && data.chapterNumber !== chapter.chapterNumber) {
      const existing = await this.chapterRepo.findOne({
        where: { projectId, chapterNumber: data.chapterNumber },
      });
      if (existing) throw new ConflictException(`章节 ${data.chapterNumber} 已存在`);
      chapter.chapterNumber = data.chapterNumber;
    }

    if (data.title !== undefined) chapter.title = data.title;
    if (data.content !== undefined) {
      chapter.content = data.content;
      chapter.wordCount = this.countWords(data.content);
    }
    if (data.status !== undefined) chapter.status = data.status as ChapterStatus;

    return this.chapterRepo.save(chapter);
  }

  async delete(projectId: string, chapterId: string, userId: string): Promise<void> {
    await this.findOne(projectId, chapterId, userId);
    await this.chapterRepo.delete(chapterId);
  }

  /** 单章润色/重写 */
  async polishChapter(
    projectId: string,
    chapterId: string,
    userId: string,
    params: { instruction?: string; model?: string },
  ) {
    const project = await this.projectAccess.requireOwnership(projectId, userId);
    const chapter = await this.findOne(projectId, chapterId, userId);
    const model = params.model || 'mimo-v2.5-pro';

    if (!chapter.content) {
      throw new Error('章节内容为空，无法润色');
    }

    // 获取项目世界观设定
    const characters = await this.characterRepo.find({
      where: { projectId },
      order: { createdAt: 'ASC' },
    });

    // 获取大纲
    const outline = await this.outlineRepo.findOne({
      where: { projectId, depth: 1, sortOrder: chapter.chapterNumber },
    });

    // 构建润色 prompt
    const variables: Record<string, any> = {
      chapter_number: chapter.chapterNumber,
      chapter_content: chapter.content,
    };
    let prompt = this.prompts.render('polish', variables);

    // 追加额外指令
    if (params.instruction) {
      prompt += `

## 额外指令
${params.instruction}`;
    }

    // 追加世界观和人物上下文
    if (characters.length > 0) {
      const charsCtx = characters.map((c) => `${c.name}(${c.role}): ${c.description || ''}`).join('\n');
      prompt += `

## 人物设定
${charsCtx}`;
    }
    if (outline?.summary) {
      prompt += `

## 章节大纲
${outline.summary}`;
    }
    if (project.description) {
      prompt += `

## 世界观
${project.description}`;
    }

    this.logger.log(`开始润色章节: project=${projectId}, chapter=${chapter.chapterNumber}, model=${model}`);

    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位文学润色大师，擅长提升文字的表现力。请直接输出润色后的完整章节内容，不要输出 JSON 或其他格式。',
      maxTokens: Math.min(chapter.content.length * 2, 8000),
      temperature: 0.6,
    });

    const content = result.content.trim();
    chapter.content = content;
    chapter.wordCount = this.countWords(content);
    this.saveSnapshot(chapter);
    chapter.status = ChapterStatus.POLISHED;
    chapter.stageHistory = [
      ...(chapter.stageHistory || []),
      {
        stage: 'polish',
        model: result.model,
        tokens: result.tokens,
        duration: result.duration,
        instruction: params.instruction || null,
        timestamp: new Date().toISOString(),
      },
    ];
    await this.chapterRepo.save(chapter);

    this.logger.log(`章节润色完成: chapter=${chapter.chapterNumber}, words=${chapter.wordCount}`);

    return {
      success: true,
      chapterId: chapter.id,
      chapterNumber: chapter.chapterNumber,
      content,
      wordCount: chapter.wordCount,
      tokens: result.tokens,
      duration: result.duration,
      model: result.model,
    };
  }

  /** AI 生成章节正文 */
  async generateChapter(
    projectId: string,
    chapterId: string,
    userId: string,
    params: { targetWords?: number; model?: string },
  ) {
    const project = await this.projectAccess.requireOwnership(projectId, userId);
    const chapter = await this.findOne(projectId, chapterId, userId);
    const targetWords = params.targetWords || 3000;
    const model = params.model || 'deepseek-v4';

    // 获取章节大纲
    const outline = await this.outlineRepo.findOne({
      where: { projectId, depth: 1, sortOrder: chapter.chapterNumber },
    });

    // 获取人物列表
    const characters = await this.characterRepo.find({
      where: { projectId },
      order: { createdAt: 'ASC' },
    });

    // 获取前一章内容（用于上下文衔接）
    const prevChapter = await this.chapterRepo.findOne({
      where: { projectId, chapterNumber: chapter.chapterNumber - 1 },
    });

    // 构建 Prompt 变量
    const variables: Record<string, any> = {
      chapter_number: chapter.chapterNumber,
      chapter_title: chapter.title || outline?.title || `第${chapter.chapterNumber}章`,
      chapter_summary: outline?.summary || '暂无大纲摘要',
      world_summary: project.description || '暂无世界观设定',
      characters_context: characters.length > 0
        ? characters.map((c) => `${c.name}(${c.role}): ${c.description || ''}`).join('\n')
        : '暂无人物设定',
      previous_summary: prevChapter?.content
        ? prevChapter.content.slice(-500)
        : '这是第一章，无前文',
      previous_ending: prevChapter?.content
        ? this.getLastParagraph(prevChapter.content)
        : '',
      active_foreshadowing: '暂无',
      target_words: targetWords,
      tone: (project.config as any)?.tone || '引人入胜',
    };

    // 加载模板并渲染
    const prompt = this.prompts.render('draft', variables);

    this.logger.log(`开始生成章节: project=${projectId}, chapter=${chapter.chapterNumber}, model=${model}`);

    // 调用 AI
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位网络小说作家，擅长写引人入胜的章节内容。请直接输出正文，不要包含标题或其他元信息。',
      maxTokens: Math.min(targetWords * 2, 8000),
      temperature: 0.8,
    });

    // 保存到数据库
    const content = result.content.trim();
    chapter.content = content;
    chapter.wordCount = this.countWords(content);
    chapter.status = ChapterStatus.AI_GENERATED;
    chapter.stageHistory = [
      ...(chapter.stageHistory || []),
      {
        stage: 'draft',
        model: result.model,
        tokens: result.tokens,
        duration: result.duration,
        timestamp: new Date().toISOString(),
      },
    ];
    await this.chapterRepo.save(chapter);

    this.logger.log(`章节生成完成: chapter=${chapter.chapterNumber}, words=${chapter.wordCount}`);

    return {
      success: true,
      chapterId: chapter.id,
      chapterNumber: chapter.chapterNumber,
      wordCount: chapter.wordCount,
      tokens: result.tokens,
      duration: result.duration,
      model: result.model,
    };
  }

  /** 获取文章最后一段 */
  private getLastParagraph(content: string): string {
    const paragraphs = content.split(/\n\n+/).filter((p) => p.trim());
    return paragraphs.length > 0 ? paragraphs[paragraphs.length - 1].trim() : '';
  }

  /** 中文字按字计数，英文按词计数 */
  private countWords(text: string): number {
    if (!text) return 0;
    const chinese = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const english = text.replace(/[\u4e00-\u9fff]/g, ' ').trim().split(/\s+/).filter(w => w.length > 0).length;
    return chinese + english;
  }

  /** 保存版本快照到 stageHistory */
  private saveSnapshot(chapter: Chapter): void {
    const history = Array.isArray(chapter.stageHistory) ? chapter.stageHistory : [];
    history.push({
      content: chapter.content,
      wordCount: chapter.wordCount,
      status: chapter.status,
      timestamp: new Date().toISOString(),
    });
    // 保留最近 20 个版本
    if (history.length > 20) history.shift();
    chapter.stageHistory = history;
  }

  /** 单章 AI 重生成（从大纲+世界观重新生成） */
  async regenerateChapter(
    projectId: string, chapterId: string, userId: string,
    params?: { model?: string; wordsPerChapter?: number },
  ) {
    const chapter = await this.findOne(projectId, chapterId, userId);
    const project = await this.projectAccess.requireOwnership(projectId, userId);

    // 保存快照
    this.saveSnapshot(chapter);

    const model = params?.model || 'deepseek-v4';
    const wordsPerChapter = params?.wordsPerChapter || 3000;

    // 查找关联大纲
    // 用已有的 outlineRepo...
    // (inline AI generate logic)
    const prompt = this.prompts.render('draft', {
      chapter_title: chapter.title || `第${chapter.chapterNumber}章`,
      outline_summary: '从大纲重新生成',
      world_setting: project.description || '暂无',
      target_words: wordsPerChapter,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      maxTokens: wordsPerChapter * 2,
      temperature: 0.8,
    });

    const wordCount = result.content.replace(/\s/g, '').length;
    this.saveSnapshot(chapter);
    chapter.content = result.content;
    chapter.wordCount = wordCount;
    chapter.status = ChapterStatus.AI_GENERATED;

    return this.chapterRepo.save(chapter);
  }

  /** 获取章节历史版本 */
  async getHistory(projectId: string, chapterId: string, userId: string) {
    const chapter = await this.findOne(projectId, chapterId, userId);
    return {
      current: { content: chapter.content, wordCount: chapter.wordCount, status: chapter.status },
      history: chapter.stageHistory || [],
    };
  }

  /** 还原到指定历史版本 */
  async restoreVersion(projectId: string, chapterId: string, userId: string, versionIndex: number) {
    const chapter = await this.findOne(projectId, chapterId, userId);
    const history = chapter.stageHistory as any[];
    if (!history || !history[versionIndex]) {
      throw new NotFoundException('版本不存在');
    }
    // 先保存当前版本
    this.saveSnapshot(chapter);
    // 还原
    const version = history[versionIndex];
    chapter.content = version.content;
    chapter.wordCount = version.wordCount;
    chapter.status = version.status;
    return this.chapterRepo.save(chapter);
  }

}