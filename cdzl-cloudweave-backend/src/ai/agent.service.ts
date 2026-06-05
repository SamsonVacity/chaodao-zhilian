import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { WorldSetting } from '../worldbuilding/entities/world-setting.entity';
import { Character } from '../characters/entities/character.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { AiService } from './ai.service';
import { PromptsService } from './prompts/prompts.service';
import { AgentGenerateDto } from './dto/agent-generate.dto';

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(WorldSetting)
    private readonly worldSettingRepo: Repository<WorldSetting>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  /** 统一 Agent 生成入口 */
  async generate(dto: AgentGenerateDto) {
    const project = await this.projectRepo.findOne({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException('项目不存在');

    const model = dto.model || this.aiService.getDefaultModel();

    this.logger.log(`Agent 生成请求: type=${dto.type}, project=${dto.projectId}, model=${model}`);

    switch (dto.type) {
      case 'concept':
        return this.generateConcept(project, dto.input, model);
      case 'character':
        return this.generateCharacter(project, dto.input, model);
      case 'outliner':
        return this.generateOutliner(project, dto.input, model);
      case 'writer':
        return this.generateWriter(project, dto.input, dto.chapterId, model);
      case 'reviewer':
        return this.generateReviewer(project, dto.chapterId, model);
      case 'polisher':
        return this.generatePolisher(project, dto.chapterId, model);
      default:
        throw new BadRequestException(`不支持的 Agent 类型: ${dto.type}`);
    }
  }

  /** 构思 Agent — 生成世界观 + 主线剧情 */
  private async generateConcept(project: Project, input: string | undefined, model: string) {
    const existingSettings = await this.worldSettingRepo.find({
      where: { projectId: project.id },
    });

    const variables = {
      user_input: input || project.description || '请根据项目信息生成世界观',
      existing_settings: existingSettings.length > 0
        ? existingSettings.map((s) => `- ${s.name}: ${s.description}`).join('\n')
        : '暂无已有设定',
    };

    const prompt = this.prompts.render('concept', variables);
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深小说策划大师。请严格按照要求的 JSON 格式输出，不要添加额外解释。',
      maxTokens: 4000,
      temperature: 0.7,
    });

    return { content: result.content, type: 'concept' };
  }

  /** 角色 Agent — 设计人物 + 关系网络 */
  private async generateCharacter(project: Project, input: string | undefined, model: string) {
    const worldSettings = await this.worldSettingRepo.find({
      where: { projectId: project.id },
    });
    const existingCharacters = await this.characterRepo.find({
      where: { projectId: project.id },
    });

    const variables = {
      world_setting: worldSettings.length > 0
        ? worldSettings.map((s) => `- ${s.name}(${s.category || '通用'}): ${s.description}`).join('\n')
        : project.description || '暂无世界观设定',
      existing_characters: existingCharacters.length > 0
        ? existingCharacters.map((c) => `- ${c.name}(${c.role || '未知'}): ${c.description || '暂无描述'}`).join('\n')
        : '暂无已有角色',
      user_input: input || '请设计核心角色',
    };

    const prompt = this.prompts.render('character', variables);
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深小说角色设计师。请严格按照要求的 JSON 格式输出，不要添加额外解释。',
      maxTokens: 6000,
      temperature: 0.8,
    });

    return { content: result.content, type: 'character' };
  }

  /** 大纲 Agent — 生成卷→章结构 */
  private async generateOutliner(project: Project, input: string | undefined, model: string) {
    const worldSettings = await this.worldSettingRepo.find({
      where: { projectId: project.id },
    });
    const characters = await this.characterRepo.find({
      where: { projectId: project.id },
    });

    const variables = {
      world_setting: worldSettings.length > 0
        ? worldSettings.map((s) => `- ${s.name}: ${s.description}`).join('\n')
        : project.description || '暂无世界观设定',
      characters: characters.length > 0
        ? characters.map((c) => `${c.name}(${c.role || '未知'}): ${c.description || '暂无描述'}`).join('\n')
        : '暂无人物设定',
      main_plot: input || project.description || '暂无主线剧情',
      target_chapters: 80,
    };

    const prompt = this.prompts.render('outline', variables);
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深小说结构大师。请严格按照要求的 JSON 格式输出，不要添加额外解释。',
      maxTokens: 8000,
      temperature: 0.7,
    });

    return { content: result.content, type: 'outliner' };
  }

  /** 写手 Agent — 生成章节正文 */
  private async generateWriter(
    project: Project,
    input: string | undefined,
    chapterId: string | undefined,
    model: string,
  ) {
    const worldSettings = await this.worldSettingRepo.find({
      where: { projectId: project.id },
    });
    const characters = await this.characterRepo.find({
      where: { projectId: project.id },
    });

    // 获取章节大纲
    let chapterOutline = '暂无章节大纲';
    let previousSummary = '暂无前文概要';

    if (chapterId) {
      const chapter = await this.chapterRepo.findOne({
        where: { id: chapterId, projectId: project.id },
      });
      if (chapter) {
        chapterOutline = `第${chapter.chapterNumber}章 ${chapter.title || '未命名'}\n${chapter.content ? chapter.content.slice(0, 200) + '...' : '暂无内容'}`;
      }

      // 获取前一章概要
      const prevChapter = await this.chapterRepo.findOne({
        where: { projectId: project.id, chapterNumber: chapter?.chapterNumber ? chapter.chapterNumber - 1 : 0 },
        order: { chapterNumber: 'DESC' },
      });
      if (prevChapter && prevChapter.content) {
        previousSummary = prevChapter.content.slice(0, 500);
      }
    } else {
      // 没有指定章节，获取最新章节信息
      const latestChapter = await this.chapterRepo.findOne({
        where: { projectId: project.id },
        order: { chapterNumber: 'DESC' },
      });
      if (latestChapter) {
        chapterOutline = `请生成第${latestChapter.chapterNumber + 1}章`;
        if (latestChapter.content) {
          previousSummary = latestChapter.content.slice(0, 500);
        }
      }
    }

    const variables = {
      world_setting: worldSettings.length > 0
        ? worldSettings.map((s) => `- ${s.name}: ${s.description}`).join('\n')
        : project.description || '暂无世界观设定',
      characters: characters.length > 0
        ? characters.map((c) => `${c.name}(${c.role || '未知'}): ${c.description || '暂无描述'}`).join('\n')
        : '暂无人物设定',
      chapter_outline: chapterOutline,
      previous_summary: previousSummary,
      user_input: input || '请生成章节正文',
    };

    const prompt = this.prompts.render('writer', variables);
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深网络小说作家。请直接输出章节正文，不要添加额外解释。',
      maxTokens: 8000,
      temperature: 0.85,
    });

    return { content: result.content, type: 'writer' };
  }

  /** 审阅 Agent — 检查一致性/逻辑/OOC/冲突 */
  private async generateReviewer(project: Project, chapterId: string | undefined, model: string) {
    const worldSettings = await this.worldSettingRepo.find({
      where: { projectId: project.id },
    });
    const characters = await this.characterRepo.find({
      where: { projectId: project.id },
    });
    const outlines = await this.outlineRepo.find({
      where: { projectId: project.id },
      order: { sortOrder: 'ASC' },
    });

    let chapterContent = '';
    let reviewScope = '全部内容';

    if (chapterId) {
      const chapter = await this.chapterRepo.findOne({
        where: { id: chapterId, projectId: project.id },
      });
      if (!chapter) throw new NotFoundException('章节不存在');
      chapterContent = chapter.content || '暂无内容';
      reviewScope = `第${chapter.chapterNumber}章 ${chapter.title || '未命名'}`;
    } else {
      // 审阅全部
      const allChapters = await this.chapterRepo.find({
        where: { projectId: project.id },
        order: { chapterNumber: 'ASC' },
      });
      chapterContent = allChapters
        .map((c) => `### 第${c.chapterNumber}章 ${c.title || '未命名'}\n${c.content || '暂无内容'}`)
        .join('\n\n---\n\n');
      reviewScope = `全部 ${allChapters.length} 章`;
    }

    const variables = {
      world_setting: worldSettings.length > 0
        ? worldSettings.map((s) => `- ${s.name}: ${s.description}`).join('\n')
        : '暂无世界观设定',
      characters: characters.length > 0
        ? characters.map((c) => `${c.name}(${c.role || '未知'}): ${c.description || '暂无描述'}`).join('\n')
        : '暂无人物设定',
      outline: outlines.length > 0
        ? outlines.map((o) => `${'  '.repeat(o.depth)}${o.title}: ${o.summary || ''}`).join('\n')
        : '暂无大纲',
      chapter_content: chapterContent,
      review_scope: reviewScope,
    };

    const prompt = this.prompts.render('reviewer', variables);
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深小说编辑。请输出详细的审阅报告。',
      maxTokens: 6000,
      temperature: 0.3,
    });

    return { content: result.content, type: 'reviewer' };
  }

  /** 润色 Agent — 优化文笔/对话/描写 */
  private async generatePolisher(project: Project, chapterId: string | undefined, model: string) {
    const worldSettings = await this.worldSettingRepo.find({
      where: { projectId: project.id },
    });
    const characters = await this.characterRepo.find({
      where: { projectId: project.id },
    });

    let chapterContent = '';
    let polishScope = '全部内容';

    if (chapterId) {
      const chapter = await this.chapterRepo.findOne({
        where: { id: chapterId, projectId: project.id },
      });
      if (!chapter) throw new NotFoundException('章节不存在');
      chapterContent = chapter.content || '暂无内容';
      polishScope = `第${chapter.chapterNumber}章 ${chapter.title || '未命名'}`;
    } else {
      const allChapters = await this.chapterRepo.find({
        where: { projectId: project.id },
        order: { chapterNumber: 'ASC' },
      });
      chapterContent = allChapters
        .map((c) => `### 第${c.chapterNumber}章 ${c.title || '未命名'}\n${c.content || '暂无内容'}`)
        .join('\n\n---\n\n');
      polishScope = `全部 ${allChapters.length} 章`;
    }

    const variables = {
      world_setting: worldSettings.length > 0
        ? worldSettings.map((s) => `- ${s.name}: ${s.description}`).join('\n')
        : '暂无世界观设定',
      characters: characters.length > 0
        ? characters.map((c) => `${c.name}(${c.role || '未知'}): ${c.description || '暂无描述'}`).join('\n')
        : '暂无人物设定',
      chapter_content: chapterContent,
      polish_scope: polishScope,
    };

    const prompt = this.prompts.render('polisher', variables);
    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深文学编辑。请直接输出润色后的完整文本，不要添加额外解释。',
      maxTokens: 8000,
      temperature: 0.6,
    });

    return { content: result.content, type: 'polisher' };
  }
}
