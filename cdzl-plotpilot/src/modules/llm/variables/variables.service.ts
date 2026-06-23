import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VariableRegistry } from '../entities/variable-registry.entity';

/**
 * 变量解析上下文：传入运行时数据用于模板回填
 */
export interface VariableContext {
  novel?: { id: string; title: string; description?: string };
  chapter?: { number: number; title: string; content?: string };
  character?: { name: string; role?: string; traits?: string[] };
  custom?: Record<string, any>;
}

@Injectable()
export class VariablesService {
  private readonly logger = new Logger(VariablesService.name);

  constructor(
    @InjectRepository(VariableRegistry)
    private readonly variableRepository: Repository<VariableRegistry>,
  ) {}

  async findAll(userId: string): Promise<VariableRegistry[]> {
    return this.variableRepository.find({
      where: { userId },
      order: { name: 'ASC' },
    });
  }

  async findOne(userId: string, name: string): Promise<VariableRegistry> {
    const variable = await this.variableRepository.findOne({ where: { userId, name } });
    if (!variable) {
      throw new NotFoundException(`Variable "${name}" not found`);
    }
    return variable;
  }

  async createOrUpdate(
    userId: string,
    name: string,
    data: Partial<VariableRegistry>,
  ): Promise<VariableRegistry> {
    let variable = await this.variableRepository.findOne({ where: { userId, name } });
    if (variable) {
      Object.assign(variable, data);
    } else {
      variable = this.variableRepository.create({ userId, name, ...data });
    }
    return this.variableRepository.save(variable);
  }

  async remove(userId: string, name: string): Promise<void> {
    const result = await this.variableRepository.delete({ userId, name });
    if (result.affected === 0) {
      throw new NotFoundException(`Variable "${name}" not found`);
    }
  }

  // ========================================================================
  // P1 补强：变量解析与模板回填
  // ========================================================================

  /**
   * 解析模板中的变量占位符 `{{variable_name}}`
   */
  extractPlaceholders(template: string): string[] {
    const regex = /\{\{(\w+)\}\}/g;
    const placeholders = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = regex.exec(template)) !== null) {
      placeholders.add(match[1]);
    }
    return Array.from(placeholders);
  }

  /**
   * 使用数据库中的变量定义 + 运行时上下文回填模板
   */
  async resolveTemplate(userId: string, template: string, context: VariableContext = {}): Promise<string> {
    const placeholders = this.extractPlaceholders(template);
    if (placeholders.length === 0) return template;

    // 批量加载所有需要的变量定义
    const variables = await this.variableRepository.find({ where: { userId } });
    const varMap = new Map(variables.map(v => [v.name, v]));

    let resolved = template;

    for (const placeholder of placeholders) {
      let value: string | undefined;

      // 1. 尝试从运行时上下文获取
      value = this.resolveFromContext(placeholder, context);

      // 2. 尝试从变量注册表获取默认值
      if (value === undefined) {
        const varDef = varMap.get(placeholder);
        if (varDef) {
          value = varDef.defaultValue || `[未设置: ${varDef.displayName || placeholder}]`;
        }
      }

      // 3. 回退到占位符本身
      if (value === undefined) {
        value = `{{${placeholder}}}`;
        this.logger.warn(`Variable "${placeholder}" not found in registry or context`);
      }

      resolved = resolved.replace(new RegExp(`\\{\\{${placeholder}\\}\\}`, 'g'), value);
    }

    return resolved;
  }

  /**
   * 从运行时上下文解析变量值
   */
  private resolveFromContext(name: string, context: VariableContext): string | undefined {
    // 内置变量
    const builtins: Record<string, (ctx: VariableContext) => string | undefined> = {
      novel_title: (ctx) => ctx.novel?.title,
      novel_description: (ctx) => ctx.novel?.description,
      chapter_number: (ctx) => ctx.chapter?.number?.toString(),
      chapter_title: (ctx) => ctx.chapter?.title,
      chapter_content: (ctx) => ctx.chapter?.content?.substring(0, 500),
      character_name: (ctx) => ctx.character?.name,
      character_role: (ctx) => ctx.character?.role,
      character_traits: (ctx) => ctx.character?.traits?.join('、'),
    };

    if (builtins[name]) {
      return builtins[name](context);
    }

    // 自定义上下文变量
    if (context.custom && name in context.custom) {
      const val = context.custom[name];
      return typeof val === 'string' ? val : JSON.stringify(val);
    }

    return undefined;
  }

  /**
   * 批量解析：给定模板列表，返回解析后的结果
   */
  async resolveTemplates(
    userId: string,
    templates: Record<string, string>,
    context: VariableContext = {},
  ): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    for (const [key, template] of Object.entries(templates)) {
      result[key] = await this.resolveTemplate(userId, template, context);
    }
    return result;
  }

  /**
   * 验证模板：检查所有占位符是否都有对应的变量定义
   */
  async validateTemplate(userId: string, template: string): Promise<{ valid: boolean; missing: string[] }> {
    const placeholders = this.extractPlaceholders(template);
    const variables = await this.variableRepository.find({ where: { userId } });
    const varNames = new Set(variables.map(v => v.name));

    // 内置变量名
    const builtinNames = new Set([
      'novel_title', 'novel_description', 'chapter_number', 'chapter_title',
      'chapter_content', 'character_name', 'character_role', 'character_traits',
    ]);

    const missing = placeholders.filter(p => !varNames.has(p) && !builtinNames.has(p));
    return { valid: missing.length === 0, missing };
  }

  /**
   * 获取所有变量（按 scope 分组）
   */
  async getVariablesByScope(userId: string): Promise<Record<string, VariableRegistry[]>> {
    const all = await this.findAll(userId);
    const grouped: Record<string, VariableRegistry[]> = {};
    for (const v of all) {
      const scope = v.scope || 'global';
      if (!grouped[scope]) grouped[scope] = [];
      grouped[scope].push(v);
    }
    return grouped;
  }

  /**
   * 批量导入变量
   */
  async bulkImport(userId: string, variables: Partial<VariableRegistry>[]): Promise<{ imported: number; skipped: number }> {
    let imported = 0;
    let skipped = 0;
    for (const v of variables) {
      if (!v.name) { skipped++; continue; }
      try {
        await this.createOrUpdate(userId, v.name, v);
        imported++;
      } catch {
        skipped++;
      }
    }
    return { imported, skipped };
  }

  /**
   * 导出所有变量（用于备份/迁移）
   */
  async exportAll(userId: string): Promise<VariableRegistry[]> {
    return this.findAll(userId);
  }
}
