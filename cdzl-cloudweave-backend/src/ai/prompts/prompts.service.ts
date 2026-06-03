import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export interface PromptVariables {
  [key: string]: string | number | undefined;
}

@Injectable()
export class PromptsService {
  private readonly logger = new Logger(PromptsService.name);
  private readonly templatesDir = path.join(__dirname, 'templates');
  private readonly cache = new Map<string, string>();

  /** 加载并渲染 Prompt 模板 */
  render(templateName: string, variables: PromptVariables = {}): string {
    const template = this.loadTemplate(templateName);
    return this.interpolate(template, variables);
  }

  /** 从文件加载模板（带缓存） */
  private loadTemplate(name: string): string {
    if (this.cache.has(name)) {
      return this.cache.get(name)!;
    }

    const filePath = path.join(this.templatesDir, `${name}.md`);
    if (!fs.existsSync(filePath)) {
      this.logger.warn(`Prompt 模板不存在: ${filePath}，使用默认模板`);
      return this.getDefaultTemplate(name);
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    this.cache.set(name, content);
    this.logger.log(`加载 Prompt 模板: ${name} (${content.length} chars)`);
    return content;
  }

  /** 替换模板中的 {{variable}} 变量 */
  private interpolate(template: string, variables: PromptVariables): string {
    return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
      const value = variables[key];
      if (value === undefined || value === null) {
        this.logger.warn(`Prompt 变量未提供: ${key}`);
        return match; // 保留原始占位符
      }
      return String(value);
    });
  }

  /** 获取可用模板列表 */
  listTemplates(): string[] {
    try {
      return fs.readdirSync(this.templatesDir)
        .filter((f) => f.endsWith('.md'))
        .map((f) => f.replace('.md', ''));
    } catch {
      return [];
    }
  }

  /** 默认模板（文件不存在时使用） */
  private getDefaultTemplate(name: string): string {
    const defaults: Record<string, string> = {
      concept: '请根据以下创意生成小说世界观和主线剧情：{{user_input}}',
      outline: '请根据以下信息生成章节大纲：世界观={{world_setting}}，人物={{characters}}，主线={{main_plot}}',
      draft: '请撰写第 {{chapter_number}} 章：标题={{chapter_title}}，摘要={{chapter_summary}}，前文={{previous_summary}}',
      revise: '请修订以下章节内容，确保连贯性：{{chapter_content}}',
      polish: '请润色以下章节内容，提升文笔：{{chapter_content}}',
    };
    return defaults[name] || `请处理以下内容：{{content}}`;
  }
}
