import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Outline } from './entities/outline.entity';
import { Project } from '../projects/entities/project.entity';
import { Character } from '../characters/entities/character.entity';
import { AiService } from '../ai/ai.service';
import { PromptsService } from '../ai/prompts/prompts.service';

@Injectable()
export class OutlinesService {
  private readonly logger = new Logger(OutlinesService.name);

  constructor(
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  /** 获取大纲树（嵌套结构） */
  async findTree(projectId: string, userId: string) {
    await this.validateProject(projectId, userId);
    const all = await this.outlineRepo.find({
      where: { projectId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
    return this.buildTree(all, null);
  }

  private buildTree(all: Outline[], parentId: string | null): any[] {
    return all
      .filter((o) => (parentId === null ? !o.parentId : o.parentId === parentId))
      .map((o) => ({
        ...o,
        children: this.buildTree(all, o.id),
      }));
  }

  async findOne(projectId: string, outlineId: string, userId: string): Promise<Outline> {
    await this.validateProject(projectId, userId);
    const outline = await this.outlineRepo.findOne({
      where: { id: outlineId, projectId },
    });
    if (!outline) throw new NotFoundException('大纲节点不存在');
    return outline;
  }

  async create(projectId: string, userId: string, data: Partial<Outline>): Promise<Outline> {
    await this.validateProject(projectId, userId);

    if (data.parentId) {
      const parent = await this.outlineRepo.findOne({
        where: { id: data.parentId, projectId },
      });
      if (!parent) throw new NotFoundException('父节点不存在');
    }

    const outline = this.outlineRepo.create({ ...data, projectId });
    return this.outlineRepo.save(outline);
  }

  async update(projectId: string, outlineId: string, userId: string, data: Partial<Outline>): Promise<Outline> {
    const outline = await this.findOne(projectId, outlineId, userId);
    Object.assign(outline, data);
    return this.outlineRepo.save(outline);
  }

  async delete(projectId: string, outlineId: string, userId: string): Promise<void> {
    await this.findOne(projectId, outlineId, userId);
    await this.outlineRepo.delete(outlineId);
  }

  /** AI 生成大纲 */
  async generateOutline(
    projectId: string,
    userId: string,
    params: { chapters?: number; wordsPerChapter?: number; model?: string },
  ) {
    const project = await this.validateProject(projectId, userId);
    const chapters = params.chapters || 80;
    const wordsPerChapter = params.wordsPerChapter || 3000;
    const model = params.model || 'deepseek-v4';

    // 获取项目关联的人物
    const characters = await this.characterRepo.find({
      where: { projectId },
      order: { createdAt: 'ASC' },
    });

    // 构建 Prompt 变量
    const variables = {
      world_setting: project.description || '暂无世界观设定',
      characters: characters.length > 0
        ? characters.map((c) => `${c.name}(${c.role}): ${c.description || '暂无描述'}`).join('\n')
        : '暂无人物设定',
      main_plot: project.description || '暂无主线剧情',
      target_chapters: chapters,
    };

    // 加载模板并渲染
    const prompt = this.prompts.render('outline', variables);

    this.logger.log(`开始生成大纲: project=${projectId}, chapters=${chapters}, model=${model}`);

    // 调用 AI
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深小说结构大师，擅长设计层层递进的章节大纲。请严格按照 JSON 格式输出。',
      maxTokens: 8000,
      temperature: 0.7,
    });

    // 解析 AI 输出
    let outlineData: any;
    try {
      // 提取 JSON（可能被 markdown 代码块包裹）
      const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
      outlineData = JSON.parse(jsonMatch[1]!.trim());
    } catch (err) {
      this.logger.error(`大纲 JSON 解析失败: ${err}`);
      return {
        success: false,
        error: 'AI 输出格式异常，请重试',
        rawContent: result.content,
        tokens: result.tokens,
        duration: result.duration,
      };
    }

    // 创建大纲节点
    const created: Outline[] = [];
    const volumes = outlineData.volumes || [];

    for (let vi = 0; vi < volumes.length; vi++) {
      const vol = volumes[vi];

      // 创建卷节点
      const volumeNode = this.outlineRepo.create({
        projectId,
        title: vol.title || `第${vi + 1}卷`,
        summary: vol.summary || '',
        depth: 0,
        sortOrder: vi + 1,
      });
      const savedVolume = await this.outlineRepo.save(volumeNode);
      created.push(savedVolume);

      // 创建章节点
      const chaptersList = vol.chapters || [];
      for (let ci = 0; ci < chaptersList.length; ci++) {
        const ch = chaptersList[ci];
        const chapterNode = this.outlineRepo.create({
          projectId,
          parentId: savedVolume.id,
          title: ch.title || `第${ch.chapter_number || ci + 1}章`,
          summary: ch.summary || '',
          plotPoints: ch.key_events || [],
          depth: 1,
          sortOrder: ch.chapter_number || ci + 1,
        });
        const savedChapter = await this.outlineRepo.save(chapterNode);
        created.push(savedChapter);
      }
    }

    this.logger.log(`大纲生成完成: ${created.length} 个节点（${volumes.length} 卷）`);

    return {
      success: true,
      nodesCreated: created.length,
      volumes: volumes.length,
      tokens: result.tokens,
      duration: result.duration,
      model: result.model,
    };
  }
}
